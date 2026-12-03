// Periodic waveform definitions for the function generator: exact evaluation, sampling and analytic properties.
// Pure TypeScript, SI units throughout (s, Hz, V). No React, no DOM.
//
// Conventions (one place, so the scope, the tests and the docs agree):
// - `amplitude` is the PEAK amplitude A in volts, measured from the DC offset. For every shape here the output swings
//   between offset − A and offset + A, so Vpp = 2·A for all of them (the pulse included: it switches between those two
//   levels with a duty cycle D).
// - `phaseDeg` is in DEGREES. A positive phase advances the waveform: v(t) = offset + A·u(f·t + phaseDeg/360), where
//   u(p) is the unit shape of period 1.
// - Every unit shape has a rising crossing of its mid-level at p = 0 (sine, triangle, sawtooth) or a rising edge at
//   p = 0 (square, pulse), so a trigger on the rising edge at the offset level lands at t = −phase/(360·f) + k/f.
// - `duty` is the fraction of each period spent at the high level, 0 < D < 1. It applies to "pulse" only; "square" is
//   a pulse fixed at D = 0.5.

export type WaveShape = "sine" | "square" | "triangle" | "sawtooth" | "pulse";

export const WAVE_SHAPES: ReadonlyArray<{ id: WaveShape; label: string }> = [
  { id: "sine", label: "Sine" },
  { id: "square", label: "Square" },
  { id: "triangle", label: "Triangle" },
  { id: "sawtooth", label: "Sawtooth" },
  { id: "pulse", label: "Pulse" },
];

export type WaveformDef = {
  readonly shape: WaveShape;
  /** Hz, > 0. */
  readonly frequency: number;
  /** Peak amplitude A in volts (Vpp = 2·A). */
  readonly amplitude: number;
  /** Phase in degrees; positive advances the waveform. */
  readonly phaseDeg: number;
  /** DC offset in volts. */
  readonly offset: number;
  /** Duty cycle 0..1 (pulse only; square is fixed at 0.5). */
  readonly duty: number;
};

export const DEFAULT_WAVEFORM: WaveformDef = { shape: "sine", frequency: 1000, amplitude: 1, phaseDeg: 0, offset: 0, duty: 0.5 };

/** Clamp a duty cycle to the open interval the generator supports (1 % to 99 %). */
export const clampDuty = (d: number): number => (Number.isFinite(d) ? Math.min(0.99, Math.max(0.01, d)) : 0.5);

/** The effective duty cycle: 0.5 for square, the clamped setting for pulse, NaN for shapes without one. */
export function effectiveDuty(def: WaveformDef): number {
  if (def.shape === "square") return 0.5;
  if (def.shape === "pulse") return clampDuty(def.duty);
  return Number.NaN;
}

/** Unit shape u(p) with period 1, values in [−1, 1]. */
export function unitShape(shape: WaveShape, p: number, duty = 0.5): number {
  const f = p - Math.floor(p);
  switch (shape) {
    case "sine":
      return Math.sin(2 * Math.PI * f);
    case "square":
      return f < 0.5 ? 1 : -1;
    case "pulse":
      return f < clampDuty(duty) ? 1 : -1;
    case "triangle":
      // 0 at p = 0 rising, +1 at ¼, −1 at ¾.
      return f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4;
    case "sawtooth": {
      // Rising ramp, 0 at p = 0, approaching +1 just before p = ½, jumping to −1 at ½.
      const g = f + 0.5;
      return 2 * (g - Math.floor(g)) - 1;
    }
  }
}

/** Exact value of the waveform at time t (s). */
export function valueAt(def: WaveformDef, t: number): number {
  const p = def.frequency * t + def.phaseDeg / 360;
  return def.offset + def.amplitude * unitShape(def.shape, p, def.duty);
}

/**
 * Samples n points at sample rate fs (Hz), the first at t0 (s): x[i] = v(t0 + i/fs).
 * Writes into `out` when given (length ≥ n) to avoid allocation in render loops.
 */
export function sample(def: WaveformDef, fs: number, n: number, t0 = 0, out?: Float64Array): Float64Array {
  const x = out ?? new Float64Array(n);
  const dt = 1 / fs;
  for (let i = 0; i < n; i++) x[i] = valueAt(def, t0 + i * dt);
  return x;
}

export type WaveformProperties = {
  /** Most positive value, V (offset + A). */
  readonly vmax: number;
  /** Most negative value, V (offset − A). */
  readonly vmin: number;
  /** Peak-to-peak, V (2·A). */
  readonly vpp: number;
  /** Peak magnitude max |v|, V (|offset| + A). */
  readonly vpk: number;
  /** Mean (DC) value, V. offset for symmetric shapes; offset + A·(2D − 1) for a pulse. */
  readonly vdc: number;
  /** RMS of the AC part (mean removed), V. */
  readonly vacRms: number;
  /** True RMS including DC, √(Vac_rms² + Vdc²), V. */
  readonly vrms: number;
  /** Period, s. */
  readonly period: number;
  /** Duty cycle 0..1, NaN for shapes without one. */
  readonly duty: number;
  /** Crest factor of the AC part, A / Vac_rms. */
  readonly crest: number;
};

/**
 * Theoretical properties.
 * AC RMS: sine A/√2, square A, triangle A/√3, sawtooth A/√3,
 * pulse 2·A·√(D(1 − D)) (a two-level signal ±A about the offset, high for a fraction D).
 */
export function properties(def: WaveformDef): WaveformProperties {
  const A = Math.abs(def.amplitude);
  const D = effectiveDuty(def);
  let vacRms: number;
  let vdc = def.offset;
  switch (def.shape) {
    case "sine":
      vacRms = A / Math.SQRT2;
      break;
    case "square":
      vacRms = A;
      break;
    case "triangle":
    case "sawtooth":
      vacRms = A / Math.sqrt(3);
      break;
    case "pulse":
      vacRms = 2 * A * Math.sqrt(D * (1 - D));
      vdc = def.offset + def.amplitude * (2 * D - 1);
      break;
  }
  const vmax = def.offset + A;
  const vmin = def.offset - A;
  return {
    vmax,
    vmin,
    vpp: 2 * A,
    vpk: Math.max(Math.abs(vmax), Math.abs(vmin)),
    vdc,
    vacRms,
    vrms: Math.sqrt(vacRms * vacRms + vdc * vdc),
    period: def.frequency > 0 ? 1 / def.frequency : Number.NaN,
    duty: D,
    crest: vacRms > 0 ? A / vacRms : Number.NaN,
  };
}
