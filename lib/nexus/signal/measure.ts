// Automatic measurements on sampled data, as a digital oscilloscope makes them. Pure TypeScript, SI units.
// Every value is computed from the samples given; nothing is taken from a generator's settings.
//
// Definitions:
// - Vmax / Vmin: the largest / smallest sample.  Vpp = Vmax − Vmin.
// - Vpk: the peak magnitude, max |v| over the record (NOT half of Vpp; for a 2 V sine on a 1 V offset Vpk = 3 V).
// - Vavg: the arithmetic mean.  Vrms: the true RMS √(mean v²), DC included.
//   Both are taken over a whole number of periods (from the first to the last rising mean-crossing) when at least two
//   crossings exist, so a partial cycle does not bias them; otherwise over the whole record. `basis` says which.
// - Period: mean-crossing detection. The reference level is the record's mean; a crossing counts once the signal has
//   been below (level − hysteresis); its time is found by linear interpolation between the two samples around it.
//   Period = (last − first rising crossing) / (number of crossings − 1), averaged over every cycle in the record.
// - Duty: the fraction of each period above the 50 % level (Vmax + Vmin)/2, from rising and falling crossings.
// - Phase (CH1 → CH2): 360·(t1 − t2)/T from matched rising crossings, wrapped to (−180°, 180°]; positive when CH2 leads.
// Fewer than two crossings: period, frequency, duty and phase are returned with valid = false.

import type { Measurement, MeasurementKind, SampledSignal, SignalOrigin } from "../models.ts";

export type Stats = { readonly max: number; readonly min: number; readonly mean: number; readonly rms: number; readonly n: number };

/** Max, min, mean and RMS over samples [from, to). */
export function stats(x: ArrayLike<number>, from = 0, to = x.length): Stats {
  let max = -Infinity;
  let min = Infinity;
  let sum = 0;
  let sq = 0;
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(x.length, Math.ceil(to));
  for (let i = a; i < b; i++) {
    const v = x[i];
    if (v > max) max = v;
    if (v < min) min = v;
    sum += v;
    sq += v * v;
  }
  const n = b - a;
  return n > 0 ? { max, min, mean: sum / n, rms: Math.sqrt(sq / n), n } : { max: NaN, min: NaN, mean: NaN, rms: NaN, n: 0 };
}

/**
 * Crossings of `level` in one direction, as fractional sample indices (linear interpolation).
 * Hysteresis (volts, ≥ 0) re-arms the detector only after the signal has gone back past level ∓ hysteresis,
 * so noise near the level does not produce extra crossings.
 */
export function crossings(x: ArrayLike<number>, level: number, direction: "rising" | "falling" = "rising", hysteresis = 0): number[] {
  const out: number[] = [];
  const n = x.length;
  if (n < 2) return out;
  const s = direction === "rising" ? 1 : -1;
  // Work on s·(x − level): a rising crossing of that through 0.
  const h = Math.abs(hysteresis);
  let armed = false;
  for (let i = 0; i < n; i++) {
    const v = s * (x[i] - level);
    if (!armed) {
      if (v < -h || (h === 0 && v < 0)) armed = true;
      continue;
    }
    if (v >= 0 && i > 0) {
      const prev = s * (x[i - 1] - level);
      const frac = prev < 0 && v !== prev ? -prev / (v - prev) : 0;
      out.push(i - 1 + frac);
      armed = false;
    }
  }
  return out;
}

/** Default hysteresis: 2 % of the record's peak-to-peak. */
export const defaultHysteresis = (st: Stats): number => (Number.isFinite(st.max - st.min) ? 0.02 * (st.max - st.min) : 0);

export type PeriodResult = { readonly period: number; readonly frequency: number; readonly valid: boolean; readonly cycles: number; readonly first: number; readonly last: number };

/** Period (s) from rising mean-crossings over every whole cycle in the record. */
export function measurePeriod(x: ArrayLike<number>, fs: number, level?: number, hysteresis?: number): PeriodResult {
  const st = stats(x);
  const lv = level ?? st.mean;
  const c = crossings(x, lv, "rising", hysteresis ?? defaultHysteresis(st));
  if (c.length < 2 || !(st.max - st.min > 0)) return { period: NaN, frequency: NaN, valid: false, cycles: 0, first: NaN, last: NaN };
  const cycles = c.length - 1;
  const period = (c[c.length - 1] - c[0]) / cycles / fs;
  return { period, frequency: 1 / period, valid: true, cycles, first: c[0], last: c[c.length - 1] };
}

/** Duty cycle 0..1: time above the 50 % level per period, averaged over complete high pulses. */
export function measureDuty(x: ArrayLike<number>, fs: number): { duty: number; valid: boolean } {
  const st = stats(x);
  const mid = (st.max + st.min) / 2;
  const h = defaultHysteresis(st);
  const rise = crossings(x, mid, "rising", h);
  const fall = crossings(x, mid, "falling", h);
  if (rise.length < 2 || fall.length < 1 || !(st.max - st.min > 0)) return { duty: NaN, valid: false };
  const period = (rise[rise.length - 1] - rise[0]) / (rise.length - 1);
  let highSum = 0;
  let count = 0;
  let j = 0;
  for (let i = 0; i < rise.length; i++) {
    while (j < fall.length && fall[j] <= rise[i]) j++;
    if (j >= fall.length) break;
    const w = fall[j] - rise[i];
    if (w < period) {
      highSum += w;
      count++;
    }
  }
  if (count === 0) return { duty: NaN, valid: false };
  void fs;
  return { duty: highSum / count / period, valid: true };
}

/** Wraps degrees to (−180, 180]. */
export function wrapDeg(d: number): number {
  let r = d % 360;
  if (r > 180) r -= 360;
  if (r <= -180 + 1e-9) r += 360; // −180° (to rounding) reads +180°
  return r;
}

/**
 * Phase of b relative to a, degrees in (−180, 180], positive when b leads a. Both records share fs and t0.
 * Uses each record's mean as its reference level and a's period; averaged as a circular mean over every crossing of a.
 */
export function measurePhase(a: ArrayLike<number>, b: ArrayLike<number>, fs: number): { phaseDeg: number; valid: boolean } {
  const pa = measurePeriod(a, fs);
  const sa = stats(a);
  const sb = stats(b);
  const ca = crossings(a, sa.mean, "rising", defaultHysteresis(sa));
  const cb = crossings(b, sb.mean, "rising", defaultHysteresis(sb));
  if (!pa.valid || cb.length < 2) return { phaseDeg: NaN, valid: false };
  const T = pa.period * fs; // in samples
  let sx = 0;
  let sy = 0;
  let j = 0;
  for (const t1 of ca) {
    // nearest crossing of b
    while (j + 1 < cb.length && Math.abs(cb[j + 1] - t1) <= Math.abs(cb[j] - t1)) j++;
    const ph = (2 * Math.PI * (t1 - cb[j])) / T;
    sx += Math.cos(ph);
    sy += Math.sin(ph);
  }
  return { phaseDeg: wrapDeg((Math.atan2(sy, sx) * 180) / Math.PI), valid: true };
}

export type MeasurementSet = Readonly<Record<MeasurementKind, Measurement>> & {
  /** What Vavg and Vrms were averaged over. */
  readonly basis: "integer-periods" | "whole-record";
};

const m = (kind: MeasurementKind, value: number, unit: string, valid: boolean, origin: SignalOrigin): Measurement => ({
  kind,
  value: valid ? value : NaN,
  unit,
  valid: valid && Number.isFinite(value),
  origin,
});

/** Every measurement of one record. `phase` is NaN/invalid here (it needs two channels: measurePhase). */
export function measureAll(x: ArrayLike<number>, fs: number, origin: SignalOrigin = "generated"): MeasurementSet {
  const all = stats(x);
  const ok = all.n > 0;
  const per = measurePeriod(x, fs);
  const duty = measureDuty(x, fs);
  const win = per.valid ? stats(x, Math.round(per.first), Math.round(per.last)) : all;
  const basis = per.valid && win.n > 0 ? "integer-periods" : "whole-record";
  const w = basis === "integer-periods" ? win : all;
  return {
    basis,
    vmax: m("vmax", all.max, "V", ok, origin),
    vmin: m("vmin", all.min, "V", ok, origin),
    vpp: m("vpp", all.max - all.min, "V", ok, origin),
    vpk: m("vpk", Math.max(Math.abs(all.max), Math.abs(all.min)), "V", ok, origin),
    vavg: m("vavg", w.mean, "V", ok, origin),
    vrms: m("vrms", w.rms, "V", ok, origin),
    period: m("period", per.period, "s", per.valid, origin),
    frequency: m("frequency", per.frequency, "Hz", per.valid, origin),
    duty: m("duty", duty.duty, "", duty.valid, origin),
    phase: m("phase", NaN, "°", false, origin),
  };
}

/** Measurements of a SampledSignal (its origin carried through). */
export const measureSignal = (s: SampledSignal): MeasurementSet => measureAll(s.samples, s.fs, s.origin);
