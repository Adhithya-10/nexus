// IEC 60063 preferred number series (E6, E12, E24, E96) for resistors and capacitors.
//
// The decade values below are the published IEC 60063 tables (note the historical E24 deviations from a pure
// geometric series: 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 8.2). The tolerance listed with each series is the one the series
// is conventionally sold with; it is a default, not a property of a particular part.
//
// Everything is in SI units: a value of 4700 means 4.7 kΩ (or 4.7 nF when the caller works in farads ×1e-12…).

export type ESeries = "E6" | "E12" | "E24" | "E96";

export const E_SERIES: Readonly<Record<ESeries, { readonly decade: ReadonlyArray<number>; readonly tolerance: number }>> = {
  E6: { decade: [1.0, 1.5, 2.2, 3.3, 4.7, 6.8], tolerance: 0.2 },
  E12: { decade: [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2], tolerance: 0.1 },
  E24: {
    decade: [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1],
    tolerance: 0.05,
  },
  E96: {
    decade: [
      1.0, 1.02, 1.05, 1.07, 1.1, 1.13, 1.15, 1.18, 1.21, 1.24, 1.27, 1.3, 1.33, 1.37, 1.4, 1.43, 1.47, 1.5, 1.54, 1.58, 1.62, 1.65, 1.69, 1.74,
      1.78, 1.82, 1.87, 1.91, 1.96, 2.0, 2.05, 2.1, 2.15, 2.21, 2.26, 2.32, 2.37, 2.43, 2.49, 2.55, 2.61, 2.67, 2.74, 2.8, 2.87, 2.94, 3.01, 3.09,
      3.16, 3.24, 3.32, 3.4, 3.48, 3.57, 3.65, 3.74, 3.83, 3.92, 4.02, 4.12, 4.22, 4.32, 4.42, 4.53, 4.64, 4.75, 4.87, 4.99, 5.11, 5.23, 5.36, 5.49,
      5.62, 5.76, 5.9, 6.04, 6.19, 6.34, 6.49, 6.65, 6.81, 6.98, 7.15, 7.32, 7.5, 7.68, 7.87, 8.06, 8.25, 8.45, 8.66, 8.87, 9.09, 9.31, 9.53, 9.76,
    ],
    tolerance: 0.01,
  },
};

export const E_SERIES_NAMES: ReadonlyArray<ESeries> = ["E6", "E12", "E24", "E96"];

/** Rounds away binary noise from decade × 10^k (e.g. 4.7 × 1000 = 4700.000000000001). */
const clean = (v: number) => Number(v.toPrecision(12));

/** Every value of a series between min and max inclusive (both > 0). Sorted ascending. */
export function seriesValues(series: ESeries, min: number, max: number): number[] {
  if (!(min > 0) || !(max >= min) || !Number.isFinite(max)) return [];
  const out: number[] = [];
  const d = E_SERIES[series].decade;
  for (let k = Math.floor(Math.log10(min)) - 1; k <= Math.ceil(Math.log10(max)); k++) {
    for (const m of d) {
      const v = clean(m * 10 ** k);
      if (v >= min * (1 - 1e-12) && v <= max * (1 + 1e-12)) out.push(v);
    }
  }
  return out.sort((a, b) => a - b);
}

/**
 * The series value closest to `value` on a logarithmic scale ("nearest"), or the smallest value ≥ it ("up"), or the
 * largest ≤ it ("down"). null for a non-positive or non-finite value.
 */
export function nearestStandard(value: number, series: ESeries, mode: "nearest" | "up" | "down" = "nearest"): number | null {
  if (!(value > 0) || !Number.isFinite(value)) return null;
  const k = Math.floor(Math.log10(value));
  const cands = seriesValues(series, 10 ** (k - 1), 10 ** (k + 2));
  if (mode === "up") return cands.find((v) => v >= value * (1 - 1e-12)) ?? null;
  if (mode === "down") return [...cands].reverse().find((v) => v <= value * (1 + 1e-12)) ?? null;
  let best = cands[0];
  for (const v of cands) if (Math.abs(Math.log(v / value)) < Math.abs(Math.log(best / value))) best = v;
  return best;
}

/** Is v (within 1e-9 relative) a member of the series? */
export function isStandard(v: number, series: ESeries): boolean {
  const n = nearestStandard(v, series);
  return n !== null && Math.abs(n - v) <= 1e-9 * Math.abs(v);
}
