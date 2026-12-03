// FFT and spectrum analysis. Pure TypeScript, SI units (Hz, V).
//
// Scaling of the single-sided amplitude spectrum (what the spectrum views plot):
// - N real samples x[n] at fs, optionally windowed by w[n] and zero-padded to Nfft (a power of two ≥ N).
// - Bin k sits at k·fs/Nfft Hz, k = 0 … Nfft/2.
// - |X[k]| is normalised by the number of REAL samples N and by the window's coherent gain CG = Σw/N:
//     A[0]      = |X[0]| / (N·CG)            → the (window-weighted) mean, i.e. the DC value
//     A[k]      = 2·|X[k]| / (N·CG), 0<k<Nfft/2 → a sinusoid of peak amplitude A reads A in its bin
//     A[Nfft/2] = |X[Nfft/2]| / (N·CG)
//   so the values are in volts PEAK. A tone exactly on a bin ("coherent": f·N/fs an integer, no zero-padding) reads
//   exactly A with any window; between bins it reads lower (scalloping) and spreads into neighbours (leakage).
// - Zero-padding does not add resolution (that is fs/N, set by the record length); it only interpolates the spectrum
//   on a finer grid of fs/Nfft.
// - dB: 20·log10(A / 1 V) is dBV re 1 V PEAK ("dBVpk"). For dB re 1 V RMS subtract 3.01 dB from every bin except DC
//   (dbv(..., "rms") does it).

export type WindowKind = "rectangular" | "hann" | "hamming" | "blackman" | "blackman-harris";

export const WINDOWS: ReadonlyArray<{ id: WindowKind; label: string }> = [
  { id: "rectangular", label: "Rectangular" },
  { id: "hann", label: "Hann" },
  { id: "hamming", label: "Hamming" },
  { id: "blackman", label: "Blackman" },
  { id: "blackman-harris", label: "Blackman-Harris" },
];

export const isPowerOfTwo = (n: number): boolean => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

/** The smallest power of two ≥ n (n ≥ 1). */
export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * In-place iterative radix-2 decimation-in-time FFT: X[k] = Σ x[n]·e^(−j2πkn/N).
 * re and im have the same power-of-two length. Pass inverse = true for the unscaled inverse (divide by N yourself).
 */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (im.length !== n) throw new Error("fft: re and im lengths differ");
  if (!isPowerOfTwo(n)) throw new Error(`fft: length ${n} is not a power of two`);
  // bit reversal
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        // advance twiddle (recurrence; error stays ~1e-13 for the sizes used here)
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/**
 * Window coefficients of length n.
 * symmetric = false (default): the DFT-even ("periodic") form for spectrum analysis.
 * symmetric = true: the symmetric form for FIR design (w[n] = w[N−1−n]).
 */
export function windowCoefficients(kind: WindowKind, n: number, symmetric = false): Float64Array {
  const w = new Float64Array(n);
  const d = symmetric ? n - 1 : n;
  for (let i = 0; i < n; i++) {
    const x = d > 0 ? (2 * Math.PI * i) / d : 0;
    switch (kind) {
      case "rectangular":
        w[i] = 1;
        break;
      case "hann":
        w[i] = 0.5 - 0.5 * Math.cos(x);
        break;
      case "hamming":
        w[i] = 0.54 - 0.46 * Math.cos(x);
        break;
      case "blackman":
        w[i] = 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x);
        break;
      case "blackman-harris":
        w[i] = 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x);
        break;
    }
  }
  if (n === 1) w[0] = 1;
  return w;
}

/** Coherent gain Σw/N: 1 rectangular, 0.5 Hann, 0.54 Hamming, 0.42 Blackman, 0.35875 Blackman-Harris (periodic). */
export function coherentGain(w: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i];
  return w.length > 0 ? s / w.length : NaN;
}

export type Spectrum = {
  /** Bin centre frequencies, Hz (k·fs/Nfft). */
  readonly freqs: Float64Array;
  /** Single-sided amplitude, volts peak. */
  readonly mag: Float64Array;
  /** Bin spacing fs/Nfft, Hz. */
  readonly binHz: number;
  /** Resolution of the record, fs/N, Hz. */
  readonly resolutionHz: number;
  readonly n: number;
  readonly nfft: number;
  readonly fs: number;
  readonly window: WindowKind;
  readonly coherentGain: number;
};

/**
 * Single-sided amplitude spectrum of a real record (volts peak per bin; see the scaling notes at the top).
 * nfft defaults to the next power of two ≥ N (zero-padding when N is not one).
 */
export function amplitudeSpectrum(x: ArrayLike<number>, fs: number, opts: { window?: WindowKind; nfft?: number } = {}): Spectrum {
  const n = x.length;
  const kind = opts.window ?? "rectangular";
  const nfft = Math.max(nextPow2(n), opts.nfft !== undefined ? nextPow2(opts.nfft) : 1);
  const w = windowCoefficients(kind, n);
  const cg = coherentGain(w);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let i = 0; i < n; i++) re[i] = x[i] * w[i];
  fft(re, im);
  const half = nfft / 2;
  const mag = new Float64Array(half + 1);
  const freqs = new Float64Array(half + 1);
  const norm = n * cg;
  for (let k = 0; k <= half; k++) {
    const a = Math.hypot(re[k], im[k]) / norm;
    mag[k] = k === 0 || k === half ? a : 2 * a;
    freqs[k] = (k * fs) / nfft;
  }
  return { freqs, mag, binHz: fs / nfft, resolutionHz: fs / n, n, nfft, fs, window: kind, coherentGain: cg };
}

/** dBV of a peak amplitude: re 1 V peak (default) or re 1 V RMS (−3.01 dB for sinusoids). Floors at `floorDb`. */
export function dbv(amplitudePeak: number, ref: "peak" | "rms" = "peak", floorDb = -200): number {
  const a = ref === "rms" ? amplitudePeak / Math.SQRT2 : amplitudePeak;
  return a > 0 ? Math.max(floorDb, 20 * Math.log10(a)) : floorDb;
}

export type Peak = {
  /** Bin index of the local maximum. */
  readonly bin: number;
  /** Interpolated frequency, Hz. */
  readonly frequency: number;
  /** Interpolated amplitude, volts peak. */
  readonly amplitude: number;
  /** Fractional bin offset from parabolic interpolation, in [−0.5, 0.5]. */
  readonly delta: number;
};

/**
 * Parabolic interpolation of a spectral peak on the dB magnitudes of bins k−1, k, k+1:
 * δ = ½(α − γ)/(α − 2β + γ), f = (k + δ)·binHz, peak dB = β − ¼(α − γ)·δ.
 */
export function interpolatePeak(s: Spectrum, k: number): Peak {
  const mag = s.mag;
  if (k <= 0 || k >= mag.length - 1) return { bin: k, frequency: s.freqs[k], amplitude: mag[k], delta: 0 };
  const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-300));
  const a = db(mag[k - 1]);
  const b = db(mag[k]);
  const c = db(mag[k + 1]);
  // Neighbours more than 120 dB down: a coherent bin (on-grid tone, rectangular window); the bin is the peak.
  if (Math.max(a, c) < b - 120) return { bin: k, frequency: s.freqs[k], amplitude: mag[k], delta: 0 };
  const den = a - 2 * b + c;
  let delta = den !== 0 ? (0.5 * (a - c)) / den : 0;
  if (!Number.isFinite(delta)) delta = 0;
  delta = Math.max(-0.5, Math.min(0.5, delta));
  const peakDb = b - 0.25 * (a - c) * delta;
  return { bin: k, frequency: (k + delta) * s.binHz, amplitude: Math.pow(10, peakDb / 20), delta };
}

/**
 * Local maxima of the spectrum above `minAmplitude` (V peak), strongest first, at least `minSeparation` bins apart,
 * DC excluded unless includeDc. Each is refined by parabolic interpolation.
 */
export function findPeaks(
  s: Spectrum,
  opts: { count?: number; minAmplitude?: number; minSeparation?: number; includeDc?: boolean; relativeFloorDb?: number } = {},
): Peak[] {
  const { count = 6, minSeparation = 3, includeDc = false, relativeFloorDb = -60 } = opts;
  const mag = s.mag;
  let max = 0;
  for (let k = includeDc ? 0 : 1; k < mag.length; k++) if (mag[k] > max) max = mag[k];
  const floor = Math.max(opts.minAmplitude ?? 0, max * Math.pow(10, relativeFloorDb / 20));
  const cands: number[] = [];
  for (let k = includeDc ? 0 : 1; k < mag.length; k++) {
    const v = mag[k];
    if (v <= floor) continue;
    const l = k > 0 ? mag[k - 1] : -Infinity;
    const r = k < mag.length - 1 ? mag[k + 1] : -Infinity;
    if (v >= l && v > r) cands.push(k);
  }
  cands.sort((a, b) => mag[b] - mag[a]);
  const chosen: number[] = [];
  for (const k of cands) {
    if (chosen.every((c) => Math.abs(c - k) >= minSeparation)) chosen.push(k);
    if (chosen.length >= count) break;
  }
  return chosen.map((k) => (k === 0 ? { bin: 0, frequency: 0, amplitude: mag[0], delta: 0 } : interpolatePeak(s, k)));
}

/** The bin nearest a frequency. */
export const binOf = (s: Spectrum, f: number): number => Math.max(0, Math.min(s.mag.length - 1, Math.round(f / s.binHz)));

/** The largest amplitude within ±halfWidth bins of a frequency (a marker reading). */
export function amplitudeNear(s: Spectrum, f: number, halfWidth = 1): number {
  const k = binOf(s, f);
  let best = 0;
  for (let i = Math.max(0, k - halfWidth); i <= Math.min(s.mag.length - 1, k + halfWidth); i++) best = Math.max(best, s.mag[i]);
  return best;
}

/**
 * Occupied bandwidth: the narrowest band around the power centroid holding `fraction` (e.g. 0.98) of the total
 * power (DC excluded), from the single-sided spectrum. Returns [fLow, fHigh] in Hz.
 */
export function occupiedBandwidth(s: Spectrum, fraction = 0.98): { low: number; high: number; width: number } {
  const p = new Float64Array(s.mag.length);
  let total = 0;
  for (let k = 1; k < s.mag.length; k++) {
    p[k] = s.mag[k] * s.mag[k];
    total += p[k];
  }
  if (total <= 0) return { low: NaN, high: NaN, width: NaN };
  // Trim (1 − fraction)/2 of the power from each side.
  const tail = ((1 - fraction) / 2) * total;
  let acc = 0;
  let lo = 1;
  for (; lo < p.length; lo++) {
    if (acc + p[lo] > tail) break;
    acc += p[lo];
  }
  acc = 0;
  let hi = p.length - 1;
  for (; hi > lo; hi--) {
    if (acc + p[hi] > tail) break;
    acc += p[hi];
  }
  const low = s.freqs[lo];
  const high = s.freqs[hi];
  return { low, high, width: high - low };
}
