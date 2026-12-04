// Pure measurement helpers for circuit-simulation displays (the /simulate transient scope and Bode plot).
//
// measureTrace: amplitude statistics over a window of a uniformly sampled record, and the period of a periodic signal
// from its rising crossings of the window mean (with 2 % hysteresis so noise or ringing near the mean is not counted
// twice). A period is reported only when there are at least two whole cycles and the cycle lengths agree within 2 %;
// a monotonic or settling trace (an RC charge) reports period null rather than a guess.
// minMaxEnvelope: per-column min/max of a window, so a long record draws faithfully at screen resolution.
// decadeTicks / bodeCsv: the log-frequency grid of a Bode plot and its RFC 4180 export.

export type TraceMeasure = {
  /** Samples measured. */
  readonly n: number;
  readonly vmax: number;
  readonly vmin: number;
  /** vmax − vmin */
  readonly vpp: number;
  /** max(|vmax|, |vmin|) */
  readonly vpk: number;
  /** Arithmetic mean. */
  readonly vavg: number;
  /** Root mean square (including any DC component). */
  readonly vrms: number;
  /** Seconds, or null when the window does not hold two consistent cycles. */
  readonly period: number | null;
  readonly frequency: number | null;
  /** Whole cycles between the first and last rising crossing used. */
  readonly cycles: number;
};

/** Rising crossings of `level` (fractional sample indices), re-armed only after the signal falls below level − hyst. */
export function risingCrossings(x: ArrayLike<number>, level: number, hyst: number, from = 0, to = x.length): number[] {
  const out: number[] = [];
  let armed = false;
  for (let i = Math.max(0, from); i < Math.min(to, x.length); i++) {
    const v = x[i];
    if (!Number.isFinite(v)) {
      armed = false;
      continue;
    }
    if (v < level - hyst) armed = true;
    else if (armed && v >= level && i > from) {
      const a = x[i - 1];
      const frac = Number.isFinite(a) && v !== a ? (level - a) / (v - a) : 0;
      out.push(i - 1 + Math.min(1, Math.max(0, frac)));
      armed = false;
    }
  }
  return out;
}

/** Statistics and period over samples [from, to) of a record sampled every dt seconds. null when the window is empty. */
export function measureTrace(x: ArrayLike<number>, dt: number, from = 0, to = x.length): TraceMeasure | null {
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(x.length, Math.ceil(to));
  let n = 0;
  let max = -Infinity;
  let min = Infinity;
  let sum = 0;
  let sq = 0;
  for (let i = a; i < b; i++) {
    const v = x[i];
    if (!Number.isFinite(v)) continue;
    n++;
    if (v > max) max = v;
    if (v < min) min = v;
    sum += v;
    sq += v * v;
  }
  if (n === 0) return null;
  const vavg = sum / n;
  const vpp = max - min;
  let period: number | null = null;
  let cycles = 0;
  const scale = Math.max(Math.abs(max), Math.abs(min), 1e-12);
  if (vpp > 1e-6 * scale && dt > 0) {
    const cr = risingCrossings(x, vavg, 0.02 * vpp, a, b);
    if (cr.length >= 3) {
      const gaps = cr.slice(1).map((c, i) => c - cr[i]);
      const mean = (cr[cr.length - 1] - cr[0]) / gaps.length;
      const spread = Math.max(...gaps) - Math.min(...gaps);
      if (mean > 0 && spread <= 0.02 * mean + 1) {
        period = mean * dt;
        cycles = gaps.length;
      }
    }
  }
  return { n, vmax: max, vmin: min, vpp, vpk: Math.max(Math.abs(max), Math.abs(min)), vavg, vrms: Math.sqrt(sq / n), period, frequency: period ? 1 / period : null, cycles };
}

/** Per-bucket [min, max] of samples [from, to) split into `buckets` equal spans (NaN for empty buckets). */
export function minMaxEnvelope(x: ArrayLike<number>, from: number, to: number, buckets: number): { min: Float64Array; max: Float64Array } {
  const min = new Float64Array(buckets).fill(Number.NaN);
  const max = new Float64Array(buckets).fill(Number.NaN);
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(x.length, Math.ceil(to));
  const span = b - a;
  if (span <= 0 || buckets <= 0) return { min, max };
  for (let i = a; i < b; i++) {
    const v = x[i];
    if (!Number.isFinite(v)) continue;
    const k = Math.min(buckets - 1, Math.floor(((i - a) * buckets) / span));
    if (!(v >= min[k])) min[k] = v;
    if (!(v <= max[k])) max[k] = v;
  }
  return { min, max };
}

/** Powers of ten from the decade at or below fmin to the decade at or above fmax (fmin, fmax > 0). */
export function decadeTicks(fmin: number, fmax: number): number[] {
  if (!(fmin > 0) || !(fmax >= fmin)) return [];
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(fmin) + 1e-9); e <= Math.ceil(Math.log10(fmax) - 1e-9); e++) out.push(Math.pow(10, e));
  return out;
}

/** RFC 4180 CSV of a Bode response: frequency (Hz), |H| (dB), phase (deg); CRLF line endings. */
export function bodeCsv(f: ReadonlyArray<number>, magDb: ReadonlyArray<number>, phaseDeg: ReadonlyArray<number>, label = "H"): string {
  const num = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(12))) : "");
  const q = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [["frequency (Hz)", `|${label}| (dB)`, `phase ${label} (deg)`].map(q).join(",")];
  for (let i = 0; i < f.length; i++) lines.push([num(f[i]), num(magDb[i]), num(phaseDeg[i])].join(","));
  return lines.join("\r\n") + "\r\n";
}
