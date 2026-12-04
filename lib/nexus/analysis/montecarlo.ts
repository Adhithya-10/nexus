// Monte Carlo analysis (M3): seeded random samples of every toleranced parameter, each a full re-solve of the circuit.
//
// Repeatability: the generator (rng.ts) is seeded by the user's seed and the parameters are drawn in list order, sample
// after sample, so the same seed, circuit, settings and tolerance list give identical samples and results.
// Assumptions (also returned with every result): parameters vary independently; distributions as chosen (uniform in
// the band, or a normal truncated to the band); nothing else varies.
//
// Yield against limits [lo, hi] on one or more metrics is an ESTIMATE from a finite sample:
//   pass         runs whose every limited metric was computed and lies within its limits;
//   specFail     runs whose limited metrics were all computed and at least one lies outside its limits;
//   solverFail   runs where the solver failed (or a sampled value was rejected): counted separately, never as passes;
//   metricFail   runs where the circuit solved but a limited metric does not exist (e.g. no −3 dB crossing).
//   estimate     pass / (pass + specFail), with a 95 % Wilson score interval;
//   estimateAll  pass / completed runs (every failure counted as not passing: a conservative figure).

import type { CircuitDoc } from "../circuit/model.ts";
import { checkMetrics, countRuns, csvRow, metricColumns, metricStats, paramColumns, runOnce, type ColumnInfo, type RunControl, type RunCounts, type RunRecord, type Stats } from "./common.ts";
import { validateMetric, type AnalysisSetup, type Metric } from "./metrics.ts";
import { createRng, validSeed } from "./rng.ts";
import type { Checked } from "./sweep.ts";
import { resolveTolerances, sampleParams, SAMPLED_NOTE, toleranceAssumptions, type ResolvedTolerance, type ToleranceSpec } from "./tolerance.ts";

export const MC_LIMITS = { maxSamples: 10_000, minSamples: 1 } as const;

export type YieldLimit = { readonly metric: number; readonly lo?: number; readonly hi?: number };

export type MonteCarloInput = {
  readonly doc: CircuitDoc;
  readonly setup: AnalysisSetup;
  readonly metrics: ReadonlyArray<Metric>;
  readonly tolerances: ReadonlyArray<ToleranceSpec>;
  readonly samples: number;
  readonly seed: number;
  readonly limits?: ReadonlyArray<YieldLimit>;
  readonly bins?: number;
};

export type McRun = RunRecord & {
  /** true/false against the yield limits; null when there are no limits or the limited metrics could not be judged. */
  readonly pass: boolean | null;
};

export type YieldResult = {
  readonly limits: ReadonlyArray<YieldLimit & { readonly label: string }>;
  readonly pass: number;
  readonly specFail: number;
  readonly solverFail: number;
  readonly metricFail: number;
  /** pass / (pass + specFail); null when no run could be judged. */
  readonly estimate: number | null;
  /** 95 % Wilson score interval for `estimate`. */
  readonly interval95: readonly [number, number] | null;
  /** pass / completed runs. */
  readonly estimateAll: number | null;
  readonly note: string;
};

export type MonteCarloResult = {
  readonly kind: "montecarlo";
  readonly seed: number;
  readonly samples: number;
  readonly params: ReadonlyArray<ColumnInfo>;
  readonly metrics: ReadonlyArray<ColumnInfo>;
  readonly tolerances: ReadonlyArray<ResolvedTolerance>;
  readonly runs: ReadonlyArray<McRun>;
  readonly counts: RunCounts;
  /** Per metric, observed over the successful runs. */
  readonly stats: ReadonlyArray<Stats>;
  readonly yield: YieldResult | null;
  readonly completed: number;
  readonly total: number;
  readonly cancelled: boolean;
  readonly budgetReached: boolean;
  readonly solverCalls: number;
  readonly assumptions: ReadonlyArray<string>;
  readonly note: string;
};

export function checkMonteCarlo(input: MonteCarloInput): Checked<ResolvedTolerance[]> {
  const errors: string[] = [...checkMetrics(input.metrics)];
  for (const m of input.metrics ?? []) {
    const e = validateMetric(m, input.setup);
    if (e) errors.push(e);
  }
  const n = input.samples;
  if (!Number.isInteger(n) || n < MC_LIMITS.minSamples) errors.push(`Samples must be a whole number of at least ${MC_LIMITS.minSamples} (got ${String(n)}).`);
  else if (n > MC_LIMITS.maxSamples) errors.push(`${n.toLocaleString("en")} samples is over the limit of ${MC_LIMITS.maxSamples.toLocaleString("en")}.`);
  if (!validSeed(input.seed)) errors.push(`The seed must be a whole number from 0 to 4294967295 (got ${String(input.seed)}).`);
  for (const l of input.limits ?? []) {
    if (!Number.isInteger(l.metric) || l.metric < 0 || l.metric >= (input.metrics?.length ?? 0)) errors.push(`Yield limit refers to metric ${String(l.metric)}, which is not in the list.`);
    if (l.lo === undefined && l.hi === undefined) errors.push("A yield limit needs a lower bound, an upper bound or both.");
    if ((l.lo !== undefined && !Number.isFinite(l.lo)) || (l.hi !== undefined && !Number.isFinite(l.hi))) errors.push("Yield limits must be finite numbers.");
    if (l.lo !== undefined && l.hi !== undefined && !(l.lo <= l.hi)) errors.push(`Yield limit lower bound ${l.lo} is above the upper bound ${l.hi}.`);
  }
  const t = resolveTolerances(input.doc, input.setup, input.tolerances);
  if (!t.ok) errors.push(...t.errors);
  return errors.length ? { ok: false, errors } : t;
}

/** 95 % Wilson score interval for x successes in n trials. */
export function wilson95(x: number, n: number): readonly [number, number] | null {
  if (n <= 0) return null;
  const z = 1.959963984540054;
  const p = x / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

function judge(r: RunRecord, limits: ReadonlyArray<YieldLimit>): { pass: boolean | null; kind: "pass" | "spec" | "solver" | "metric" } {
  if (r.status === "solver-failed" || r.status === "invalid") return { pass: null, kind: "solver" };
  let ok = true;
  for (const l of limits) {
    const o = r.outputs[l.metric];
    if (!o.ok) return { pass: null, kind: o.failure === "solver" ? "solver" : "metric" };
    if ((l.lo !== undefined && o.value < l.lo) || (l.hi !== undefined && o.value > l.hi)) ok = false;
  }
  return { pass: ok, kind: ok ? "pass" : "spec" };
}

/** Runs the Monte Carlo analysis. Throws (with every reason) on invalid input; check first with checkMonteCarlo. */
export function runMonteCarlo(input: MonteCarloInput, ctl: RunControl = {}): MonteCarloResult {
  const chk = checkMonteCarlo(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const tols = chk.value;
  const refs = tols.map((t) => t.param);
  const limits = input.limits ?? [];
  const rng = createRng(input.seed);
  const runs: McRun[] = [];
  let calls = 0;
  let cancelled = false;
  let budgetReached = false;
  const y = { pass: 0, spec: 0, solver: 0, metric: 0 };
  for (let i = 0; i < input.samples; i++) {
    if (ctl.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (ctl.timeUp?.()) {
      budgetReached = true;
      break;
    }
    const values = sampleParams(rng, tols);
    const r = runOnce(input.doc, input.setup, refs, values, input.metrics, i, { signal: ctl.signal });
    calls += r.solverCalls;
    if (limits.length) {
      const j = judge(r.record, limits);
      y[j.kind === "pass" ? "pass" : j.kind]++;
      runs.push({ ...r.record, pass: j.pass });
    } else runs.push({ ...r.record, pass: null });
    ctl.onProgress?.(i + 1, input.samples);
  }
  const cols = metricColumns(input.metrics);
  const judged = y.pass + y.spec;
  const yieldResult: YieldResult | null = limits.length
    ? {
        limits: limits.map((l) => ({ ...l, label: cols[l.metric].label })),
        pass: y.pass,
        specFail: y.spec,
        solverFail: y.solver,
        metricFail: y.metric,
        estimate: judged ? y.pass / judged : null,
        interval95: wilson95(y.pass, judged),
        estimateAll: runs.length ? y.pass / runs.length : null,
        note: `Yield estimate from ${runs.length} random sample${runs.length === 1 ? "" : "s"} (seed ${input.seed}): ${y.pass} within limits, ${y.spec} outside, ${y.solver} solver failure${y.solver === 1 ? "" : "s"}, ${y.metric} without a value for a limited metric. An estimate, not a guarantee.`,
      }
    : null;
  return {
    kind: "montecarlo",
    seed: input.seed,
    samples: input.samples,
    params: paramColumns(input.doc, refs, input.setup),
    metrics: cols,
    tolerances: tols,
    runs,
    counts: countRuns(runs),
    stats: input.metrics.map((_, k) => metricStats(runs, k, input.bins)),
    yield: yieldResult,
    completed: runs.length,
    total: input.samples,
    cancelled,
    budgetReached,
    solverCalls: calls,
    assumptions: toleranceAssumptions(tols),
    note: SAMPLED_NOTE,
  };
}

/** The samples as CSV: seed, sample, each parameter value, each output, pass (when limits were set), status, message. */
export function monteCarloCsv(r: MonteCarloResult): string {
  const head = (c: ColumnInfo) => (c.unit ? `${c.label} (${c.unit})` : c.label);
  const withPass = r.yield !== null;
  const lines = [csvRow(["seed", "sample", ...r.params.map(head), ...r.metrics.map(head), ...(withPass ? ["pass"] : []), "status", "message"])];
  for (const run of r.runs)
    lines.push(
      csvRow([r.seed, run.index, ...run.params, ...run.outputs.map((o) => (o.ok ? o.value : null)), ...(withPass ? [run.pass === null ? "" : run.pass ? "yes" : "no"] : []), run.status, run.message ?? ""]),
    );
  return lines.join("\r\n") + "\r\n";
}
