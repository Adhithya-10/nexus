// The Build editor's part catalogue: for each placeable kind, its pins (schematic and breadboard geometry), electrical
// parameters, simulation support and beginner-facing text. Library data (ratings, pinouts, datasheet sources) stays in
// lib/nexus/components; a spec links to it through `component`.
//
// sim:
//   "supported"   has a DC model in lib/nexus/sim (see NEXUS.md, "Supported component models"). Transistors (npn, pnp,
//                 nmos, pmos) use the device equations in lib/nexus/sim/devices.ts.
//   "design-only" can be placed, wired, checked and exported to BOM, but blocks simulation with a clear message.
//   "annotation"  net labels: connect nets by name, no electrical model of their own.
//
// bb:
//   "board"      seats into breadboard holes (leads at `bb` hole offsets from pin 0).
//   "off-board"  sits beside the board (bench supply, ground terminal, dev boards); connect it with jumper wires.
//   "none"       schematic only (net labels).

import { getComponent } from "../components/index.ts";
import type { ComponentId } from "../models.ts";
import type { BjtParams, MosParams } from "../sim/devices.ts";
import type { Part, ParamValue } from "./model.ts";

export type ParamSpec = {
  readonly key: string;
  readonly label: string;
  readonly kind: "number" | "enum" | "boolean" | "text";
  readonly default: ParamValue;
  /** SI unit symbol for numbers (Ω, F, H, V, A, W) or "" for ratios. */
  readonly unit?: string;
  readonly min?: number;
  /** Strictly greater than min. */
  readonly exclusiveMin?: boolean;
  readonly max?: number;
  readonly options?: ReadonlyArray<{ readonly v: string; readonly label: string }>;
  readonly hint?: string;
  /** Changing it changes the electrical result (false for e.g. a power rating used only for warnings). */
  readonly electrical?: boolean;
};

export type PinSpec = {
  readonly id: string;
  readonly name: string;
  /** Schematic pin end in grid units relative to the part origin (rotation 0). */
  readonly sch: readonly [number, number];
  /** Breadboard lead position in hole pitches relative to pin 0 (rotation 0). */
  readonly bb: readonly [number, number];
};

export type SimSupport = "supported" | "design-only" | "annotation";
export type BbMode = "board" | "off-board" | "none";
export type PartGroup = "Passives" | "Sources" | "Semiconductors" | "Switches" | "Integrated circuits" | "Boards" | "Schematic";

export type PartSpec = {
  readonly kind: string;
  readonly name: string;
  readonly prefix: string;
  readonly group: PartGroup;
  readonly component?: ComponentId;
  readonly sim: SimSupport;
  readonly bb: BbMode;
  readonly params: ReadonlyArray<ParamSpec>;
  readonly pins: ReadonlyArray<PinSpec>;
  /** Schematic body bounds [x0, y0, x1, y1] in grid units at rotation 0 (selection and fit). */
  readonly box: readonly [number, number, number, number];
  readonly summary: string;
  /** Beginner hint shown when the part is selected. */
  readonly hint: string;
  /** What the DC model idealises or leaves out. */
  readonly model: string;
  readonly keywords?: string;
};

// ---------- Diode and LED model parameters ----------

/** Thermal voltage at the SPICE default temperature of 27 °C (300.15 K): kT/q. */
export const VT_27C = (1.380649e-23 * 300.15) / 1.602176634e-19;

export type DiodeModel = {
  readonly id: string;
  readonly label: string;
  /** Saturation current Is, A. */
  readonly is: number;
  /** Emission coefficient (ideality) n. */
  readonly n: number;
  /** Series resistance Rs, Ω. */
  readonly rs: number;
  /** Rated / maximum continuous forward current, A (for warnings and LED brightness). */
  readonly iRated: number;
  readonly iMax: number;
  readonly source: string;
};

export const DIODE_MODELS: Readonly<Record<string, DiodeModel>> = {
  "1n4148": {
    id: "1n4148",
    label: "1N4148 small-signal",
    is: 2.52e-9,
    n: 1.752,
    rs: 0.568,
    iRated: 0.15,
    iMax: 0.3,
    source:
      "Is = 2.52 nA, N = 1.752, Rs = 0.568 Ω: the widely distributed 1N4148 SPICE model (as in LTspice's standard.dio). Not a manufacturer-issued model; IF(AV) 150 mA and IFM 300 mA from the onsemi/Vishay 1N4148 datasheets (verify for your vendor).",
  },
  "1n4007": {
    id: "1n4007",
    label: "1N4007 rectifier",
    is: 7.02767e-9,
    n: 1.80803,
    rs: 0.0341512,
    iRated: 1,
    iMax: 1,
    source:
      "Is = 7.03 nA, N = 1.808, Rs = 34.2 mΩ: a commonly published community 1N4007 SPICE model, not manufacturer-issued. IF(AV) = 1 A from the 1N4001–1N4007 datasheets.",
  },
};

/**
 * LED models: NEXUS educational fits, NOT manufacturer SPICE models. Each colour is fitted so the Shockley equation
 * with series resistance passes through a typical 5 mm indicator LED's datasheet point (V_F at I_F = 20 mA):
 *   Is = I_F / (exp((V_F − I_F·Rs) / (n·Vt)) − 1)
 * The solver then uses the exponential model everywhere; it never clamps V_F to the fitted value, so at 5 mA a red
 * LED shows a lower forward voltage than at 20 mA, as a real one does.
 */
const LED_POINTS: ReadonlyArray<{ id: string; label: string; vf: number; n: number; rs: number; nm: string; colour: string }> = [
  { id: "red", label: "Red (AlGaInP)", vf: 2.0, n: 2.0, rs: 5, nm: "~625 nm", colour: "#ff4b4b" },
  { id: "yellow", label: "Yellow (AlGaInP)", vf: 2.1, n: 2.0, rs: 5, nm: "~590 nm", colour: "#ffd23a" },
  { id: "green", label: "Green (GaP)", vf: 2.2, n: 2.0, rs: 5, nm: "~570 nm", colour: "#5dff7a" },
  { id: "blue", label: "Blue (InGaN)", vf: 3.1, n: 3.0, rs: 10, nm: "~470 nm", colour: "#4b8bff" },
  { id: "white", label: "White (InGaN + phosphor)", vf: 3.1, n: 3.0, rs: 10, nm: "broadband", colour: "#f4f7ff" },
];
export const LED_FIT_CURRENT = 0.02;
export const LED_MAX_CURRENT = 0.03;

export const LED_MODELS: Readonly<Record<string, DiodeModel & { vf: number; colour: string; nm: string }>> = Object.fromEntries(
  LED_POINTS.map((p) => {
    const vj = p.vf - LED_FIT_CURRENT * p.rs;
    const is = LED_FIT_CURRENT / Math.expm1(vj / (p.n * VT_27C));
    return [
      p.id,
      {
        id: p.id,
        label: p.label,
        is,
        n: p.n,
        rs: p.rs,
        vf: p.vf,
        colour: p.colour,
        nm: p.nm,
        iRated: LED_FIT_CURRENT,
        iMax: LED_MAX_CURRENT,
        source: `NEXUS fit through V_F = ${p.vf} V at 20 mA, n = ${p.n}, Rs = ${p.rs} Ω (typical 5 mm indicator LED). Absolute maximum 30 mA continuous is a typical figure; check your LED's datasheet.`,
      },
    ];
  }),
);

// ---------- Transistor model parameters ----------
//
// Simplified educational fits, NOT production-grade or manufacturer-issued models. The DC equations are in
// lib/nexus/sim/devices.ts (transport Ebers–Moll with forward Early effect; level-1 square law). Ratings are used only for
// warnings. Editable per part: βF and VAF (BJTs), VTO, KP and λ (MOSFETs); the defaults below apply otherwise.

export type TransistorRatings = {
  /** Continuous collector / drain current magnitude, A. */
  readonly iMax?: number;
  /** Collector-emitter (VCEO) / drain-source voltage magnitude, V. */
  readonly vMax?: number;
  /** Emitter-base reverse voltage (VEBO) for BJTs, or |VGS| maximum for MOSFETs, V. */
  readonly vCtrlMax?: number;
  /** Total dissipation at 25 °C ambient, W. */
  readonly pMax?: number;
};

export type BjtModel = {
  readonly id: string;
  readonly label: string;
  readonly polarity: "npn" | "pnp";
  readonly is: number;
  readonly bf: number;
  readonly br: number;
  readonly vaf: number;
  readonly ratings: TransistorRatings;
  readonly source: string;
};

export type MosModel = {
  readonly id: string;
  readonly label: string;
  readonly polarity: "nmos" | "pmos";
  /** SPICE VTO, V (negative for an enhancement PMOS). */
  readonly vto: number;
  /** β = KP·W/L, A/V². */
  readonly kp: number;
  readonly lambda: number;
  readonly ratings: TransistorRatings;
  readonly source: string;
};

export const BJT_MODELS: Readonly<Record<string, BjtModel>> = {
  "2n3904": {
    id: "2n3904",
    label: "2N3904 NPN",
    polarity: "npn",
    is: 6.734e-15,
    bf: 200,
    br: 0.7371,
    vaf: 74.03,
    ratings: { iMax: 0.2, vMax: 40, vCtrlMax: 6, pMax: 0.625 },
    source:
      "Approximation from the widely distributed 2N3904 Gummel–Poon SPICE model (Is = 6.734 fA, BR = 0.7371, VAF = 74.03 V). That model's BF = 416.4 is reduced in practice by its Ise/Ikf terms, which this simplified model omits, so βF = 200 is used: a typical hFE near 10 mA (datasheet 100–300). Ratings IC 200 mA, VCEO 40 V, VEBO 6 V, 625 mW from the onsemi 2N3904 datasheet.",
  },
  "2n3906": {
    id: "2n3906",
    label: "2N3906 PNP",
    polarity: "pnp",
    is: 1.41e-15,
    bf: 180.7,
    br: 4.977,
    vaf: 18.7,
    ratings: { iMax: 0.2, vMax: 40, vCtrlMax: 5, pMax: 0.625 },
    source:
      "Approximation from the widely distributed 2N3906 Gummel–Poon SPICE model (Is = 1.41 fA, BF = 180.7, BR = 4.977, VAF = 18.7 V); its Ikf, Ise, resistances and capacitances are omitted. Ratings IC 200 mA, VCEO 40 V, VEBO 5 V, 625 mW from the onsemi 2N3906 datasheet (verify for your vendor).",
  },
};

export const MOS_MODELS: Readonly<Record<string, MosModel>> = {
  "2n7000": {
    id: "2n7000",
    label: "2N7000 N-channel",
    polarity: "nmos",
    vto: 2.1,
    kp: 0.1,
    lambda: 0.01,
    ratings: { iMax: 0.2, vMax: 60, vCtrlMax: 20, pMax: 0.4 },
    source:
      "NEXUS level-1 fit, not a manufacturer model: VTO = 2.1 V (typical VGS(th), datasheet 0.8–3 V), KP = 0.1 A/V² so RDS(on) ≈ 1/(KP·(10 V − VTO)) ≈ 1.3 Ω at VGS = 10 V (datasheet typical about 1.2 Ω), λ = 0.01 /V assumed. Real 2N7000s vary widely. Ratings VDS 60 V, ID 200 mA, VGS ±20 V, 400 mW from the onsemi 2N7000 datasheet.",
  },
  "pmos-generic": {
    id: "pmos-generic",
    label: "Generic small-signal P-channel",
    polarity: "pmos",
    vto: -2,
    kp: 0.05,
    lambda: 0.01,
    ratings: {},
    source:
      "Generic educational P-channel enhancement MOSFET, not any specific part: VTO = −2 V, KP = 0.05 A/V² (RDS(on) ≈ 2.5 Ω at VGS = −10 V), λ = 0.01 /V. No ratings are assumed, so no over-rating warnings are given: check your actual part's datasheet.",
  },
};

const KIND_MODEL: Readonly<Record<string, string>> = { npn: "2n3904", pnp: "2n3906", nmos: "2n7000", pmos: "pmos-generic" };

/** The documented model for a transistor kind, with this part's edited parameters applied. */
export function bjtModelOf(p: Part): BjtModel | undefined {
  const base = p.kind === "npn" || p.kind === "pnp" ? BJT_MODELS[KIND_MODEL[p.kind]] : undefined;
  return base && { ...base, bf: numParam(p, "bf"), vaf: numParam(p, "vaf") };
}

export function mosModelOf(p: Part): MosModel | undefined {
  const base = p.kind === "nmos" || p.kind === "pmos" ? MOS_MODELS[KIND_MODEL[p.kind]] : undefined;
  return base && { ...base, vto: numParam(p, "vto"), kp: numParam(p, "kp"), lambda: numParam(p, "lambda") };
}

/** Device-equation parameters (lib/nexus/sim/devices.ts) for a BJT part. VAF = 0 means no Early effect. */
export function bjtParamsOf(p: Part): BjtParams | undefined {
  const m = bjtModelOf(p);
  return m && { polarity: m.polarity === "npn" ? 1 : -1, is: m.is, bf: m.bf, br: m.br, vaf: m.vaf > 0 ? m.vaf : Infinity, vt: VT_27C };
}

export function mosParamsOf(p: Part): MosParams | undefined {
  const m = mosModelOf(p);
  return m && { polarity: m.polarity === "nmos" ? 1 : -1, vto: m.vto, kp: m.kp, lambda: m.lambda };
}

const bjtParams = (m: BjtModel): ParamSpec[] => [
  { key: "bf", label: "Forward β (βF)", kind: "number", unit: "", default: m.bf, min: 0, exclusiveMin: true, electrical: true, hint: `Ideal forward current gain. ${m.label} default ${m.bf}; real parts vary widely.` },
  { key: "vaf", label: "Early voltage VAF", kind: "number", unit: "V", default: m.vaf, min: 0, electrical: true, hint: "Makes IC rise slowly with VCE in the active region. 0 turns the Early effect off." },
];

const mosParams = (m: MosModel): ParamSpec[] => [
  m.polarity === "nmos"
    ? { key: "vto", label: "Threshold VTO", kind: "number", unit: "V", default: m.vto, min: 0, electrical: true, hint: "Gate-source voltage where the channel starts to conduct (enhancement mode: positive)." }
    : { key: "vto", label: "Threshold VTO", kind: "number", unit: "V", default: m.vto, max: 0, electrical: true, hint: "SPICE convention: negative for a P-channel enhancement MOSFET (it turns on when VGS < VTO)." },
  { key: "kp", label: "Transconductance β (KP·W/L)", kind: "number", unit: "A/V²", default: m.kp, min: 0, exclusiveMin: true, electrical: true, hint: "In saturation ID = β/2·(VGS − VTO)²·(1 + λ·VDS)." },
  { key: "lambda", label: "Channel-length modulation λ", kind: "number", unit: "1/V", default: m.lambda, min: 0, max: 1, electrical: true },
];

const TO92_BOX: readonly [number, number, number, number] = [-3, -3, 3, 3];

// ---------- Specs ----------

const R = (v: number) => v;

const twoLead = (a: string, an: string, b: string, bn: string, half: number, span: number): PinSpec[] => [
  { id: a, name: an, sch: [-half, 0], bb: [0, 0] },
  { id: b, name: bn, sch: [half, 0], bb: [span, 0] },
];

function dipPins(component: ComponentId, n: number): PinSpec[] {
  const def = getComponent(component);
  const half = n / 2;
  const out: PinSpec[] = [];
  for (let p = 1; p <= n; p++) {
    const t = def?.terminals.find((x) => String(x.pin) === String(p));
    const left = p <= half;
    const i = left ? p - 1 : n - p; // row index from the top in the schematic box
    out.push({
      id: t?.id ?? String(p),
      name: t?.name ?? String(p),
      sch: [left ? -8 : 8, -half + 1 + i * 2],
      // Pin 1 bottom-left in row f, notch to the left; pins 1..n/2 run right along row f, the rest come back along row e.
      bb: left ? [p - 1, 0] : [n - p, -2],
    });
  }
  return out;
}

function modulePins(component: ComponentId): PinSpec[] {
  const def = getComponent(component);
  const ts = (def?.terminals ?? []).filter((t) => t.kind !== "no-connect");
  const half = Math.ceil(ts.length / 2);
  return ts.map((t, i) => {
    const left = i < half;
    const row = left ? i : i - half;
    return { id: t.id, name: t.name, sch: [left ? -10 : 10, -half + 1 + row * 2], bb: [left ? row : row, left ? 0 : 3] };
  });
}

const dipBox = (n: number): readonly [number, number, number, number] => [-6, -n / 2, 6, n / 2];
const modBox = (component: ComponentId): readonly [number, number, number, number] => {
  const k = Math.ceil((getComponent(component)?.terminals.filter((t) => t.kind !== "no-connect").length ?? 2) / 2);
  return [-8, -k - 0.5, 8, k + 0.5];
};

const IDEAL_RLC = "Ideal: no tolerance, temperature coefficient or parasitics.";

export const PART_SPECS: ReadonlyArray<PartSpec> = [
  {
    kind: "resistor",
    name: "Resistor",
    prefix: "R",
    group: "Passives",
    component: "resistor",
    sim: "supported",
    bb: "board",
    params: [
      { key: "resistance", label: "Resistance", kind: "number", unit: "Ω", default: R(1000), min: 0, exclusiveMin: true, electrical: true },
      { key: "power", label: "Power rating", kind: "number", unit: "W", default: 0.25, min: 0, exclusiveMin: true, hint: "Used to warn about overheating; it does not change the result." },
    ],
    pins: twoLead("1", "Lead 1", "2", "Lead 2", 3, 4),
    box: [-3, -1, 3, 1],
    summary: "Limits current. V = I·R.",
    hint: "A resistor's two leads must sit in different strips, otherwise the strip shorts it out.",
    model: `Linear resistor, I = V / R. ${IDEAL_RLC}`,
    keywords: "ohm",
  },
  {
    kind: "capacitor",
    name: "Capacitor",
    prefix: "C",
    group: "Passives",
    component: "capacitor",
    sim: "supported",
    bb: "board",
    params: [{ key: "capacitance", label: "Capacitance", kind: "number", unit: "F", default: 1e-6, min: 0, exclusiveMin: true, electrical: true }],
    pins: twoLead("1", "Terminal 1", "2", "Terminal 2", 2, 2),
    box: [-2, -1.5, 2, 1.5],
    summary: "Stores charge. At DC steady state it blocks current.",
    hint: "In DC steady state a capacitor is an open circuit: no current flows through it once it has charged.",
    model: `DC steady state: open circuit (dV/dt = 0 ⇒ I = 0). Leakage is not modelled. ${IDEAL_RLC}`,
    keywords: "cap farad",
  },
  {
    kind: "inductor",
    name: "Inductor",
    prefix: "L",
    group: "Passives",
    component: "inductor",
    sim: "supported",
    bb: "board",
    params: [{ key: "inductance", label: "Inductance", kind: "number", unit: "H", default: 0.01, min: 0, exclusiveMin: true, electrical: true }],
    pins: twoLead("1", "Terminal 1", "2", "Terminal 2", 3, 4),
    box: [-3, -1, 3, 1],
    summary: "Stores energy in a magnetic field. At DC steady state it is a short.",
    hint: "In DC steady state an ideal inductor is a plain wire: no voltage across it.",
    model: "DC steady state: short circuit (dI/dt = 0 ⇒ V = 0), solved as a 0 V branch so its current is reported. Winding resistance is not modelled: an ideal inductor across a voltage source is reported as a conflict.",
    keywords: "coil henry choke",
  },
  {
    kind: "pot",
    name: "Potentiometer",
    prefix: "RV",
    group: "Passives",
    sim: "supported",
    bb: "board",
    params: [
      { key: "resistance", label: "Track resistance", kind: "number", unit: "Ω", default: 10000, min: 0, exclusiveMin: true, electrical: true },
      { key: "position", label: "Wiper position", kind: "number", unit: "", default: 0.5, min: 0, max: 1, electrical: true, hint: "0 = wiper at pin 1, 1 = wiper at pin 3." },
    ],
    pins: [
      { id: "1", name: "Pin 1", sch: [-3, 0], bb: [0, 0] },
      { id: "w", name: "Wiper", sch: [0, -3], bb: [2, 0] },
      { id: "3", name: "Pin 3", sch: [3, 0], bb: [4, 0] },
    ],
    box: [-3, -3, 3, 1],
    summary: "A resistor with a sliding tap: a variable voltage divider.",
    hint: "Connect the ends across the supply and take the output from the wiper (middle pin).",
    model: "Two resistors: R(1–w) = position·R and R(w–3) = (1 − position)·R. A section below 1 µΩ is treated as an ideal short. Linear taper.",
    keywords: "variable resistor trimmer divider",
  },
  {
    kind: "vsource",
    name: "DC voltage source",
    prefix: "V",
    group: "Sources",
    sim: "supported",
    bb: "off-board",
    params: [{ key: "voltage", label: "Voltage", kind: "number", unit: "V", default: 5, electrical: true }],
    pins: [
      { id: "pos", name: "+", sch: [0, -3], bb: [0, 0] },
      { id: "neg", name: "−", sch: [0, 3], bb: [3, 0] },
    ],
    box: [-2, -3, 2, 3],
    summary: "Holds a fixed voltage between + and −, whatever current flows.",
    hint: "Connect + to the red rail and − to the blue rail, then add a ground symbol to −.",
    model: "Ideal independent voltage source: no internal resistance, no current limit.",
    keywords: "battery supply power bench",
  },
  {
    kind: "isource",
    name: "DC current source",
    prefix: "I",
    group: "Sources",
    sim: "supported",
    bb: "off-board",
    params: [{ key: "current", label: "Current", kind: "number", unit: "A", default: 0.001, electrical: true }],
    pins: [
      { id: "out", name: "Out (arrow)", sch: [0, -3], bb: [0, 0] },
      { id: "in", name: "In", sch: [0, 3], bb: [3, 0] },
    ],
    box: [-2, -3, 2, 3],
    summary: "Pushes a fixed current out of the arrow terminal, whatever voltage that takes.",
    hint: "A current source needs a closed path: with nowhere for its current to go, there is no solution.",
    model: "Ideal independent current source: unlimited compliance voltage.",
    keywords: "constant current",
  },
  {
    kind: "ground",
    name: "Ground",
    prefix: "GND",
    group: "Sources",
    sim: "supported",
    bb: "off-board",
    params: [],
    pins: [{ id: "gnd", name: "GND", sch: [0, -1], bb: [0, 0] }],
    box: [-1.5, -1, 1.5, 1.5],
    summary: "The 0 V reference every voltage is measured from.",
    hint: "Every circuit needs exactly one reference: place a ground on the negative side of your supply.",
    model: "Defines node 0. All ground symbols are the same node.",
    keywords: "earth reference 0v common",
  },
  {
    kind: "led",
    name: "LED",
    prefix: "D",
    group: "Semiconductors",
    component: "led",
    sim: "supported",
    bb: "board",
    params: [
      {
        key: "colour",
        label: "Colour",
        kind: "enum",
        default: "red",
        electrical: true,
        options: LED_POINTS.map((p) => ({ v: p.id, label: `${p.label} · ${p.vf} V @ 20 mA` })),
      },
    ],
    pins: twoLead("anode", "Anode (+, long lead)", "cathode", "Cathode (−, flat side)", 3, 1),
    box: [-3, -2, 3, 1.5],
    summary: "Lights when current flows from anode to cathode. Always use a series resistor.",
    hint: "The long lead (anode) goes towards +. Without a resistor the current is limited only by the LED itself.",
    model: "Shockley diode with series resistance, fitted to a typical datasheet point (see NEXUS.md). No reverse breakdown, no temperature dependence. Brightness shown ∝ forward current relative to 20 mA.",
    keywords: "light diode",
  },
  {
    kind: "diode",
    name: "Diode",
    prefix: "D",
    group: "Semiconductors",
    component: "diode",
    sim: "supported",
    bb: "board",
    params: [
      {
        key: "model",
        label: "Model",
        kind: "enum",
        default: "1n4148",
        electrical: true,
        options: Object.values(DIODE_MODELS).map((m) => ({ v: m.id, label: m.label })),
      },
    ],
    pins: twoLead("anode", "Anode (A)", "cathode", "Cathode (K, band)", 3, 4),
    box: [-3, -1.5, 3, 1.5],
    summary: "Conducts from anode to cathode, blocks the other way.",
    hint: "The band on the body marks the cathode.",
    model: "Shockley diode with series resistance (Is, n, Rs per model). Reverse breakdown and junction capacitance are not modelled.",
    keywords: "rectifier 1n4148 1n4007",
  },
  {
    kind: "switch",
    name: "Switch (SPST)",
    prefix: "S",
    group: "Switches",
    sim: "supported",
    bb: "board",
    params: [{ key: "closed", label: "Closed", kind: "boolean", default: false, electrical: true }],
    pins: twoLead("1", "Terminal 1", "2", "Terminal 2", 3, 2),
    box: [-3, -2, 3, 1],
    summary: "Opens or closes a connection. Click it to toggle.",
    hint: "Closed, the two terminals are one node; open, they are not connected at all.",
    model: "Ideal: closed = 0 Ω (a 0 V branch, so its current is reported), open = no connection. No contact resistance or bounce.",
    keywords: "spst toggle button",
  },
  {
    kind: "label",
    name: "Net label",
    prefix: "NL",
    group: "Schematic",
    sim: "annotation",
    bb: "none",
    params: [{ key: "name", label: "Net name", kind: "text", default: "VOUT", electrical: true, hint: "Labels with the same name are the same net." }],
    pins: [{ id: "net", name: "Net", sch: [0, 0], bb: [0, 0] }],
    box: [0, -1, 7, 1],
    summary: "Names a net. Every label with the same name is connected.",
    hint: "Use labels instead of long wires: two labels called VOUT are one node.",
    model: "Connectivity only.",
    keywords: "name tag power symbol vcc",
  },
  {
    kind: "npn",
    name: "NPN transistor (2N3904)",
    prefix: "Q",
    group: "Semiconductors",
    component: "bjt-2n3904",
    sim: "supported",
    bb: "board",
    params: bjtParams(BJT_MODELS["2n3904"]),
    pins: [
      { id: "emitter", name: "Emitter (E)", sch: [2, 3], bb: [0, 0] },
      { id: "base", name: "Base (B)", sch: [-3, 0], bb: [1, 0] },
      { id: "collector", name: "Collector (C)", sch: [2, -3], bb: [2, 0] },
    ],
    box: TO92_BOX,
    summary: "Bipolar transistor. TO-92 leads E-B-C with the flat side facing you.",
    hint: "A small base current (into B) lets a collector current about β times larger flow from C to E. As a switch, give it enough base current to saturate (VCE ≈ 0.1–0.2 V).",
    model:
      "Transport-form Ebers–Moll with forward Early effect (Is, βF, βR, VAF), a simplified educational fit to the published 2N3904 SPICE model, not production-grade. Not modelled: high-injection gain roll-off, leakage, ohmic resistances, breakdown, temperature, capacitances.",
    keywords: "bjt 2n3904 transistor npn",
  },
  {
    kind: "pnp",
    name: "PNP transistor (2N3906)",
    prefix: "Q",
    group: "Semiconductors",
    sim: "supported",
    bb: "board",
    params: bjtParams(BJT_MODELS["2n3906"]),
    pins: [
      { id: "emitter", name: "Emitter (E)", sch: [2, -3], bb: [0, 0] },
      { id: "base", name: "Base (B)", sch: [-3, 0], bb: [1, 0] },
      { id: "collector", name: "Collector (C)", sch: [2, 3], bb: [2, 0] },
    ],
    box: TO92_BOX,
    summary: "PNP bipolar transistor, the mirror of the NPN. TO-92 leads E-B-C with the flat side facing you.",
    hint: "Emitter to the positive side. Pulling the base about 0.7 V below the emitter lets current flow out of the collector.",
    model:
      "Transport-form Ebers–Moll with forward Early effect (Is, βF, βR, VAF), a simplified educational fit to the published 2N3906 SPICE model, not production-grade. Same omissions as the NPN model.",
    keywords: "bjt 2n3906 transistor pnp",
  },
  {
    kind: "nmos",
    name: "N-MOSFET (2N7000)",
    prefix: "Q",
    group: "Semiconductors",
    component: "mosfet-2n7000",
    sim: "supported",
    bb: "board",
    params: mosParams(MOS_MODELS["2n7000"]),
    pins: [
      { id: "source", name: "Source (S)", sch: [2, 3], bb: [0, 0] },
      { id: "gate", name: "Gate (G)", sch: [-3, 0], bb: [1, 0] },
      { id: "drain", name: "Drain (D)", sch: [2, -3], bb: [2, 0] },
    ],
    box: TO92_BOX,
    summary: "Enhancement-mode N-channel MOSFET. TO-92 leads S-G-D.",
    hint: "The gate draws no DC current: its voltage alone (above the threshold) turns the channel on. Never leave the gate floating; give it a pull-down resistor.",
    model:
      "Level-1 square law (Shichman–Hodges: VTO, KP, λ; cutoff, triode, saturation; symmetric drain/source), an educational fit, not a manufacturer model. Not modelled: body diode, body effect, subthreshold conduction, temperature, capacitances.",
    keywords: "mosfet fet 2n7000 nmos",
  },
  {
    kind: "pmos",
    name: "P-MOSFET (generic)",
    prefix: "Q",
    group: "Semiconductors",
    sim: "supported",
    bb: "board",
    params: mosParams(MOS_MODELS["pmos-generic"]),
    pins: [
      { id: "source", name: "Source (S)", sch: [2, -3], bb: [0, 0] },
      { id: "gate", name: "Gate (G)", sch: [-3, 0], bb: [1, 0] },
      { id: "drain", name: "Drain (D)", sch: [2, 3], bb: [2, 0] },
    ],
    box: TO92_BOX,
    summary: "Enhancement-mode P-channel MOSFET (generic small-signal). Leads drawn S-G-D.",
    hint: "Source to the positive side; pulling the gate a few volts below the source turns it on. Real P-MOSFET pinouts differ between parts: check your datasheet before building.",
    model:
      "Level-1 square law (VTO < 0, KP, λ) for a generic P-channel part, not any specific transistor. Same omissions as the N-MOSFET model.",
    keywords: "mosfet fet pmos p-channel",
  },
  {
    kind: "ne555",
    name: "555 timer (DIP-8)",
    prefix: "U",
    group: "Integrated circuits",
    component: "timer-ne555",
    sim: "design-only",
    bb: "board",
    params: [],
    pins: dipPins("timer-ne555", 8),
    box: dipBox(8),
    summary: "Timer IC. Straddles the centre channel.",
    hint: "DIP chips go across the centre channel so each pin has its own strip.",
    model: "No simulation model: design and BOM only.",
    keywords: "timer ne555 lm555",
  },
  {
    kind: "74hc00",
    name: "74HC00 quad NAND (DIP-14)",
    prefix: "U",
    group: "Integrated circuits",
    component: "logic-74hc00",
    sim: "design-only",
    bb: "board",
    params: [],
    pins: dipPins("logic-74hc00", 14),
    box: dipBox(14),
    summary: "Four 2-input NAND gates. Straddles the centre channel.",
    hint: "Pin 14 is VCC and pin 7 is GND.",
    model: "No simulation model: design and BOM only.",
    keywords: "logic nand gate cmos",
  },
  {
    kind: "arduino-uno",
    name: "Arduino Uno R3",
    prefix: "U",
    group: "Boards",
    component: "arduino-uno-r3",
    sim: "design-only",
    bb: "off-board",
    params: [],
    pins: modulePins("arduino-uno-r3"),
    box: modBox("arduino-uno-r3"),
    summary: "ATmega328P development board. Sits beside the breadboard.",
    hint: "Design-only: microcontroller emulation is a later phase.",
    model: "No simulation model: design, wiring and BOM only.",
    keywords: "atmega328p microcontroller",
  },
  {
    kind: "esp32",
    name: "ESP32-DevKitC V4",
    prefix: "U",
    group: "Boards",
    component: "esp32-devkitc-v4",
    sim: "design-only",
    bb: "off-board",
    params: [],
    pins: modulePins("esp32-devkitc-v4"),
    box: modBox("esp32-devkitc-v4"),
    summary: "ESP32-WROOM-32E development board. Sits beside the breadboard.",
    hint: "Design-only: microcontroller emulation is a later phase.",
    model: "No simulation model: design, wiring and BOM only.",
    keywords: "wifi microcontroller esp32",
  },
];

const BY_KIND = new Map(PART_SPECS.map((s) => [s.kind, s]));
export const specOf = (kind: string): PartSpec | undefined => BY_KIND.get(kind);

export function defaultParams(kind: string): Record<string, ParamValue> {
  const s = specOf(kind);
  return Object.fromEntries((s?.params ?? []).map((p) => [p.key, p.default]));
}

export const paramOf = (p: Part, key: string): ParamValue | undefined => p.params[key] ?? specOf(p.kind)?.params.find((x) => x.key === key)?.default;
export const numParam = (p: Part, key: string): number => Number(paramOf(p, key));

/** Validates one parameter value. Returns an error message or null. */
export function checkParam(spec: ParamSpec, v: ParamValue | undefined): string | null {
  if (v === undefined) return `${spec.label} is missing`;
  if (spec.kind === "number") {
    if (typeof v !== "number" || !Number.isFinite(v)) return `${spec.label} must be a finite number`;
    if (spec.min !== undefined && (spec.exclusiveMin ? v <= spec.min : v < spec.min)) return `${spec.label} must be ${spec.exclusiveMin ? "greater than" : "at least"} ${spec.min}`;
    if (spec.max !== undefined && v > spec.max) return `${spec.label} must be at most ${spec.max}`;
  } else if (spec.kind === "enum") {
    if (!spec.options?.some((o) => o.v === v)) return `${spec.label}: unknown option "${String(v)}"`;
  } else if (spec.kind === "boolean") {
    if (typeof v !== "boolean") return `${spec.label} must be true or false`;
  } else if (spec.kind === "text") {
    if (typeof v !== "string" || !/^[A-Za-z_][A-Za-z0-9_+\-]{0,23}$/.test(v)) return `${spec.label} must be a short name (letters, digits, _ + −)`;
  }
  return null;
}

/** All invalid parameters of a part, as messages. */
export function partParamErrors(p: Part): string[] {
  const s = specOf(p.kind);
  if (!s) return [`${p.ref}: unknown part kind "${p.kind}"`];
  return s.params.map((ps) => checkParam(ps, paramOf(p, ps.key))).filter((m): m is string => m !== null).map((m) => `${p.ref}: ${m}`);
}

export const diodeModelOf = (p: Part): DiodeModel | undefined =>
  p.kind === "led" ? LED_MODELS[String(paramOf(p, "colour"))] : p.kind === "diode" ? DIODE_MODELS[String(paramOf(p, "model"))] : undefined;
