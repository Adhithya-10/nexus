// Component tolerances and tolerance analysis (M2).
//
// A tolerance gives each varied parameter a band [nominal − w, nominal + w], w = |nominal|·tol% / 100 ("percent") or
// w = tol ("absolute"), and a distribution inside that band:
//   uniform   every value in the band equally likely;
//   normal    a normal distribution with σ = w / sigmas (default sigmas = 3: "the tolerance is 3σ"), truncated to the
//             band (rejection sampling), so no sample ever falls outside the stated tolerance.
// The band must lie inside the parameter's allowed range (a 150 % tolerance on a resistor would ask for negative
// resistance): this is checked before anything runs.
//
// Tolerance analysis = the nominal run, corner enumeration and (optionally) seeded random samples:
//   Corner enumeration runs all 2^n combinations of every parameter at its band limits (n ≤ MAX_CORNER_PARAMS). What
//   it proves: the extreme values of a metric over those corners. They are the exact extremes over the whole tolerance
//   box only when the metric is monotonic in each parameter across the box (true for an unloaded divider's output,
//   a cutoff frequency 1/(2πRC), a resistor's current from an ideal source); for a non-monotonic metric the true
//   extreme can lie inside the box and enumeration does not find it.
//   Sampled runs report observed statistics: an observed minimum or maximum is not a guaranteed worst case.

import type { CircuitDoc } from "../circuit/model.ts";
import { E_SERIES, isStandard, type ESeries } from "../eseries.ts";
import {
  checkMetrics,
  countRuns,
  metricColumns,
  metricStats,
  paramColumns,
  runOnce,
  runsCsv,
  type ColumnInfo,
  type RunControl,
  type RunCounts,
  type RunRecord,
  type Stats,
} from "./common.ts";
import { validateMetric, type AnalysisSetup, type Metric } from "./metrics.ts";
import { checkParamValue, paramId, readParam, type ParamRef } from "./params.ts";
import { createRng, TRUNC_SIGMAS_MAX, TRUNC_SIGMAS_MIN, validSeed, type Rng } from "./rng.ts";
import type { Checked } from "./sweep.ts";

export type Tolerance = { readonly kind: "percent" | "absolute"; readonly value: number };
export type Distribution = "uniform" | "normal";

export type ToleranceSpec = {
  readonly param: ParamRef;
  /** Defaults to the parameter's present value. */
  readonly nominal?: number;
  readonly tol: Tolerance;
  readonly dist: Distribution;
  /** Normal only: the band half-width in standard deviations, and the truncation bound (default 3). */
  readonly sigmas?: number;
};

export type ResolvedTolerance = {
  readonly param: ParamRef;
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly nominal: number;
  /** Band half-width w. */
  readonly halfWidth: number;
  readonly lo: number;
  readonly hi: number;
  readonly dist: Distribution;
  /** Normal: truncation bound in σ; null for uniform. */
  readonly sigmas: number | null;
  /** Normal: σ = w / sigmas; null for uniform. */
  readonly sigma: number | null;
};

export const MAX_CORNER_PARAMS = 10;
export const MAX_TOLERANCES = 50;
export const DEFAULT_SIGMAS = 3;

export const CORNER_NOTE =
  "Corner enumeration: every combination of the parameters at their tolerance limits. Its minimum and maximum are the exact extremes over the tolerance box only if each output is monotonic in each parameter across the box; for a non-monotonic output the true extreme can lie inside the box.";
export const SAMPLED_NOTE = "Sampled statistics are observed values from random samples: the observed minimum and maximum are not guaranteed worst cases.";

/** The tolerance a standard series is conventionally sold with (E6 20 %, E12 10 %, E24 5 %, E96 1 %). */
export const seriesTolerance = (series: ESeries): Tolerance => ({ kind: "percent", value: Math.round(E_SERIES[series].tolerance * 1e4) / 100 });

/**
 * A default tolerance for a resistor or capacitor value: the given series' tolerance when the value belongs to it,
 * else E96's 1 % when it is an E96 value, else null (not a standard value: the user must say).
 */
export function defaultTolerance(value: number, series: ESeries = "E24"): { readonly tol: Tolerance; readonly series: ESeries; readonly note: string } | null {
  for (const s of [series, "E96"] as const)
    if (isStandard(value, s)) return { tol: seriesTolerance(s), series: s, note: `${value} is an ${s} value; ${s} parts are conventionally ±${seriesTolerance(s).value} %. Check your actual parts.` };
  return null;
}

/** Validates the tolerance list and resolves nominal values and bands. */
export function resolveTolerances(doc: CircuitDoc, setup: AnalysisSetup, specs: ReadonlyArray<ToleranceSpec>): Checked<ResolvedTolerance[]> {
  const errors: string[] = [];
  if (!Array.isArray(specs) || specs.length === 0) return { ok: false, errors: ["Give at least one component tolerance."] };
  if (specs.length > MAX_TOLERANCES) return { ok: false, errors: [`At most ${MAX_TOLERANCES} varied parameters (got ${specs.length}).`] };
  const seen = new Set<string>();
  const out: ResolvedTolerance[] = [];
  for (const s of specs) {
    const r = readParam(doc, s?.param, setup);
    if (!r.ok) {
      errors.push(r.message);
      continue;
    }
    const id = paramId(s.param);
    const pre = `${r.label}:`;
    if (seen.has(id)) {
      errors.push(`${pre} listed twice.`);
      continue;
    }
    seen.add(id);
    const nominal = s.nominal ?? r.value;
    if (typeof nominal !== "number" || !Number.isFinite(nominal)) {
      errors.push(`${pre} the nominal value must be a finite number.`);
      continue;
    }
    const nomErr = checkParamValue(doc, s.param, nominal, setup);
    if (nomErr) {
      errors.push(`${pre} nominal ${nomErr}`);
      continue;
    }
    const t = s.tol;
    if (!t || (t.kind !== "percent" && t.kind !== "absolute")) {
      errors.push(`${pre} tolerance kind must be "percent" or "absolute".`);
      continue;
    }
    if (typeof t.value !== "number" || !Number.isFinite(t.value) || t.value < 0) {
      errors.push(`${pre} the tolerance must be a number of 0 or more (got ${String(t.value)}).`);
      continue;
    }
    if (t.kind === "percent" && t.value >= 100) {
      errors.push(`${pre} a percentage tolerance must be below 100 % (got ${t.value} %).`);
      continue;
    }
    if (s.dist !== "uniform" && s.dist !== "normal") {
      errors.push(`${pre} unknown distribution "${String(s.dist)}" (use uniform or normal).`);
      continue;
    }
    const sigmas = s.dist === "normal" ? (s.sigmas ?? DEFAULT_SIGMAS) : null;
    if (sigmas !== null && !(typeof sigmas === "number" && sigmas >= TRUNC_SIGMAS_MIN && sigmas <= TRUNC_SIGMAS_MAX)) {
      errors.push(`${pre} sigmas must be from ${TRUNC_SIGMAS_MIN} to ${TRUNC_SIGMAS_MAX} (got ${String(s.sigmas)}).`);
      continue;
    }
    if (s.dist === "uniform" && s.sigmas !== undefined) {
      errors.push(`${pre} sigmas applies only to the normal distribution.`);
      continue;
    }
    const w = t.kind === "percent" ? (Math.abs(nominal) * t.value) / 100 : t.value;
    const lo = nominal - w;
    const hi = nominal + w;
    const bandErr = checkParamValue(doc, s.param, lo, setup) ?? checkParamValue(doc, s.param, hi, setup);
    if (bandErr) {
      errors.push(`${pre} the tolerance band ${lo}…${hi} leaves the allowed range (${bandErr})`);
      continue;
    }
    out.push({ param: s.param, id, label: r.label, unit: r.unit, nominal, halfWidth: w, lo, hi, dist: s.dist, sigmas, sigma: sigmas === null ? null : w / sigmas });
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/** One random draw of every parameter, in list order (the order fixes the random stream: same seed, same values). */
export function sampleParams(rng: Rng, tols: ReadonlyArray<ResolvedTolerance>): number[] {
  return tols.map((t) => {
    if (t.halfWidth === 0) return t.nominal;
    if (t.dist === "uniform") return rng.uniform(t.lo, t.hi);
    return rng.truncNormal(t.nominal, t.sigma!, t.sigmas!);
  });
}

/** Corner c (0 … 2^n − 1): parameter j at its upper limit when bit j of c is set, else at its lower limit. */
export const cornerValues = (tols: ReadonlyArray<ResolvedTolerance>, c: number): number[] => tols.map((t, j) => ((c >> j) & 1 ? t.hi : t.lo));

export const DEFAULT_SEED = 1;

export type ToleranceInput = {
  readonly doc: CircuitDoc;
  readonly setup: AnalysisSetup;
  readonly metrics: ReadonlyArray<Metric>;
  readonly tolerances: ReadonlyArray<ToleranceSpec>;
  /** Enumerate the 2^n corners (default true; skipped with a reason when n > MAX_CORNER_PARAMS). */
  readonly corners?: boolean;
  /** Random samples in addition (default 0). */
  readonly samples?: number;
  readonly seed?: number;
  readonly bins?: number;
};

export type Extreme = { readonly min: number; readonly max: number; readonly minRun: number; readonly maxRun: number } | null;

export type ToleranceResult = {
  readonly kind: "tolerance";
  readonly params: ReadonlyArray<ColumnInfo>;
  readonly metrics: ReadonlyArray<ColumnInfo>;
  readonly tolerances: ReadonlyArray<ResolvedTolerance>;
  readonly nominal: RunRecord | null;
  readonly corners: {
    readonly enumerated: boolean;
    readonly reason?: string;
    readonly planned: number;
    readonly runs: ReadonlyArray<RunRecord>;
    readonly counts: RunCounts;
    /** Per metric: the lowest and highest value over the corners that produced it (null when none did). */
    readonly extremes: ReadonlyArray<Extreme>;
    /** True when every corner ran and produced every metric: only then are the extremes over all corners. */
    readonly complete: boolean;
    readonly note: string;
  };
  readonly sampled: {
    readonly seed: number;
    readonly planned: number;
    readonly runs: ReadonlyArray<RunRecord>;
    readonly counts: RunCounts;
    readonly stats: ReadonlyArray<Stats>;
    readonly note: string;
  } | null;
  readonly completed: number;
  readonly total: number;
  readonly cancelled: boolean;
  readonly budgetReached: boolean;
  readonly solverCalls: number;
  readonly assumptions: ReadonlyArray<string>;
};

export const TOLERANCE_LIMITS = { maxSamples: 10_000 } as const;

export function plannedToleranceRuns(input: Pick<ToleranceInput, "tolerances" | "corners" | "samples">): { corners: number; samples: number; total: number; cornerReason?: string } {
  const n = input.tolerances?.length ?? 0;
  const wantCorners = input.corners !== false;
  const corners = wantCorners && n <= MAX_CORNER_PARAMS ? 2 ** n : 0;
  const samples = input.samples ?? 0;
  const cornerReason = !wantCorners ? "Corner enumeration was not requested." : n > MAX_CORNER_PARAMS ? `${n} parameters would need 2^${n} = ${(2 ** n).toLocaleString("en")} corner runs; enumeration is limited to ${MAX_CORNER_PARAMS} parameters (${2 ** MAX_CORNER_PARAMS} runs).` : undefined;
  return { corners, samples, total: 1 + corners + samples, ...(cornerReason ? { cornerReason } : {}) };
}

export function checkTolerance(input: ToleranceInput): Checked<ResolvedTolerance[]> {
  const errors: string[] = [...checkMetrics(input.metrics)];
  for (const m of input.metrics ?? []) {
    const e = validateMetric(m, input.setup);
    if (e) errors.push(e);
  }
  const s = input.samples ?? 0;
  if (!Number.isInteger(s) || s < 0) errors.push(`Samples must be a whole number of 0 or more (got ${String(s)}).`);
  else if (s > TOLERANCE_LIMITS.maxSamples) errors.push(`${s} samples is over the limit of ${TOLERANCE_LIMITS.maxSamples.toLocaleString("en")}.`);
  if (input.seed !== undefined && !validSeed(input.seed)) errors.push(`The seed must be a whole number from 0 to 4294967295 (got ${String(input.seed)}).`);
  const t = resolveTolerances(input.doc, input.setup, input.tolerances);
  if (!t.ok) errors.push(...t.errors);
  return errors.length ? { ok: false, errors } : t;
}

export function toleranceAssumptions(tols: ReadonlyArray<ResolvedTolerance>): string[] {
  const a = [
    "Parameters vary independently: no correlation between parts (real parts from one reel or batch are often correlated).",
    "Each parameter stays inside its stated tolerance band; uniform means every value in the band is equally likely.",
  ];
  if (tols.some((t) => t.dist === "normal"))
    a.push(`Normal distributions are truncated to the band, with σ = band half-width / sigmas (${[...new Set(tols.filter((t) => t.dist === "normal").map((t) => t.sigmas))].join(", ")}).`);
  a.push("Only the listed parameters vary; models, temperature and ageing are not varied.");
  return a;
}

function extremesOf(runs: ReadonlyArray<RunRecord>, k: number): Extreme {
  let e: { min: number; max: number; minRun: number; maxRun: number } | null = null;
  for (const r of runs) {
    const o = r.outputs[k];
    if (!o || !o.ok) continue;
    if (!e) e = { min: o.value, max: o.value, minRun: r.index, maxRun: r.index };
    else {
      if (o.value < e.min) (e.min = o.value), (e.minRun = r.index);
      if (o.value > e.max) (e.max = o.value), (e.maxRun = r.index);
    }
  }
  return e;
}

/** Runs the tolerance analysis. Throws (with every reason) on invalid input; check first with checkTolerance. */
export function runTolerance(input: ToleranceInput, ctl: RunControl = {}): ToleranceResult {
  const chk = checkTolerance(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const tols = chk.value;
  const refs = tols.map((t) => t.param);
  const plan = plannedToleranceRuns(input);
  let done = 0;
  let calls = 0;
  let cancelled = false;
  let budgetReached = false;
  const stop = () => {
    if (ctl.signal?.aborted) cancelled = true;
    else if (ctl.timeUp?.()) budgetReached = true;
    return cancelled || budgetReached;
  };
  const run = (values: number[], index: number) => {
    const r = runOnce(input.doc, input.setup, refs, values, input.metrics, index, { signal: ctl.signal });
    calls += r.solverCalls;
    done++;
    ctl.onProgress?.(done, plan.total);
    return r.record;
  };
  let nominal: RunRecord | null = null;
  if (!stop()) nominal = run(tols.map((t) => t.nominal), 0);
  const cornerRuns: RunRecord[] = [];
  for (let c = 0; c < plan.corners && !stop(); c++) cornerRuns.push(run(cornerValues(tols, c), c));
  const sampledRuns: RunRecord[] = [];
  const seed = input.seed ?? DEFAULT_SEED;
  if (plan.samples > 0) {
    const rng = createRng(seed);
    for (let i = 0; i < plan.samples && !stop(); i++) sampledRuns.push(run(sampleParams(rng, tols), i));
  }
  const nm = input.metrics.length;
  const cCounts = countRuns(cornerRuns);
  return {
    kind: "tolerance",
    params: paramColumns(input.doc, refs, input.setup),
    metrics: metricColumns(input.metrics),
    tolerances: tols,
    nominal,
    corners: {
      enumerated: plan.corners > 0,
      ...(plan.cornerReason ? { reason: plan.cornerReason } : {}),
      planned: plan.corners,
      runs: cornerRuns,
      counts: cCounts,
      extremes: Array.from({ length: nm }, (_, k) => extremesOf(cornerRuns, k)),
      complete: plan.corners > 0 && cornerRuns.length === plan.corners && cCounts.ok === plan.corners,
      note: CORNER_NOTE,
    },
    sampled:
      plan.samples > 0
        ? { seed, planned: plan.samples, runs: sampledRuns, counts: countRuns(sampledRuns), stats: Array.from({ length: nm }, (_, k) => metricStats(sampledRuns, k, input.bins)), note: SAMPLED_NOTE }
        : null,
    completed: done,
    total: plan.total,
    cancelled,
    budgetReached,
    solverCalls: calls,
    assumptions: toleranceAssumptions(tols),
  };
}

/** Every run (nominal, corners, samples) as CSV, with a "set" column saying which. */
export function toleranceCsv(r: ToleranceResult): string {
  const all: Array<{ set: string; rec: RunRecord }> = [
    ...(r.nominal ? [{ set: "nominal", rec: r.nominal }] : []),
    ...r.corners.runs.map((rec) => ({ set: "corner", rec })),
    ...(r.sampled?.runs ?? []).map((rec) => ({ set: "sample", rec })),
  ];
  const sets = new Map(all.map((x) => [x.rec, x.set]));
  return runsCsv(r.params, r.metrics, all.map((x) => x.rec), { headers: ["set", "run"], cells: (rec) => [sets.get(rec) ?? "", rec.index] });
}
