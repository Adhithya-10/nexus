// Discrete-time signal processing for the DSP laboratory: sampling, reconstruction, aliasing, quantization, moving
// average and windowed-sinc FIR filters, superposition and deterministic noise. Pure TypeScript, SI units (s, Hz, V).
// Educational models: ideal samplers and quantizers, no jitter, no analog front end.

import { windowCoefficients, type WindowKind } from "./fft.ts";

const TWO_PI = 2 * Math.PI;

// ---------- Sampling ----------

/** Sample instants t[n] = t0 + n/fs. */
export function sampleInstants(fs: number, n: number, t0 = 0): Float64Array {
  const t = new Float64Array(n);
  for (let i = 0; i < n; i++) t[i] = t0 + i / fs;
  return t;
}

/** Samples a continuous-time function: x[n] = f(t0 + n/fs). */
export function sampleFunction(fn: (t: number) => number, fs: number, n: number, t0 = 0, out?: Float64Array): Float64Array {
  const x = out ?? new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = fn(t0 + i / fs);
  return x;
}

/** Normalised sinc, sin(πx)/(πx). */
export function sinc(x: number): number {
  if (Math.abs(x) < 1e-12) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

/**
 * Whittaker–Shannon (ideal, sinc) reconstruction at time t from a FINITE record x[n] taken at t0 + n/fs:
 * x̂(t) = Σ x[n]·sinc(fs·(t − t0) − n).
 * The ideal formula sums over infinitely many samples; truncating to the record makes the result exact only well
 * inside the record. Near its ends the missing terms cause ripple, so use a record that extends a few dozen samples
 * beyond the interval you display.
 */
export function sincReconstruct(x: ArrayLike<number>, fs: number, t0: number, t: number): number {
  const u = fs * (t - t0);
  let s = 0;
  // sin(π(u − n)) = sin(πu)·cos(πn) = ±sin(πu): factor it out.
  const su = Math.sin(Math.PI * u);
  const nearest = Math.round(u);
  if (Math.abs(u - nearest) < 1e-9 && nearest >= 0 && nearest < x.length) return x[nearest];
  for (let n = 0; n < x.length; n++) {
    const d = u - n;
    s += x[n] * ((n & 1 ? -su : su) / (Math.PI * d));
  }
  return s;
}

/** Zero-order hold reconstruction: the most recent sample at or before t (NaN before the record). */
export function zeroOrderHold(x: ArrayLike<number>, fs: number, t0: number, t: number): number {
  const i = Math.floor(fs * (t - t0) + 1e-9);
  if (i < 0) return NaN;
  return x[Math.min(i, x.length - 1)];
}

/**
 * Apparent (alias) frequency of a real sinusoid of frequency f sampled at fs: |f − fs·round(f/fs)|, in [0, fs/2].
 */
export function aliasFrequency(f: number, fs: number): number {
  return Math.abs(f - fs * Math.round(f / fs));
}

export type NyquistCheck = {
  /** fs/2, Hz. */
  readonly nyquist: number;
  /** True when f < fs/2 strictly (f = fs/2 is ambiguous: its amplitude depends on the sampling phase). */
  readonly ok: boolean;
  /** Frequency the samples represent, Hz. */
  readonly apparent: number;
  /** Minimum sample rate for f: 2f (strictly more is needed). */
  readonly minimumFs: number;
};

export function nyquistCheck(f: number, fs: number): NyquistCheck {
  return { nyquist: fs / 2, ok: f < fs / 2, apparent: aliasFrequency(f, fs), minimumFs: 2 * f };
}

// ---------- Quantization ----------

export type QuantizerMode = "mid-rise" | "mid-tread";

export type Quantizer = {
  readonly bits: number;
  /** Full scale: the input range is [−fullScale, +fullScale] volts. */
  readonly fullScale: number;
  readonly mode: QuantizerMode;
};

/** Step size Δ = 2·FS / 2^N. */
export const quantStep = (q: Quantizer): number => (2 * q.fullScale) / Math.pow(2, q.bits);

/**
 * Uniform quantizer with 2^N levels over [−FS, +FS].
 * mid-rise:  levels at (k + ½)·Δ, k = −2^(N−1) … 2^(N−1)−1 (no zero level; a decision threshold at 0).
 * mid-tread: levels at k·Δ, k = −2^(N−1) … 2^(N−1)−1 (zero is a level; one fewer positive level).
 * Inputs beyond the range clip to the outermost level.
 */
export function quantizeValue(v: number, q: Quantizer): number {
  const d = quantStep(q);
  const half = Math.pow(2, q.bits - 1);
  if (q.mode === "mid-rise") {
    const k = Math.min(half - 1, Math.max(-half, Math.floor(v / d)));
    return (k + 0.5) * d;
  }
  const k = Math.min(half - 1, Math.max(-half, Math.round(v / d)));
  return k * d;
}

export function quantize(x: ArrayLike<number>, q: Quantizer, out?: Float64Array): Float64Array {
  const y = out ?? new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = quantizeValue(x[i], q);
  return y;
}

/** Theoretical SQNR of a full-scale sine through an ideal N-bit quantizer: 6.02·N + 1.76 dB. */
export const theoreticalSqnr = (bits: number): number => 6.02 * bits + 1.76;

/** Measured SQNR from samples: 10·log10(Σx² / Σ(x − q)²), dB. */
export function measuredSqnr(x: ArrayLike<number>, q: ArrayLike<number>): number {
  let ps = 0;
  let pe = 0;
  for (let i = 0; i < x.length; i++) {
    ps += x[i] * x[i];
    const e = x[i] - q[i];
    pe += e * e;
  }
  return pe > 0 ? 10 * Math.log10(ps / pe) : Infinity;
}

// ---------- Filters ----------

/**
 * Causal moving average of length M: y[n] = (1/M)·Σ_{k=0}^{M−1} x[n−k], with x[n] = 0 before the record (so the first
 * M−1 outputs are a start-up transient). Delay (M−1)/2 samples. Running sum, O(N).
 */
export function movingAverage(x: ArrayLike<number>, M: number, out?: Float64Array): Float64Array {
  const m = Math.max(1, Math.floor(M));
  const y = out ?? new Float64Array(x.length);
  let acc = 0;
  for (let n = 0; n < x.length; n++) {
    acc += x[n];
    if (n >= m) acc -= x[n - m];
    y[n] = acc / m;
  }
  return y;
}

/** |H(f)| of an M-point moving average: |sin(πfM/fs) / (M·sin(πf/fs))|, 1 at DC, nulls at k·fs/M. */
export function movingAverageResponse(f: number, M: number, fs: number): number {
  const s = Math.sin((Math.PI * f) / fs);
  if (Math.abs(s) < 1e-12) return 1;
  return Math.abs(Math.sin((Math.PI * f * M) / fs) / (M * s));
}

/** Moving-average taps h[k] = 1/M (for use with firFilter / frequencyResponse). */
export function movingAverageTaps(M: number): Float64Array {
  const m = Math.max(1, Math.floor(M));
  return new Float64Array(m).fill(1 / m);
}

/**
 * Windowed-sinc low-pass FIR. M taps (odd keeps a whole-sample delay), cutoff fc (Hz) at fs:
 * h[n] = 2(fc/fs)·sinc(2(fc/fs)(n − (M−1)/2))·w[n], then scaled so Σh = 1 (DC gain exactly 1).
 * Linear phase: a constant delay of (M−1)/2 samples. The symmetric window sets the stopband depth
 * (rectangular ≈ −21 dB, Hann ≈ −44 dB, Hamming ≈ −53 dB, Blackman ≈ −74 dB) and the transition width.
 */
export function firLowPass(M: number, fc: number, fs: number, window: WindowKind = "hamming"): Float64Array {
  const m = Math.max(1, Math.floor(M));
  const w = windowCoefficients(window, m, true);
  const h = new Float64Array(m);
  const fn = fc / fs;
  const mid = (m - 1) / 2;
  let sum = 0;
  for (let n = 0; n < m; n++) {
    h[n] = 2 * fn * sinc(2 * fn * (n - mid)) * w[n];
    sum += h[n];
  }
  if (sum !== 0) for (let n = 0; n < m; n++) h[n] /= sum;
  return h;
}

/** Causal FIR filtering (direct-form convolution, zero initial state): y[n] = Σ h[k]·x[n−k]. */
export function firFilter(x: ArrayLike<number>, h: ArrayLike<number>, out?: Float64Array): Float64Array {
  const y = out ?? new Float64Array(x.length);
  for (let n = 0; n < x.length; n++) {
    let acc = 0;
    const kmax = Math.min(h.length - 1, n);
    for (let k = 0; k <= kmax; k++) acc += h[k] * x[n - k];
    y[n] = acc;
  }
  return y;
}

/** Frequency response of taps h at f (Hz): H(f) = Σ h[n]·e^(−j2πfn/fs). Magnitude, phase (rad) and dB. */
export function frequencyResponse(h: ArrayLike<number>, fs: number, f: number): { mag: number; phase: number; db: number } {
  let re = 0;
  let im = 0;
  const w = (TWO_PI * f) / fs;
  for (let n = 0; n < h.length; n++) {
    re += h[n] * Math.cos(w * n);
    im -= h[n] * Math.sin(w * n);
  }
  const mag = Math.hypot(re, im);
  return { mag, phase: Math.atan2(im, re), db: 20 * Math.log10(Math.max(mag, 1e-15)) };
}

/** |H| in dB over a frequency grid. */
export function magnitudeResponseDb(h: ArrayLike<number>, fs: number, freqs: ArrayLike<number>): Float64Array {
  const out = new Float64Array(freqs.length);
  for (let i = 0; i < freqs.length; i++) out[i] = frequencyResponse(h, fs, freqs[i]).db;
  return out;
}

/** Group delay of a linear-phase FIR with M taps: (M−1)/2 samples. */
export const linearPhaseDelay = (M: number): number => (Math.max(1, Math.floor(M)) - 1) / 2;

// ---------- Superposition ----------

export type Sinusoid = { readonly frequency: number; readonly amplitude: number; readonly phaseDeg: number };

/** One sinusoid A·sin(2πft + φ) sampled at fs. */
export function sinusoid(c: Sinusoid, fs: number, n: number, t0 = 0, out?: Float64Array): Float64Array {
  const x = out ?? new Float64Array(n);
  const ph = (c.phaseDeg * Math.PI) / 180;
  for (let i = 0; i < n; i++) x[i] = c.amplitude * Math.sin(TWO_PI * c.frequency * (t0 + i / fs) + ph);
  return x;
}

/** Sum of sinusoids, sample by sample (superposition of linear components). */
export function superpose(components: ReadonlyArray<Sinusoid>, fs: number, n: number, t0 = 0): Float64Array {
  const x = new Float64Array(n);
  for (const c of components) {
    const ph = (c.phaseDeg * Math.PI) / 180;
    for (let i = 0; i < n; i++) x[i] += c.amplitude * Math.sin(TWO_PI * c.frequency * (t0 + i / fs) + ph);
  }
  return x;
}

/** Element-wise sum of equal-length records. */
export function addSignals(...xs: ReadonlyArray<ArrayLike<number>>): Float64Array {
  const n = xs.reduce((m, x) => Math.min(m, x.length), Infinity);
  const y = new Float64Array(Number.isFinite(n) ? n : 0);
  for (const x of xs) for (let i = 0; i < y.length; i++) y[i] += x[i];
  return y;
}

// ---------- Deterministic noise ----------

/** Mulberry32: a small seeded PRNG, uniform in [0, 1). Same seed, same sequence, on every machine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gaussian white noise of standard deviation sigma (V), seeded (Box–Muller). */
export function gaussianNoise(n: number, sigma: number, seed = 1): Float64Array {
  const rnd = mulberry32(seed);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i += 2) {
    const u1 = Math.max(rnd(), 1e-12);
    const u2 = rnd();
    const r = Math.sqrt(-2 * Math.log(u1)) * sigma;
    x[i] = r * Math.cos(TWO_PI * u2);
    if (i + 1 < n) x[i + 1] = r * Math.sin(TWO_PI * u2);
  }
  return x;
}
