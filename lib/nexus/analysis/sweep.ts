// Parameter sweep (M1): one parameter stepped over a range (or a list of values); each run re-solves the circuit and
// evaluates the chosen metrics. For AC jobs it can also keep each run's Bode curve for an overlay plot.
//
// Values: lin  start + (stop − start)·i/(count − 1), i = 0…count − 1 (the last is exactly stop);
//         log  start·(stop/start)^(i/(count − 1)) (start and stop both > 0);
//         or an explicit list.
// Every value is checked against the parameter's bounds before anything is solved.

import type { CircuitDoc } from "../circuit/model.ts";
import { checkMetrics, countRuns, metricColumns, paramColumns, runOnce, runsCsv, type ColumnInfo, type RunControl, type RunCounts, type RunRecord } from "./common.ts";
import { validateMetric, type AnalysisSetup, type Metric } from "./metrics.ts";
import { checkParamValue, readParam, type ParamRef } from "./params.ts";

export const SWEEP_LIMITS = { minPoints: 2, maxPoints: 1000, maxOverlays: 200 } as const;

export type SweepSpec =
  | { readonly param: ParamRef; readonly scale: "lin" | "log"; readonly start: number; readonly stop: number; readonly count: number }
  | { readonly param: ParamRef; readonly scale: "list"; readonly values: ReadonlyArray<number> };

export type SweepInput = {
  readonly doc: CircuitDoc;
  readonly setup: AnalysisSetup;
  readonly sweep: SweepSpec;
  readonly metrics: ReadonlyArray<Metric>;
  /** Keep each run's Bode curve of this output (needs a lin/log AC sweep in setup.ac). */
  readonly bode?: { readonly out: string; readonly refNet?: string };
};

export type SweepResult = {
  readonly kind: "sweep";
  readonly param: ColumnInfo;
  readonly metrics: ReadonlyArray<ColumnInfo>;
  readonly values: ReadonlyArray<number>;
  readonly runs: ReadonlyArray<RunRecord>;
  readonly counts: RunCounts;
  /** Runs done / planned. */
  readonly completed: number;
  readonly total: number;
  readonly cancelled: boolean;
  readonly budgetReached: boolean;
  readonly solverCalls: number;
};

export type Checked<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly errors: ReadonlyArray<string> };

/** The sweep's values, or every reason it is invalid. */
export function sweepValues(spec: SweepSpec): Checked<number[]> {
  const errors: string[] = [];
  if (!spec || typeof spec !== "object") return { ok: false, errors: ["Missing sweep settings."] };
  if (spec.scale === "list") {
    const v = spec.values;
    if (!Array.isArray(v) || v.length < 1) return { ok: false, errors: ["A value list needs at least one value."] };
    if (v.length > SWEEP_LIMITS.maxPoints) return { ok: false, errors: [`${v.length} values is over the limit of ${SWEEP_LIMITS.maxPoints}.`] };
    if (v.some((x) => typeof x !== "number" || !Number.isFinite(x))) return { ok: false, errors: ["Every listed value must be a finite number."] };
    return { ok: true, value: [...v] };
  }
  if (spec.scale !== "lin" && spec.scale !== "log") return { ok: false, errors: [`Unknown sweep scale "${String((spec as { scale?: unknown }).scale)}": use lin, log or list.`] };
  const { start, stop, count } = spec;
  if (!Number.isFinite(start) || !Number.isFinite(stop)) errors.push("Start and stop must be finite numbers.");
  if (!Number.isInteger(count) || count < SWEEP_LIMITS.minPoints) errors.push(`A sweep needs a whole number of at least ${SWEEP_LIMITS.minPoints} points (got ${String(count)}).`);
  else if (count > SWEEP_LIMITS.maxPoints) errors.push(`${count} points is over the limit of ${SWEEP_LIMITS.maxPoints}.`);
  if (Number.isFinite(start) && start === stop) errors.push("Start and stop are equal: nothing to sweep.");
  if (spec.scale === "log" && !(start > 0 && stop > 0)) errors.push(`A log sweep needs start and stop both above 0 (got ${start} and ${stop}).`);
  if (errors.length) return { ok: false, errors };
  const n = count;
  const vals =
    spec.scale === "lin"
      ? Array.from({ length: n }, (_, i) => (i === n - 1 ? stop : start + ((stop - start) * i) / (n - 1)))
      : Array.from({ length: n }, (_, i) => (i === n - 1 ? stop : i === 0 ? start : start * Math.pow(stop / start, i / (n - 1))));
  return { ok: true, value: vals };
}

/** Validates everything (values against the parameter's bounds, metrics against the settings) before any solve. */
export function checkSweep(input: SweepInput): Checked<number[]> {
  const errors: string[] = [];
  const p = readParam(input.doc, input.sweep?.param, input.setup);
  if (!p.ok) errors.push(p.message);
  const v = sweepValues(input.sweep);
  if (!v.ok) errors.push(...v.errors);
  errors.push(...checkMetrics(input.metrics));
  for (const m of input.metrics ?? []) {
    const e = validateMetric(m, input.setup);
    if (e) errors.push(e);
  }
  if (input.bode && (!input.setup.ac || (input.setup.ac.sweep?.kind !== "lin" && input.setup.ac.sweep?.kind !== "log"))) errors.push("Bode overlays need a lin or log AC sweep in the AC settings.");
  if (input.bode && v.ok && v.value.length > SWEEP_LIMITS.maxOverlays) errors.push(`Bode overlays are limited to ${SWEEP_LIMITS.maxOverlays} runs (asked for ${v.value.length}).`);
  if (p.ok && v.ok) {
    const bad = v.value.map((x) => checkParamValue(input.doc, input.sweep.param, x, input.setup)).find((e) => e !== null);
    if (bad) errors.push(`The sweep includes a value the parameter does not allow: ${bad}`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: v.ok ? v.value : [] };
}

/** Runs the sweep. Throws (with every reason) when the input is invalid; check it first with checkSweep. */
export function runSweep(input: SweepInput, ctl: RunControl = {}): SweepResult {
  const chk = checkSweep(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const values = chk.value;
  const runs: RunRecord[] = [];
  let calls = 0;
  let cancelled = false;
  let budgetReached = false;
  for (let i = 0; i < values.length; i++) {
    if (ctl.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (ctl.timeUp?.()) {
      budgetReached = true;
      break;
    }
    const r = runOnce(input.doc, input.setup, [input.sweep.param], [values[i]], input.metrics, i, { signal: ctl.signal, ...(input.bode ? { bode: input.bode } : {}) });
    runs.push(r.record);
    calls += r.solverCalls;
    ctl.onProgress?.(i + 1, values.length);
  }
  return {
    kind: "sweep",
    param: paramColumns(input.doc, [input.sweep.param], input.setup)[0],
    metrics: metricColumns(input.metrics),
    values,
    runs,
    counts: countRuns(runs),
    completed: runs.length,
    total: values.length,
    cancelled,
    budgetReached,
    solverCalls: calls,
  };
}

/** The sweep table as CSV: run, the parameter, one column per metric, status and message. */
export function sweepCsv(r: SweepResult): string {
  return runsCsv([r.param], r.metrics, r.runs);
}
