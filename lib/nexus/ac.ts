// AC and first/second-order circuit relations, SI in and out (f in Hz, ω in rad/s, angles in rad). Ideal components.

const TWO_PI = 2 * Math.PI;

/** τ = R·C (s) */
export const rcTau = (r: number, c: number): number => r * c;
/** τ = L / R (s) */
export const rlTau = (l: number, r: number): number => (r === 0 ? Number.NaN : l / r);

/** Capacitor voltage while charging from 0 towards Vs through R: v(t) = Vs·(1 − e^(−t/τ)). */
export const rcCharge = (vs: number, t: number, tau: number): number => (tau > 0 ? vs * -Math.expm1(-t / tau) : Number.NaN);
/** Capacitor voltage while discharging from V0: v(t) = V0·e^(−t/τ). */
export const rcDischarge = (v0: number, t: number, tau: number): number => (tau > 0 ? v0 * Math.exp(-t / tau) : Number.NaN);
/** Inductor current rising towards I∞ = Vs/R: i(t) = I∞·(1 − e^(−t/τ)). */
export const rlRise = (iFinal: number, t: number, tau: number): number => (tau > 0 ? iFinal * -Math.expm1(-t / tau) : Number.NaN);
/** Time to reach a fraction (0..1) of the final value in a first-order step: t = −τ·ln(1 − fraction). */
export const timeToFraction = (tau: number, fraction: number): number =>
  fraction > 0 && fraction < 1 && tau > 0 ? -tau * Math.log1p(-fraction) : Number.NaN;

/** Energy in a capacitor, ½CV² (J). */
export const capacitorEnergy = (c: number, v: number): number => 0.5 * c * v * v;
/** Energy in an inductor, ½LI² (J). */
export const inductorEnergy = (l: number, i: number): number => 0.5 * l * i * i;

/** Xc = 1 / (2πfC) (Ω). Infinite at DC. */
export const capacitiveReactance = (f: number, c: number): number => (f === 0 || c === 0 ? Number.POSITIVE_INFINITY : 1 / (TWO_PI * f * c));
/** XL = 2πfL (Ω). */
export const inductiveReactance = (f: number, l: number): number => TWO_PI * f * l;

/** f₀ = 1 / (2π√(LC)) (Hz). */
export const resonantFrequency = (l: number, c: number): number => (l > 0 && c > 0 ? 1 / (TWO_PI * Math.sqrt(l * c)) : Number.NaN);

/** Series RLC quality factor Q = (1/R)·√(L/C); bandwidth BW = f₀/Q = R/(2πL). */
export function seriesRlc(r: number, l: number, c: number) {
  const f0 = resonantFrequency(l, c);
  const q = r > 0 ? Math.sqrt(l / c) / r : Number.POSITIVE_INFINITY;
  const bw = r > 0 ? r / (TWO_PI * l) : 0;
  const zeta = r / 2 * Math.sqrt(c / l);
  return { f0, omega0: TWO_PI * f0, q, bw, zeta };
}

/** Series RLC impedance at f: Z = R + j(XL − XC). L or C of 0 omits that element (C = 0 means "no capacitor"). */
export function seriesImpedance(f: number, r: number, l: number, c: number): { re: number; im: number; mag: number; phase: number } {
  const xl = l > 0 ? inductiveReactance(f, l) : 0;
  const xc = c > 0 ? capacitiveReactance(f, c) : 0;
  const re = r;
  const im = xl - xc;
  return { re, im, mag: Math.hypot(re, im), phase: Math.atan2(im, re) };
}

/** First-order RC filter. fc = 1/(2πRC). */
export const rcCutoff = (r: number, c: number): number => (r > 0 && c > 0 ? 1 / (TWO_PI * r * c) : Number.NaN);

/** RC low-pass response at f: |H| = 1/√(1+(f/fc)²), ∠H = −atan(f/fc). */
export function lowPassResponse(f: number, fc: number): { mag: number; db: number; phase: number } {
  const x = f / fc;
  const mag = 1 / Math.sqrt(1 + x * x);
  return { mag, db: 20 * Math.log10(mag), phase: -Math.atan(x) };
}
/** RC high-pass response at f: |H| = (f/fc)/√(1+(f/fc)²), ∠H = π/2 − atan(f/fc). */
export function highPassResponse(f: number, fc: number): { mag: number; db: number; phase: number } {
  const x = f / fc;
  const mag = x / Math.sqrt(1 + x * x);
  return { mag, db: 20 * Math.log10(mag), phase: Math.PI / 2 - Math.atan(x) };
}

/** Ideal inverting amplifier: G = −Rf/Rin, Zin = Rin. */
export const invertingGain = (rf: number, rin: number): number => (rin === 0 ? Number.NaN : -rf / rin);
/** Ideal non-inverting amplifier: G = 1 + Rf/Rg. Rg = ∞ (omitted) gives a follower. */
export const nonInvertingGain = (rf: number, rg: number): number => (rg === 0 ? Number.NaN : 1 + rf / rg);
