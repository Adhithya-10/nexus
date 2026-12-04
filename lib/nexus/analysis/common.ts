// Shared pieces of the multi-run analyses: run control (cancellation, time budget, progress), per-run records and
// their status, descriptive statistics and CSV formatting.

import type { CircuitDoc } from "../circuit/model.ts";
import { evaluateAll, metricLabel, metricUnit, type AnalysisSetup, type EvalOptions, type Metric, type MetricValue } from "./metrics.ts";
import { paramId, readParam, withParams, type ParamRef } from "./params.ts";
import type { BodeData } from "../sim/ac.ts";

/** Cancellation, time budget and progress for a multi-run job. Checked between runs, never in the middle of one. */
export type RunControl = {
  /** Cancellation: set aborted to stop before the next run. */
  readonly signal?: { readonly aborted: boolean };
  /** True once the job's time budget is used up: the job stops and its result is marked budgetReached (partial). */
  readonly timeUp?: () => boolean;
  /** Runs done so far out of the total planned. */
  readonly onProgress?: (done: number, total: number) => void;
};

/**
 * ok              every metric was computed.
 * metric-failed   the circuit solved, but at least one metric does not exist for it (no crossing in the sweep, …).
 * solver-failed   a solver returned an error (no ground, no convergence, …): no values from that analysis.
 * invalid         a parameter value was outside its allowed range; nothing was solved.
 */
export type RunStatus = "ok" | "metric-failed" | "solver-failed" | "invalid";

export type RunRecord = {
  readonly index: number;
  /** Parameter values of this run, in the job's parameter order. */
  readonly params: ReadonlyArray<number>;
  /** One value per metric, in the job's metric order. */
  readonly outputs: ReadonlyArray<MetricValue>;
  readonly status: RunStatus;
  /** The first failure's reason, for a run that is not ok. */
  readonly message?: string;
  /** For sweeps with overlays: the Bode curve of this run. */
  readonly bode?: BodeData | null;
};

export type ColumnInfo = { readonly id: string; readonly label: string; readonly unit: string };

export const metricColumns = (metrics: ReadonlyArray<Metric>): ColumnInfo[] => metrics.map((m, i) => ({ id: `m${i}`, label: metricLabel(m), unit: metricUnit(m) }));

export function paramColumns(doc: CircuitDoc, params: ReadonlyArray<ParamRef>, setup: AnalysisSetup): ColumnInfo[] {
  return params.map((p) => {
    const r = readParam(doc, p, setup);
    return { id: paramId(p), label: r.ok ? r.label : paramId(p), unit: r.ok ? r.unit : "" };
  });
}

export function statusOf(outputs: ReadonlyArray<MetricValue>): { status: RunStatus; message?: string } {
  const solver = outputs.find((o) => !o.ok && o.failure === "solver");
  if (solver && !solver.ok) return { status: "solver-failed", message: solver.reason };
  const other = outputs.find((o) => !o.ok);
  if (other && !other.ok) return { status: "metric-failed", message: other.reason };
  return { status: "ok" };
}

/** Applies the values and evaluates the metrics: one run. Returns the record and the solver calls it made. */
export function runOnce(
  doc: CircuitDoc,
  setup: AnalysisSetup,
  params: ReadonlyArray<ParamRef>,
  values: ReadonlyArray<number>,
  metrics: ReadonlyArray<Metric>,
  index: number,
  opts: EvalOptions = {},
): { record: RunRecord; solverCalls: number; tranPoints: number } {
  const applied = withParams(
    doc,
    params.map((p, i) => [p, values[i]] as const),
    setup,
  );
  if (!applied.ok) {
    const outputs: MetricValue[] = metrics.map(() => ({ ok: false, reason: applied.message, failure: "config" }));
    return { record: { index, params: [...values], outputs, status: "invalid", message: applied.message, ...(opts.bode ? { bode: null } : {}) }, solverCalls: 0, tranPoints: 0 };
  }
  const ev = evaluateAll(applied.doc, metrics, applied.setup, opts);
  const st = statusOf(ev.values);
  return {
    record: { index, params: [...values], outputs: ev.values, status: st.status, ...(st.message ? { message: st.message } : {}), ...(opts.bode ? { bode: ev.bode ?? null } : {}) },
    solverCalls: ev.solverCalls,
    tranPoints: ev.tranPoints,
  };
}

export type RunCounts = { readonly ok: number; readonly metricFailed: number; readonly solverFailed: number; readonly invalid: number };

export function countRuns(runs: ReadonlyArray<RunRecord>): RunCounts {
  const c = { ok: 0, metricFailed: 0, solverFailed: 0, invalid: 0 };
  for (const r of runs) {
    if (r.status === "ok") c.ok++;
    else if (r.status === "metric-failed") c.metricFailed++;
    else if (r.status === "solver-failed") c.solverFailed++;
    else c.invalid++;
  }
  return c;
}

// ---------- Statistics ----------

/** Percentiles are reported only from this many successful values up. */
export const PERCENTILE_MIN_N = 20;

export type Histogram = { readonly edges: ReadonlyArray<number>; readonly counts: ReadonlyArray<number> };

export type Stats = {
  /** Successful values used. */
  readonly n: number;
  /** Runs where this metric has no value. */
  readonly failed: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly mean: number | null;
  /** Sample standard deviation (n − 1 denominator); null below 2 values. */
  readonly std: number | null;
  /** p5, p25, p50, p75, p95 by linear interpolation between order statistics (Hyndman–Fan type 7), from PERCENTILE_MIN_N values up. */
  readonly percentiles: { readonly p5: number; readonly p25: number; readonly p50: number; readonly p75: number; readonly p95: number } | null;
  readonly percentilesReason?: string;
  readonly histogram: Histogram | null;
};

export function quantile(sorted: ReadonlyArray<number>, q: number): number {
  const h = (sorted.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

/** Equal-width bins over [min, max] (the last bin is closed). bins defaults to ⌈√n⌉ clamped to 5…50. */
export function histogram(values: ReadonlyArray<number>, bins?: number): Histogram | null {
  if (!values.length) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) return { edges: [min, max], counts: [values.length] };
  const k = Math.max(1, Math.floor(bins ?? Math.min(50, Math.max(5, Math.ceil(Math.sqrt(values.length))))));
  const w = (max - min) / k;
  const edges = Array.from({ length: k + 1 }, (_, i) => (i === k ? max : min + i * w));
  const counts = new Array<number>(k).fill(0);
  for (const v of values) counts[Math.min(k - 1, Math.floor((v - min) / w))]++;
  return { edges, counts };
}

export function computeStats(values: ReadonlyArray<number>, failed = 0, bins?: number): Stats {
  const n = values.length;
  if (!n) return { n: 0, failed, min: null, max: null, mean: null, std: null, percentiles: null, percentilesReason: "No successful values.", histogram: null };
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  const mean = sum / n;
  let ss = 0;
  for (const v of values) ss += (v - mean) * (v - mean);
  const std = n >= 2 ? Math.sqrt(ss / (n - 1)) : null;
  let percentiles: Stats["percentiles"] = null;
  let percentilesReason: string | undefined;
  if (n >= PERCENTILE_MIN_N) {
    const s = [...values].sort((a, b) => a - b);
    percentiles = { p5: quantile(s, 0.05), p25: quantile(s, 0.25), p50: quantile(s, 0.5), p75: quantile(s, 0.75), p95: quantile(s, 0.95) };
  } else percentilesReason = `Percentiles need at least ${PERCENTILE_MIN_N} successful values (have ${n}).`;
  return { n, failed, min, max, mean, std, percentiles, ...(percentilesReason ? { percentilesReason } : {}), histogram: histogram(values, bins) };
}

/** Stats of metric `k` over the runs that produced it. */
export function metricStats(runs: ReadonlyArray<RunRecord>, k: number, bins?: number): Stats {
  const vals: number[] = [];
  let failed = 0;
  for (const r of runs) {
    const o = r.outputs[k];
    if (o && o.ok) vals.push(o.value);
    else failed++;
  }
  return computeStats(vals, failed, bins);
}

// ---------- CSV (RFC 4180) ----------

export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const csvRow = (cells: ReadonlyArray<string | number | null | undefined>) => cells.map(csvCell).join(",");

const head = (c: ColumnInfo) => (c.unit ? `${c.label} (${c.unit})` : c.label);

/** A table of runs: [lead columns…], one column per parameter, one per metric, then status and message. Lines end in CRLF. */
export function runsCsv(
  params: ReadonlyArray<ColumnInfo>,
  metrics: ReadonlyArray<ColumnInfo>,
  runs: ReadonlyArray<RunRecord>,
  lead: { readonly headers: ReadonlyArray<string>; readonly cells: (r: RunRecord) => ReadonlyArray<string | number> } = { headers: ["run"], cells: (r) => [r.index] },
): string {
  const lines = [csvRow([...lead.headers, ...params.map(head), ...metrics.map(head), "status", "message"])];
  for (const r of runs) lines.push(csvRow([...lead.cells(r), ...r.params, ...r.outputs.map((o) => (o.ok ? o.value : null)), r.status, r.message ?? ""]));
  return lines.join("\r\n") + "\r\n";
}

/** The parts of a job input every job validates the same way. */
export function checkMetrics(metrics: ReadonlyArray<Metric> | undefined): string[] {
  if (!Array.isArray(metrics) || metrics.length === 0) return ["Choose at least one output metric."];
  return [];
}
