// Sensitivity analysis (M4): the derivative of each metric with respect to each parameter, by finite differences on
// full re-solves of the circuit.
//
//   step s = h·|x| (relative step h, default 1e-3; an absolute step h when x = 0).
//   central difference  dY/dX ≈ (Y(x + s) − Y(x − s)) / 2s, and a check with s/10. When x − s (or x + s) is outside the
//   parameter's allowed range, a one-sided (forward or backward) difference is used instead, and noted.
//   The estimate is flagged unstable when either perturbed solve or metric fails, or when the two step sizes disagree
//   by more than agreeTol (relative, default 1e-3) of the larger: a smooth metric's central differences at s and s/10
//   differ by O(s²), so a larger disagreement means noise, a kink or a discontinuity near x.
//   Normalised sensitivity S = (X/Y)·dY/dX (the % change in Y per % change in X), only when Y ≠ 0 (else null with a
//   reason). Parameters are ranked per metric by |S|, or by |dY/dX·X| (the change in Y per unit relative change in X)
//   when S is undefined; unstable estimates rank last.

import type { CircuitDoc } from "../circuit/model.ts";
import { checkMetrics, metricColumns, paramColumns, type ColumnInfo, type RunControl } from "./common.ts";
import { evaluateAll, validateMetric, type AnalysisSetup, type Metric, type MetricValue } from "./metrics.ts";
import { checkParamValue, readParam, withParam, type ParamRef } from "./params.ts";
import type { Checked } from "./sweep.ts";

export const SENSITIVITY_LIMITS = { maxParams: 50 } as const;
export const SENSITIVITY_DEFAULTS = { h: 1e-3, agreeTol: 1e-3 } as const;

export type SensitivityInput = {
  readonly doc: CircuitDoc;
  readonly setup: AnalysisSetup;
  readonly metrics: ReadonlyArray<Metric>;
  readonly params: ReadonlyArray<ParamRef>;
  /** Relative step (default 1e-3). */
  readonly h?: number;
  /** Relative disagreement allowed between the s and s/10 estimates (default 1e-3). */
  readonly agreeTol?: number;
};

export type SensitivityEntry = {
  readonly param: ColumnInfo;
  /** Parameter value at the operating point. */
  readonly x: number;
  /** Metric value at the operating point (null when it failed). */
  readonly y: number | null;
  /** dY/dX with step s (null when it could not be computed). */
  readonly dydx: number | null;
  /** dY/dX with step s/10. */
  readonly dydxCheck: number | null;
  /** (X/Y)·dY/dX, or null (see normalizedReason). */
  readonly normalized: number | null;
  readonly normalizedReason?: string;
  readonly method: "central" | "forward" | "backward" | "none";
  readonly step: number;
  readonly stable: boolean;
  readonly reason?: string;
  /** 1 = most influential for this metric. */
  readonly rank: number;
};

export type SensitivityResult = {
  readonly kind: "sensitivity";
  readonly metrics: ReadonlyArray<ColumnInfo>;
  readonly params: ReadonlyArray<ColumnInfo>;
  /** The metrics at the operating point. */
  readonly nominal: ReadonlyArray<MetricValue>;
  /** table[k] = entries of metric k, sorted by rank. */
  readonly table: ReadonlyArray<ReadonlyArray<SensitivityEntry>>;
  readonly h: number;
  readonly agreeTol: number;
  readonly completed: number;
  readonly total: number;
  readonly cancelled: boolean;
  readonly budgetReached: boolean;
  readonly solverCalls: number;
  readonly note: string;
};

export const SENSITIVITY_NOTE =
  "Finite-difference derivatives at the present operating point: valid for small changes only. Normalised sensitivity S = (X/Y)·dY/dX is the percentage change of the output per percent change of the parameter.";

export function checkSensitivity(input: SensitivityInput): Checked<null> {
  const errors: string[] = [...checkMetrics(input.metrics)];
  for (const m of input.metrics ?? []) {
    const e = validateMetric(m, input.setup);
    if (e) errors.push(e);
  }
  if (!Array.isArray(input.params) || input.params.length === 0) errors.push("Choose at least one parameter.");
  else if (input.params.length > SENSITIVITY_LIMITS.maxParams) errors.push(`At most ${SENSITIVITY_LIMITS.maxParams} parameters (got ${input.params.length}).`);
  for (const p of input.params ?? []) {
    const r = readParam(input.doc, p, input.setup);
    if (!r.ok) errors.push(r.message);
  }
  const h = input.h ?? SENSITIVITY_DEFAULTS.h;
  if (!(typeof h === "number" && h > 0 && h <= 0.1)) errors.push(`The relative step must be above 0 and at most 0.1 (got ${String(input.h)}).`);
  const a = input.agreeTol ?? SENSITIVITY_DEFAULTS.agreeTol;
  if (!(typeof a === "number" && a > 0 && a < 1)) errors.push(`The agreement tolerance must be between 0 and 1 (got ${String(input.agreeTol)}).`);
  return errors.length ? { ok: false, errors } : { ok: true, value: null };
}

/** Runs the sensitivity analysis: 1 + 4 evaluations per parameter. Throws on invalid input. */
export function runSensitivity(input: SensitivityInput, ctl: RunControl = {}): SensitivityResult {
  const chk = checkSensitivity(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const h = input.h ?? SENSITIVITY_DEFAULTS.h;
  const agreeTol = input.agreeTol ?? SENSITIVITY_DEFAULTS.agreeTol;
  const { doc, setup, metrics, params } = input;
  const nm = metrics.length;
  const pcols = paramColumns(doc, params, setup);
  let calls = 0;
  const evalAt = (ref: ParamRef, v: number): ReadonlyArray<MetricValue> | string => {
    const w = withParam(doc, ref, v, setup);
    if (!w.ok) return w.message;
    const ev = evaluateAll(w.doc, metrics, w.setup, { signal: ctl.signal });
    calls += ev.solverCalls;
    return ev.values;
  };
  const total = 1 + params.length;
  const base = evaluateAll(doc, metrics, setup, { signal: ctl.signal });
  calls += base.solverCalls;
  ctl.onProgress?.(1, total);
  const entries: SensitivityEntry[][] = Array.from({ length: nm }, () => []);
  let cancelled = false;
  let budgetReached = false;
  let completed = 1;
  for (let j = 0; j < params.length; j++) {
    if (ctl.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (ctl.timeUp?.()) {
      budgetReached = true;
      break;
    }
    const ref = params[j];
    const rd = readParam(doc, ref, setup);
    const x = rd.ok ? rd.value : NaN;
    const step = x === 0 ? h : h * Math.abs(x);
    const okAt = (v: number) => checkParamValue(doc, ref, v, setup) === null;
    const method: SensitivityEntry["method"] = okAt(x - step) && okAt(x + step) ? "central" : okAt(x + step) ? "forward" : okAt(x - step) ? "backward" : "none";
    // Evaluations: for central ±s and ±s/10; one-sided: the side at s and s/10 (the base value is the other point).
    const sgn = method === "backward" ? -1 : 1;
    const pts =
      method === "central"
        ? [x + step, x - step, x + step / 10, x - step / 10]
        : method === "none"
          ? []
          : [x + sgn * step, x + (sgn * step) / 10];
    const res = pts.map((v) => evalAt(ref, v));
    completed++;
    ctl.onProgress?.(completed, total);
    for (let k = 0; k < nm; k++) {
      const y0 = base.values[k];
      const y = y0.ok ? y0.value : null;
      const val = (r: ReadonlyArray<MetricValue> | string): number | string => (typeof r === "string" ? r : r[k].ok ? (r[k] as { value: number }).value : (r[k] as { reason: string }).reason);
      let d1: number | null = null;
      let d2: number | null = null;
      let reason: string | undefined;
      if (!y0.ok) reason = `The metric fails at the operating point: ${y0.reason}`;
      else if (method === "none") reason = "The parameter cannot be perturbed within its allowed range.";
      else {
        const v = res.map(val);
        const bad = v.find((z) => typeof z === "string");
        if (bad !== undefined) reason = `A perturbed solve failed: ${bad}`;
        else {
          const n = v as number[];
          if (method === "central") {
            d1 = (n[0] - n[1]) / (2 * step);
            d2 = (n[2] - n[3]) / ((2 * step) / 10);
          } else {
            d1 = (n[0] - y!) / (sgn * step);
            d2 = (n[1] - y!) / ((sgn * step) / 10);
          }
        }
      }
      let stable = d1 !== null && d2 !== null && Number.isFinite(d1) && Number.isFinite(d2);
      if (stable) {
        const scale = Math.max(Math.abs(d1!), Math.abs(d2!));
        const floor = 1e-9 * (Math.abs(y ?? 0) + 1e-300) / Math.max(Math.abs(x), step);
        // One-sided differences are O(s), not O(s²): allow the s vs s/10 difference that implies.
        const tol = method === "central" ? agreeTol : Math.max(agreeTol, 20 * h);
        if (Math.abs(d1! - d2!) > tol * scale + floor) {
          stable = false;
          reason = `The estimates at step ${step.toPrecision(3)} and ${(step / 10).toPrecision(3)} disagree (${d1!.toPrecision(6)} vs ${d2!.toPrecision(6)}): the metric may be noisy or not smooth here.`;
        }
      }
      let normalized: number | null = null;
      let normalizedReason: string | undefined;
      if (d1 === null) normalizedReason = "No derivative.";
      else if (y === 0) normalizedReason = "The output is 0 at the operating point: a relative sensitivity is undefined.";
      else if (x === 0) normalizedReason = "The parameter is 0 at the operating point: a relative sensitivity is undefined.";
      else normalized = (x / y!) * d1;
      entries[k].push({
        param: pcols[j],
        x,
        y,
        dydx: d1,
        dydxCheck: d2,
        normalized,
        ...(normalizedReason ? { normalizedReason } : {}),
        method,
        step,
        stable,
        ...(reason ? { reason } : {}),
        rank: 0,
      });
    }
  }
  const key = (e: SensitivityEntry) => (!e.stable || e.dydx === null ? -1 : e.normalized !== null ? Math.abs(e.normalized) : Math.abs(e.dydx * e.x));
  const table = entries.map((list) => {
    const sorted = [...list].sort((a, b) => key(b) - key(a));
    return sorted.map((e, i) => ({ ...e, rank: i + 1 }));
  });
  return {
    kind: "sensitivity",
    metrics: metricColumns(metrics),
    params: pcols,
    nominal: base.values,
    table,
    h,
    agreeTol,
    completed,
    total,
    cancelled,
    budgetReached,
    solverCalls: calls,
    note: SENSITIVITY_NOTE,
  };
}
