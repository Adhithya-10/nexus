// Educational semiconductor models for the Learn lessons. SI in and out. These are idealised textbook models, not
// device fits: every UI that shows them labels them "educational model". Pure TypeScript, no React, no DOM.

import { ledSeriesResistor, seriesAtOrAbove, E12 } from "../circuit.ts";

// ---------- BJT (NPN, common emitter, constant-drop model) ----------

export type BjtRegion = "cutoff" | "active" | "saturation";

/**
 * Collector current with a saturation clamp: IC = min(β·IB, IC(sat)). IB ≤ 0 gives cutoff (IC = 0).
 * `icSat` is the most current the collector circuit allows, (VCC − VCE(sat)) / RC.
 */
export function bjtCollectorCurrent(ib: number, beta: number, icSat: number): { ic: number; region: BjtRegion } {
  if (!(ib > 0) || !(beta > 0)) return { ic: 0, region: "cutoff" };
  const active = beta * ib;
  if (icSat <= 0) return { ic: 0, region: "saturation" };
  return active >= icSat ? { ic: icSat, region: "saturation" } : { ic: active, region: "active" };
}

export type BjtCircuit = {
  /** Base drive voltage (V) applied through RB. */
  readonly vbb: number;
  readonly rb: number;
  readonly vcc: number;
  readonly rc: number;
  readonly beta: number;
  /** Base-emitter drop when conducting, V. 0.7 V is the usual silicon textbook value. */
  readonly vbeOn?: number;
  /** Collector-emitter voltage in saturation, V. 0.2 V is a common textbook value. */
  readonly vceSat?: number;
};

export type BjtOperatingPoint = {
  readonly ib: number;
  readonly ic: number;
  readonly ie: number;
  readonly vce: number;
  readonly icSat: number;
  /** β·IB, what the collector would carry without the clamp. */
  readonly icActive: number;
  readonly region: BjtRegion;
  /** Power dissipated in the transistor ≈ VCE·IC + VBE·IB, W. */
  readonly pd: number;
};

/** Common-emitter switch/amplifier: VBB–RB into the base, VCC–RC into the collector, emitter grounded. */
export function bjtOperatingPoint(c: BjtCircuit): BjtOperatingPoint {
  const vbeOn = c.vbeOn ?? 0.7;
  const vceSat = c.vceSat ?? 0.2;
  const ib = c.rb > 0 && c.vbb > vbeOn ? (c.vbb - vbeOn) / c.rb : 0;
  const icSat = c.rc > 0 ? Math.max(0, (c.vcc - vceSat) / c.rc) : Number.POSITIVE_INFINITY;
  const { ic, region } = bjtCollectorCurrent(ib, c.beta, icSat);
  const vce = region === "saturation" ? vceSat : c.vcc - ic * c.rc;
  const vbe = ib > 0 ? vbeOn : Math.max(0, c.vbb);
  return { ib, ic, ie: ic + ib, vce, icSat, icActive: c.beta * ib, region, pd: vce * ic + vbe * ib };
}

// ---------- MOSFET (n-channel enhancement, long-channel square law) ----------

export type MosfetRegion = "cutoff" | "triode" | "saturation";

/** Region by terminal voltages: cutoff VGS ≤ Vth; triode VDS < VGS − Vth; saturation VDS ≥ VGS − Vth. */
export function mosfetRegion(vgs: number, vds: number, vth: number): MosfetRegion {
  const vov = vgs - vth;
  if (vov <= 0) return "cutoff";
  return vds < vov ? "triode" : "saturation";
}

export type MosfetParams = {
  readonly vth: number;
  /** Transconductance parameter k = k′n·(W/L) = µn·Cox·W/L, A/V². */
  readonly k: number;
  /** Channel-length modulation, 1/V. 0 = ideal flat saturation. */
  readonly lambda?: number;
};

/**
 * Long-channel square-law drain current (NMOS, VDS ≥ 0):
 *   cutoff:     ID = 0
 *   triode:     ID = k·[(VGS − Vth)·VDS − VDS²/2]
 *   saturation: ID = (k/2)·(VGS − Vth)²·(1 + λ·VDS)
 */
export function mosfetDrainCurrent(vgs: number, vds: number, p: MosfetParams): { id: number; region: MosfetRegion; vov: number } {
  const vov = vgs - p.vth;
  const v = Math.max(0, vds);
  const region = mosfetRegion(vgs, v, p.vth);
  if (region === "cutoff") return { id: 0, region, vov };
  if (region === "triode") return { id: p.k * (vov * v - (v * v) / 2), region, vov };
  return { id: (p.k / 2) * vov * vov * (1 + (p.lambda ?? 0) * v), region, vov };
}

/** Saturation transconductance gm = k·(VGS − Vth) (λ = 0), S. */
export const mosfetGm = (vgs: number, p: MosfetParams): number => (vgs > p.vth ? p.k * (vgs - p.vth) : 0);

/** Small-VDS channel resistance in triode, RDS ≈ 1 / (k·(VGS − Vth)), Ω. Infinite in cutoff. */
export const mosfetRdsOn = (vgs: number, p: MosfetParams): number => (vgs > p.vth ? 1 / (p.k * (vgs - p.vth)) : Number.POSITIVE_INFINITY);

/** NMOS low-side switch: VDD through a load RD into the drain, source grounded. Solves ID and VDS together. */
export function mosfetLowSide(vgs: number, vdd: number, rd: number, p: MosfetParams): { id: number; vds: number; region: MosfetRegion } {
  const vov = vgs - p.vth;
  if (vov <= 0 || !(rd > 0)) return { id: 0, vds: vdd, region: "cutoff" };
  // Try saturation (λ = 0 for the solve).
  const idSat = (p.k / 2) * vov * vov;
  const vdsSat = vdd - idSat * rd;
  if (vdsSat >= vov) return { id: idSat, vds: vdsSat, region: "saturation" };
  // Triode: VDS = VDD − RD·k·(vov·VDS − VDS²/2)  →  (k·RD/2)·VDS² − (1 + k·RD·vov)·VDS + VDD = 0, smaller root.
  const a = (p.k * rd) / 2;
  const b = -(1 + p.k * rd * vov);
  const disc = b * b - 4 * a * vdd;
  const vds = (-b - Math.sqrt(Math.max(0, disc))) / (2 * a);
  return { id: (vdd - vds) / rd, vds, region: "triode" };
}

// ---------- LEDs ----------

export type LedColour = {
  readonly id: string;
  readonly name: string;
  /** Typical forward-voltage range at about 20 mA for standard indicator LEDs, V. */
  readonly vfMin: number;
  readonly vfMax: number;
  /** A typical value used for calculation, V. */
  readonly vfTyp: number;
  /** Approximate peak wavelength range, nm (display only). */
  readonly wavelength: string;
  /** Display colour. */
  readonly hex: string;
};

/**
 * Typical forward voltages of common indicator LEDs at about 20 mA. These are typical ranges, not specifications:
 * the exact value depends on the semiconductor, the part and the current. Always check your LED's datasheet.
 * Spot check: Kingbright WP7113SRD/D (5 mm Super Bright Red) gives VF 1.85 V typ, 2.5 V max at 20 mA
 * (https://www.kingbrightusa.com/images/catalog/SPEC/WP7113SRD-D.pdf), so a real red part can exceed vfMax here.
 */
export const LED_COLOURS: ReadonlyArray<LedColour> = [
  { id: "ir", name: "Infrared", vfMin: 1.2, vfMax: 1.6, vfTyp: 1.3, wavelength: "850–940 nm", hex: "#7a2a3a" },
  { id: "red", name: "Red", vfMin: 1.8, vfMax: 2.2, vfTyp: 2.0, wavelength: "620–645 nm", hex: "#ff3b3b" },
  { id: "orange", name: "Orange", vfMin: 1.9, vfMax: 2.2, vfTyp: 2.0, wavelength: "600–620 nm", hex: "#ff8a1f" },
  { id: "yellow", name: "Yellow", vfMin: 1.9, vfMax: 2.4, vfTyp: 2.1, wavelength: "585–595 nm", hex: "#ffd21f" },
  { id: "green", name: "Green (InGaN)", vfMin: 2.8, vfMax: 3.4, vfTyp: 3.1, wavelength: "515–530 nm", hex: "#2bff7a" },
  { id: "blue", name: "Blue", vfMin: 2.8, vfMax: 3.4, vfTyp: 3.1, wavelength: "460–475 nm", hex: "#3b7bff" },
  { id: "white", name: "White", vfMin: 2.8, vfMax: 3.4, vfTyp: 3.1, wavelength: "broadband", hex: "#f2f5fa" },
];

export type LedDesign = {
  /** Exact resistor for the target current, Ω. */
  readonly rExact: number;
  /** Next E12 value at or above (current stays at or below target), Ω. */
  readonly rE12: number;
  /** Current with the E12 resistor, A. */
  readonly iActual: number;
  /** Power in the resistor, W. */
  readonly pResistor: number;
  /** Power in the LED ≈ Vf·I, W. */
  readonly pLed: number;
};

/** Series resistor for an LED, rounded up to E12, with the resulting current and powers. NaN when Vs ≤ Vf. */
export function ledDesign(vs: number, vf: number, iTarget: number): LedDesign {
  const rExact = ledSeriesResistor(vs, vf, iTarget);
  const rE12 = seriesAtOrAbove(rExact, E12);
  const iActual = rE12 > 0 ? (vs - vf) / rE12 : Number.NaN;
  return { rExact, rE12, iActual, pResistor: iActual * iActual * rE12, pLed: vf * iActual };
}
