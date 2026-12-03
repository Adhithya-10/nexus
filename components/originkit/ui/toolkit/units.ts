// Shared maths for the toolkit's instruments: SI formatting, input parsing, E12 series,
// resistor colour bands and power ratings. Pure functions, no React.

const PREFIXES: [number, string][] = [
  [1e9, "G"],
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
];

export type SI = { value: string; unit: string };

/**
 * Significant figures with an SI prefix: 0.0227 A -> { value: "22.7", unit: "mA" }.
 * Rounds first, then picks the prefix, so 999.7 Ω reads "1.00 kΩ" rather than "1000 Ω".
 * trim drops trailing zeros ("4.70" -> "4.7"), for component values rather than measurements.
 */
export function si(v: number, unit: string, opts: { digits?: number; trim?: boolean } = {}): SI {
  const digits = opts.digits ?? 3;
  if (!Number.isFinite(v)) return { value: "—", unit };
  if (v === 0) return { value: opts.trim ? "0" : (0).toPrecision(digits), unit };
  const rounded = Number(v.toPrecision(digits));
  const abs = Math.abs(rounded);
  const [scale, prefix] = PREFIXES.find(([s]) => abs >= s * (1 - 1e-12)) ?? PREFIXES[PREFIXES.length - 1];
  const scaled = rounded / scale;
  let value = Math.abs(scaled) >= 1000 ? scaled.toFixed(0) : scaled.toPrecision(digits);
  if (value.includes("e")) value = String(Number(value));
  if (opts.trim) value = String(Number(value));
  return { value, unit: prefix + unit };
}

/** "22.7 mA" */
export function fmt(v: number, unit: string, opts?: { digits?: number; trim?: boolean }) {
  const o = si(v, unit, opts);
  return `${o.value} ${o.unit}`;
}

const MULT: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/**
 * Parses what someone typed. Blank -> NaN. With prefixes allowed (resistances),
 * "4.7k", "4k7", "1M" and "470" all work; otherwise a plain number only.
 */
export function parseValue(raw: string, allowPrefix = false): number {
  const s = raw.trim().replace(/,/g, ".").replace(/\s+/g, "").replace(/Ω|ohms?$/i, "");
  if (s === "") return NaN;
  if (!allowPrefix) {
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN;
  }
  // 4k7 style (prefix as decimal point)
  const rkm = /^(\d+)([pnuµmkKMG])(\d+)$/.exec(s);
  if (rkm) return Number(`${rkm[1]}.${rkm[3]}`) * MULT[rkm[2]];
  const m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)([pnuµmkKMG]?)$/i.exec(s);
  if (!m) return NaN;
  // "e" is consumed by the exponent group; a bare trailing letter is the prefix (case matters for m/M).
  const pre = /([pnuµmkKMG])$/.exec(s)?.[1] ?? "";
  const num = pre ? Number(s.slice(0, -1)) : Number(s);
  return pre ? num * MULT[pre] : num;
}

// ---------- E12 ----------

export const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2] as const;

const TOL = 1e-9;

/**
 * The smallest E12 value at or above r (the safer choice for a current-limiting resistor).
 * An r that already is an E12 value (within a relative 1e-9) is returned as itself.
 */
export function e12AtOrAbove(r: number): number {
  if (!(r > 0) || !Number.isFinite(r)) return NaN;
  let exp = Math.floor(Math.log10(r));
  let mant = r / 10 ** exp;
  // Guard log10 rounding at decade edges (e.g. 999.9999999 or 1000.0000001).
  if (mant >= 10 * (1 - TOL)) { exp += 1; mant = r / 10 ** exp; }
  if (mant < 1 * (1 - TOL)) { exp -= 1; mant = r / 10 ** exp; }
  const step = E12.find((e) => e >= mant * (1 - TOL));
  const value = step === undefined ? 1.0 * 10 ** (exp + 1) : step * 10 ** exp;
  return Number(value.toPrecision(2));
}

// ---------- Colour code ----------

export type Band = { name: string; color: string };

const DIGIT_BANDS: Band[] = [
  { name: "Black", color: "#111111" },
  { name: "Brown", color: "#7a4a24" },
  { name: "Red", color: "#d8312b" },
  { name: "Orange", color: "#f08a1c" },
  { name: "Yellow", color: "#f4d21f" },
  { name: "Green", color: "#2e9d4a" },
  { name: "Blue", color: "#2a6fdb" },
  { name: "Violet", color: "#8a3fc4" },
  { name: "Grey", color: "#8c8f94" },
  { name: "White", color: "#f2f2f2" },
];
const GOLD: Band = { name: "Gold", color: "#d4a64a" };
const SILVER: Band = { name: "Silver", color: "#c3c7cc" };

/**
 * 4-band code for a 2-significant-digit value: digit, digit, multiplier, tolerance (gold, ±5 %).
 * 150 Ω -> Brown Green Brown Gold; 4.7 kΩ -> Yellow Violet Red Gold; 1 Ω -> Brown Black Gold Gold.
 * Null when the multiplier falls outside silver (×0.01) … white (×10⁹).
 */
export function colourBands(value: number): Band[] | null {
  if (!(value > 0) || !Number.isFinite(value)) return null;
  const [mant, e] = value.toExponential(1).split("e"); // "1.5", "+2"
  const d1 = Number(mant[0]);
  const d2 = Number(mant[2]);
  const multExp = Number(e) - 1; // value = (d1 d2) × 10^multExp
  let mult: Band;
  if (multExp === -2) mult = SILVER;
  else if (multExp === -1) mult = GOLD;
  else if (multExp >= 0 && multExp <= 9) mult = DIGIT_BANDS[multExp];
  else return null;
  return [DIGIT_BANDS[d1], DIGIT_BANDS[d2], mult, GOLD];
}

// ---------- Power ratings ----------

export const RATINGS = [0.125, 0.25, 0.5, 1, 2] as const;

/** The smallest standard rating with at least 2× headroom over p; null past 2 W. */
export function ratingFor(p: number): number | null {
  const need = 2 * p;
  return RATINGS.find((r) => r >= need * (1 - TOL)) ?? null;
}

export function ratingLabel(r: number): string {
  const frac: Record<number, string> = { 0.125: "⅛ W", 0.25: "¼ W", 0.5: "½ W", 1: "1 W", 2: "2 W" };
  return frac[r] ?? `${r} W`;
}

// ---------- Calculators ----------

export type Ohm = { i: number; p: number };
export function ohm(v: number, r: number): Ohm {
  const i = v / r;
  return { i, p: v * i };
}

export type Divider = { r2eff: number; vout: number; i: number; p: number; ratio: number };
/** rl: NaN or undefined = no load. */
export function divider(vin: number, r1: number, r2: number, rl?: number): Divider {
  const loaded = rl !== undefined && Number.isFinite(rl);
  const r2eff = loaded ? (r2 * (rl as number)) / (r2 + (rl as number)) : r2;
  const ratio = r2eff / (r1 + r2eff);
  const vout = vin * ratio;
  const i = vin / (r1 + r2eff);
  return { r2eff, vout, i, p: vin * i, ratio };
}

export type Led = { rExact: number; rE12: number; i: number; pR: number; rating: number | null; pLed: number };
/** ifA in amperes. */
export function ledResistor(vs: number, vf: number, ifA: number): Led {
  const rExact = (vs - vf) / ifA;
  const rE12 = e12AtOrAbove(rExact);
  const i = (vs - vf) / rE12;
  const pR = i * i * rE12;
  return { rExact, rE12, i, pR, rating: ratingFor(pR), pLed: vf * i };
}
