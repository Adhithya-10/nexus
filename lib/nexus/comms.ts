// Communication-system relations, SI in and out (Hz, m, s, W, bit/s); levels in dB / dBm.
// Pure functions: no React, no DOM. They return NaN (never throw) where there is no physical answer; the Toolkit's
// calculator definitions validate first and explain why.

import { CONSTANTS } from "./units.ts";

const LOG10_4PI_OVER_C_DB = 20 * Math.log10((4 * Math.PI) / CONSTANTS.c);

// ---------- Wavelength ----------

/**
 * λ = v / f with v = VF · c. The velocity factor VF (0 < VF ≤ 1) is 1 in vacuum (≈ air), about 0.66 in solid-PE coax.
 */
export function wavelength(f: number, velocityFactor = 1): number {
  if (!(f > 0) || !(velocityFactor > 0)) return Number.NaN;
  return (CONSTANTS.c * velocityFactor) / f;
}

/** f = v / λ with v = VF · c. */
export function frequencyFromWavelength(lambda: number, velocityFactor = 1): number {
  if (!(lambda > 0) || !(velocityFactor > 0)) return Number.NaN;
  return (CONSTANTS.c * velocityFactor) / lambda;
}

// ---------- Decibels ----------

/** dB = 10·log10(P2/P1). */
export const dbFromPowerRatio = (ratio: number): number => (ratio > 0 ? 10 * Math.log10(ratio) : Number.NaN);
/** dB = 20·log10(V2/V1). Valid as a power ratio only when both voltages are across equal impedances. */
export const dbFromVoltageRatio = (ratio: number): number => (ratio > 0 ? 20 * Math.log10(ratio) : Number.NaN);
/** P2/P1 = 10^(dB/10). */
export const powerRatioFromDb = (db: number): number => 10 ** (db / 10);
/** V2/V1 = 10^(dB/20) (equal impedances). */
export const voltageRatioFromDb = (db: number): number => 10 ** (db / 20);

/** P(dBm) = 10·log10(P / 1 mW). */
export const wattsToDbm = (w: number): number => (w > 0 ? 10 * Math.log10(w / 1e-3) : Number.NaN);
/** P(W) = 1 mW · 10^(dBm/10). */
export const dbmToWatts = (dbm: number): number => 1e-3 * 10 ** (dbm / 10);
/** P(dBW) = 10·log10(P / 1 W) = dBm − 30. */
export const wattsToDbw = (w: number): number => (w > 0 ? 10 * Math.log10(w) : Number.NaN);

// ---------- Path loss ----------

/** The constant term of FSPL in dB for d in m and f in Hz: 20·log10(4π/c) ≈ −147.55 dB. */
export const FSPL_CONSTANT_DB = LOG10_4PI_OVER_C_DB;

/**
 * Free-space path loss between isotropic antennas: FSPL(dB) = 20·log10(d) + 20·log10(f) + 20·log10(4π/c),
 * i.e. (4πd/λ)². Far field only (d ≫ λ), line of sight, no obstacles, ground reflections or atmospheric loss.
 */
export function fspl(d: number, f: number): number {
  if (!(d > 0) || !(f > 0)) return Number.NaN;
  return 20 * Math.log10(d) + 20 * Math.log10(f) + LOG10_4PI_OVER_C_DB;
}

/** Friis transmission equation in dB: Pr(dBm) = Pt(dBm) + Gt(dBi) + Gr(dBi) − FSPL(dB). Matched, co-polarised antennas. */
export function friisReceivedDbm(ptDbm: number, gtDbi: number, grDbi: number, d: number, f: number): number {
  return ptDbm + gtDbi + grDbi - fspl(d, f);
}

// ---------- Capacity ----------

/** SNR (linear power ratio) from dB. */
export const snrFromDb = (db: number): number => 10 ** (db / 10);

/** Shannon–Hartley capacity C = B·log2(1 + SNR) (bit/s), SNR as a linear power ratio, additive white Gaussian noise. */
export function shannonCapacity(bandwidth: number, snrLinear: number): number {
  if (!(bandwidth > 0) || !(snrLinear >= 0)) return Number.NaN;
  return bandwidth * Math.log2(1 + snrLinear);
}

// ---------- Sampling ----------

/**
 * The Nyquist rate 2·f_max: the bound a sampling frequency must exceed. For a real band-limited signal, fs must be
 * strictly greater than 2·f_max (at exactly 2·f_max a sine at f_max can be sampled at its zero crossings and vanish).
 */
export const nyquistRate = (fMax: number): number => (fMax >= 0 ? 2 * fMax : Number.NaN);

/** The frequency a real tone at f appears at after sampling at fs: |f − fs·round(f/fs)|, folded into 0 … fs/2. */
export function aliasFrequency(f: number, fs: number): number {
  if (!(fs > 0) || !(f >= 0)) return Number.NaN;
  return Math.abs(f - fs * Math.round(f / fs));
}
