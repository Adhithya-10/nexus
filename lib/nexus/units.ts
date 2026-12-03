// NEXUS engineering units. Everything inside lib/nexus is SI (V, A, Ω, W, F, H, Hz, s, m, rad).
// Prefixes and display units exist only at the interface: parse what someone types into SI, format SI for display.
// Pure TypeScript, no React, no DOM. Relative imports with .ts extensions so `node --test` runs it unbundled.

export type Quantity =
  | "voltage"
  | "current"
  | "resistance"
  | "power"
  | "capacitance"
  | "inductance"
  | "frequency"
  | "time"
  | "length"
  | "angle"
  | "ratio"
  | "gain-db"
  | "power-dbm"
  | "bitrate"
  | "dimensionless";

export type UnitDef = { readonly quantity: Quantity; readonly symbol: string; readonly name: string };

export const UNITS: Record<Quantity, UnitDef> = {
  voltage: { quantity: "voltage", symbol: "V", name: "volt" },
  current: { quantity: "current", symbol: "A", name: "ampere" },
  resistance: { quantity: "resistance", symbol: "Ω", name: "ohm" },
  power: { quantity: "power", symbol: "W", name: "watt" },
  capacitance: { quantity: "capacitance", symbol: "F", name: "farad" },
  inductance: { quantity: "inductance", symbol: "H", name: "henry" },
  frequency: { quantity: "frequency", symbol: "Hz", name: "hertz" },
  time: { quantity: "time", symbol: "s", name: "second" },
  length: { quantity: "length", symbol: "m", name: "metre" },
  angle: { quantity: "angle", symbol: "rad", name: "radian" },
  ratio: { quantity: "ratio", symbol: "", name: "ratio" },
  "gain-db": { quantity: "gain-db", symbol: "dB", name: "decibel" },
  "power-dbm": { quantity: "power-dbm", symbol: "dBm", name: "decibel-milliwatt" },
  bitrate: { quantity: "bitrate", symbol: "bit/s", name: "bit per second" },
  dimensionless: { quantity: "dimensionless", symbol: "", name: "" },
};

export type Prefix = { readonly symbol: string; readonly factor: number; readonly name: string };

export const PREFIXES: ReadonlyArray<Prefix> = [
  { symbol: "T", factor: 1e12, name: "tera" },
  { symbol: "G", factor: 1e9, name: "giga" },
  { symbol: "M", factor: 1e6, name: "mega" },
  { symbol: "k", factor: 1e3, name: "kilo" },
  { symbol: "", factor: 1, name: "" },
  { symbol: "m", factor: 1e-3, name: "milli" },
  { symbol: "µ", factor: 1e-6, name: "micro" },
  { symbol: "n", factor: 1e-9, name: "nano" },
  { symbol: "p", factor: 1e-12, name: "pico" },
  { symbol: "f", factor: 1e-15, name: "femto" },
];

const PREFIX_FACTOR: Record<string, number> = {
  T: 1e12, G: 1e9, M: 1e6, k: 1e3, K: 1e3, "": 1, m: 1e-3, u: 1e-6, "µ": 1e-6, "μ": 1e-6, n: 1e-9, p: 1e-12, f: 1e-15,
};

/** The factor for a prefix symbol, or undefined. "u", "µ" (micro sign) and "μ" (Greek mu) are all micro. */
export function prefixFactor(symbol: string): number | undefined {
  return PREFIX_FACTOR[symbol];
}

/** A display unit choice: prefix + base unit (e.g. "kΩ" = 1e3 Ω). */
export type UnitOption = { readonly label: string; readonly factor: number };

/** The display units offered for a quantity, from a list of prefix symbols. */
export function unitOptions(quantity: Quantity, prefixes: ReadonlyArray<string>): UnitOption[] {
  const sym = UNITS[quantity].symbol;
  return prefixes.map((p) => ({ label: `${p === "u" ? "µ" : p}${sym}`, factor: PREFIX_FACTOR[p] ?? 1 }));
}

/** Converts a value in a display unit to SI. */
export const toSI = (value: number, factor: number): number => value * factor;
/** Converts an SI value to a display unit. */
export const fromSI = (value: number, factor: number): number => value / factor;

export type ParseResult = { readonly ok: true; readonly value: number } | { readonly ok: false; readonly error: string };

/**
 * Parses a typed quantity into SI. Accepts "4.7", "4.7k", "4k7" (RKM code), "2.2 µF", "1e-6", "-3.3", "100mV",
 * with the unit symbol optional. Case matters for m (milli) vs M (mega). Blank is an error, not zero.
 */
export function parseQuantity(raw: string, unitSymbol = ""): ParseResult {
  let s = raw.trim().replace(/\s+/g, "").replace(/,/g, ".");
  if (s === "") return { ok: false, error: "Enter a value" };
  if (unitSymbol !== "" && s.endsWith(unitSymbol)) s = s.slice(0, -unitSymbol.length);
  if (unitSymbol === "Ω") s = s.replace(/(ohms?|R)$/i, (m) => (m === "R" || /ohm/i.test(m) ? "" : m));
  const rkm = /^(\d+)([TGMkKmuµμnpfR])(\d+)$/.exec(s);
  if (rkm) {
    const factor = rkm[2] === "R" ? 1 : PREFIX_FACTOR[rkm[2]];
    return { ok: true, value: Number(`${rkm[1]}.${rkm[3]}`) * factor };
  }
  const m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)([TGMkKmuµμnpf]?)$/.exec(s);
  if (!m) return { ok: false, error: "Not a number" };
  const value = Number(m[1]) * (PREFIX_FACTOR[m[2]] ?? 1);
  if (!Number.isFinite(value)) return { ok: false, error: "Out of range" };
  return { ok: true, value };
}

export type Formatted = { readonly value: string; readonly unit: string; readonly text: string };

/**
 * Formats an SI value with an engineering prefix and significant figures: 0.0227, "A" → "22.7 mA".
 * Rounds first, so 999.97 Ω at 3 s.f. reads "1.00 kΩ". Non-finite values read "—".
 * Unit-less quantities (ratios, dB) are never prefixed.
 */
export function formatSI(v: number, unit: string, digits = 4, opts: { prefix?: boolean; trim?: boolean } = {}): Formatted {
  const usePrefix = opts.prefix ?? (unit !== "" && unit !== "dB" && unit !== "dBm" && unit !== "%" && unit !== "°");
  if (!Number.isFinite(v)) return { value: "—", unit, text: `— ${unit}`.trim() };
  if (v === 0 || !usePrefix) {
    let value = v === 0 ? "0" : smartFixed(v, digits);
    if (opts.trim) value = String(Number(value));
    return { value, unit, text: unit ? `${value} ${unit}` : value };
  }
  const rounded = Number(v.toPrecision(digits));
  const abs = Math.abs(rounded);
  const p = PREFIXES.find((x) => abs >= x.factor * (1 - 1e-12)) ?? PREFIXES[PREFIXES.length - 1];
  const scaled = rounded / p.factor;
  let value = Math.abs(scaled) >= 10 ** digits ? scaled.toFixed(0) : scaled.toPrecision(digits);
  if (value.includes("e")) value = String(Number(value));
  if (opts.trim) value = String(Number(value));
  const u = `${p.symbol}${unit}`;
  return { value, unit: u, text: `${value} ${u}` };
}

/** Fixed significant figures without exponent notation for moderate magnitudes. */
function smartFixed(v: number, digits: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e-4 && abs < 1e9) {
    const decimals = Math.max(0, digits - 1 - Math.floor(Math.log10(abs)));
    return v.toFixed(Math.min(decimals, 12));
  }
  return v.toExponential(digits - 1);
}

/** Shorthand: "22.7 mA". */
export const fmt = (v: number, unit: string, digits = 4): string => formatSI(v, unit, digits).text;

/** Degrees ↔ radians. */
export const deg = (rad: number): number => (rad * 180) / Math.PI;
export const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Physical constants (CODATA 2018, exact where SI defines them). */
export const CONSTANTS = {
  /** Speed of light in vacuum, m/s (exact). */
  c: 299_792_458,
  /** Boltzmann constant, J/K (exact). */
  k: 1.380649e-23,
  /** Elementary charge, C (exact). */
  q: 1.602176634e-19,
  /** Vacuum permittivity, F/m. */
  epsilon0: 8.8541878128e-12,
  /** Vacuum permeability, H/m. */
  mu0: 1.25663706212e-6,
} as const;
