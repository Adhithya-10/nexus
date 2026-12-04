// Design optimisation (M5).
//
// The discrete searches are EXHAUSTIVE over a finite set of standard values (eseries.ts), so their best candidate is
// the best within the searched set (that series, in that range, under those constraints) and nothing more: a value
// outside the range, another series or another topology may do better. The continuous search (goldenSection) finds a
// local optimum only.
//
//   optimizeDivider     Vout = Vin·R2/(R1 + R2) (unloaded), every (R1, R2) pair of the series in [rMin, rMax], with
//                       optional bounds on R1 + R2 and on the divider current Vin/(R1 + R2). Ranked by |Vout − target|.
//                       The top candidates can be verified by solving the actual circuit with those values.
//   optimizeRcCutoff    f = 1/(2πRC), every (R, C) pair of the two series in range. Ranked by |f − fc|/fc. The top
//                       candidates can be verified with an ac-cutoff metric on the actual circuit.
//   searchStandardValue one part parameter over every series value in range, each a real solve: an objective metric
//                       (hit a target, minimise or maximise) subject to metric constraints. ledResistor is this with
//                       the LED current as objective and constraint and the resistor's power reported.
//   goldenSection       bounded 1-D golden-section search on a continuous parameter minimising |metric − target|.

import type { CircuitDoc } from "../circuit/model.ts";
import { numParam } from "../circuit/parts.ts";
import { seriesValues, type ESeries, E_SERIES_NAMES } from "../eseries.ts";
import { evaluateAll, metricLabel, metricUnit, validateMetric, type AnalysisSetup, type Metric, type MetricValue } from "./metrics.ts";
import { checkParamValue, readParam, withParam, withParams, type ParamRef } from "./params.ts";
import type { RunControl } from "./common.ts";
import type { Checked } from "./sweep.ts";

export const OPTIMIZE_LIMITS = {
  /** Pairs examined by the formula searches. */
  maxPairs: 2_000_000,
  /** Values solved by searchStandardValue. */
  maxValues: 1000,
  /** Candidates verified by solving. */
  maxVerify: 20,
  maxIter: 200,
} as const;

const PAIR_TIE = 1e-12;

const seriesOk = (s: unknown): s is ESeries => typeof s === "string" && (E_SERIES_NAMES as ReadonlyArray<string>).includes(s);
const fmtRange = (lo: number, hi: number, unit: string) => `${lo} ${unit} to ${hi} ${unit}`;

export type Verified = { readonly ok: true; readonly value: number; readonly diff: number } | { readonly ok: false; readonly reason: string };

// ---------- Divider ----------

export type DividerInput = {
  readonly vin: number;
  readonly vout: number;
  readonly series: ESeries;
  readonly rMin?: number;
  readonly rMax?: number;
  readonly totalMin?: number;
  readonly totalMax?: number;
  readonly minCurrent?: number;
  readonly maxCurrent?: number;
  readonly top?: number;
  /** Solve the actual circuit for the top candidates: set r1, r2 (and source = vin when given), read V(out). */
  readonly verify?: { readonly doc: CircuitDoc; readonly r1: string; readonly r2: string; readonly out: string; readonly refNet?: string; readonly source?: string; readonly setup?: AnalysisSetup; readonly count?: number };
};

export type DividerCandidate = {
  readonly r1: number;
  readonly r2: number;
  /** Vin·R2/(R1 + R2). */
  readonly vout: number;
  /** vout − target, V. */
  readonly error: number;
  readonly relError: number;
  readonly total: number;
  /** Vin/(R1 + R2), A. */
  readonly current: number;
  /** The DC solve of the actual circuit with these values (verify only). */
  readonly verified?: Verified;
};

export type DividerResult = {
  readonly kind: "optimize";
  readonly problem: "divider";
  readonly candidates: ReadonlyArray<DividerCandidate>;
  readonly searched: number;
  readonly feasible: number;
  readonly statement: string;
  readonly model: string;
};

export function checkDivider(i: DividerInput): Checked<null> {
  const e: string[] = [];
  if (!Number.isFinite(i.vin) || i.vin === 0) e.push("Vin must be a non-zero finite voltage.");
  if (!Number.isFinite(i.vout)) e.push("The target output must be a finite voltage.");
  else if (Number.isFinite(i.vin) && !(i.vout / i.vin > 0 && i.vout / i.vin < 1)) e.push(`An unloaded resistive divider can only give an output between 0 and Vin (target ${i.vout} V from ${i.vin} V).`);
  if (!seriesOk(i.series)) e.push(`Unknown series "${String(i.series)}" (E6, E12, E24 or E96).`);
  const rMin = i.rMin ?? 10;
  const rMax = i.rMax ?? 1e6;
  if (!(rMin > 0 && rMax >= rMin && Number.isFinite(rMax))) e.push("The resistor range needs 0 < min ≤ max.");
  for (const [k, v] of [["totalMin", i.totalMin], ["totalMax", i.totalMax], ["minCurrent", i.minCurrent], ["maxCurrent", i.maxCurrent]] as const)
    if (v !== undefined && !(Number.isFinite(v) && v > 0)) e.push(`${k} must be a positive number.`);
  if (i.top !== undefined && !(Number.isInteger(i.top) && i.top >= 1 && i.top <= 1000)) e.push("top must be 1 to 1000.");
  if (!e.length) {
    const n = seriesValues(i.series, rMin, rMax).length;
    if (n === 0) e.push(`No ${i.series} values between ${rMin} Ω and ${rMax} Ω.`);
    if (n * n > OPTIMIZE_LIMITS.maxPairs) e.push(`${(n * n).toLocaleString("en")} pairs is over the limit of ${OPTIMIZE_LIMITS.maxPairs.toLocaleString("en")}: narrow the range.`);
  }
  if (i.verify && i.verify.count !== undefined && !(Number.isInteger(i.verify.count) && i.verify.count >= 0 && i.verify.count <= OPTIMIZE_LIMITS.maxVerify)) e.push(`Verify count must be 0 to ${OPTIMIZE_LIMITS.maxVerify}.`);
  return e.length ? { ok: false, errors: e } : { ok: true, value: null };
}

/** Sort comparison: smaller |residual| first; residuals within `tieAbs` of each other are ties, broken by `tie`. */
function byResidual<T>(res: (t: T) => number, tieAbs: number, tie: (a: T, b: T) => number) {
  return (a: T, b: T) => {
    const ra = Math.abs(res(a));
    const rb = Math.abs(res(b));
    return Math.abs(ra - rb) > tieAbs ? ra - rb : tie(a, b);
  };
}

/** Keeps the `top` best items while scanning (insertion into a short sorted list). */
function topK<T>(k: number, cmp: (a: T, b: T) => number) {
  const list: T[] = [];
  return {
    add(t: T) {
      if (list.length === k && cmp(t, list[k - 1]) >= 0) return;
      let i = list.length;
      while (i > 0 && cmp(t, list[i - 1]) < 0) i--;
      list.splice(i, 0, t);
      if (list.length > k) list.pop();
    },
    list,
  };
}

export function optimizeDivider(input: DividerInput): DividerResult {
  const chk = checkDivider(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const { vin, vout: target, series } = input;
  const rMin = input.rMin ?? 10;
  const rMax = input.rMax ?? 1e6;
  const vals = seriesValues(series, rMin, rMax);
  const best = topK<DividerCandidate>(input.top ?? 10, byResidual((c) => c.error, PAIR_TIE * Math.abs(target), (a, b) => a.r1 - b.r1 || a.r2 - b.r2));
  let searched = 0;
  let feasible = 0;
  for (const r1 of vals)
    for (const r2 of vals) {
      searched++;
      const total = r1 + r2;
      const current = Math.abs(vin) / total;
      if (input.totalMin !== undefined && total < input.totalMin) continue;
      if (input.totalMax !== undefined && total > input.totalMax) continue;
      if (input.minCurrent !== undefined && current < input.minCurrent) continue;
      if (input.maxCurrent !== undefined && current > input.maxCurrent) continue;
      feasible++;
      const v = (vin * r2) / total;
      best.add({ r1, r2, vout: v, error: v - target, relError: (v - target) / Math.abs(target), total, current });
    }
  let candidates: DividerCandidate[] = best.list;
  const ver = input.verify;
  if (ver) {
    const n = Math.min(ver.count ?? 3, candidates.length);
    candidates = candidates.map((c, i) => {
      if (i >= n) return c;
      const assign: Array<readonly [ParamRef, number]> = [
        [{ kind: "part", ref: ver.r1, key: "resistance" }, c.r1],
        [{ kind: "part", ref: ver.r2, key: "resistance" }, c.r2],
      ];
      if (ver.source) assign.push([{ kind: "part", ref: ver.source, key: "voltage" }, vin]);
      const w = withParams(ver.doc, assign, ver.setup ?? {});
      if (!w.ok) return { ...c, verified: { ok: false, reason: w.message } };
      const m = evaluateAll(w.doc, [{ kind: "dc-voltage", net: ver.out, ...(ver.refNet ? { refNet: ver.refNet } : {}) }], w.setup).values[0];
      return { ...c, verified: m.ok ? { ok: true, value: m.value, diff: m.value - c.vout } : { ok: false, reason: m.reason } };
    });
  }
  const constraints = [
    input.totalMin !== undefined ? `R1 + R2 ≥ ${input.totalMin} Ω` : "",
    input.totalMax !== undefined ? `R1 + R2 ≤ ${input.totalMax} Ω` : "",
    input.minCurrent !== undefined ? `I ≥ ${input.minCurrent} A` : "",
    input.maxCurrent !== undefined ? `I ≤ ${input.maxCurrent} A` : "",
  ].filter(Boolean);
  return {
    kind: "optimize",
    problem: "divider",
    candidates,
    searched,
    feasible,
    statement: `Best within the searched set: all ${searched.toLocaleString("en")} ${series} pairs from ${fmtRange(rMin, rMax, "Ω")}${constraints.length ? `, ${feasible.toLocaleString("en")} meeting ${constraints.join(", ")}` : ""}. Exhaustive over that set only; not a global optimum over all values.`,
    model: "Vout = Vin·R2/(R1 + R2): an unloaded divider with exact resistor values. Any load on VOUT, and the resistors' tolerance, change the result.",
  };
}

// ---------- RC cutoff ----------

export type RcInput = {
  readonly fc: number;
  readonly rSeries: ESeries;
  readonly cSeries: ESeries;
  readonly rMin?: number;
  readonly rMax?: number;
  readonly cMin?: number;
  readonly cMax?: number;
  readonly top?: number;
  /** Solve the actual circuit for the top candidates with this metric (normally ac-cutoff). */
  readonly verify?: { readonly doc: CircuitDoc; readonly r: string; readonly c: string; readonly metric: Metric; readonly setup: AnalysisSetup; readonly count?: number };
};

export type RcCandidate = { readonly r: number; readonly c: number; readonly f: number; readonly relError: number; readonly verified?: Verified };

export type RcResult = { readonly kind: "optimize"; readonly problem: "rc-cutoff"; readonly candidates: ReadonlyArray<RcCandidate>; readonly searched: number; readonly statement: string; readonly model: string };

export function checkRc(i: RcInput): Checked<null> {
  const e: string[] = [];
  if (!(Number.isFinite(i.fc) && i.fc > 0)) e.push("The target cutoff must be a positive frequency.");
  if (!seriesOk(i.rSeries) || !seriesOk(i.cSeries)) e.push("Series must be E6, E12, E24 or E96.");
  const [rMin, rMax, cMin, cMax] = [i.rMin ?? 10, i.rMax ?? 1e6, i.cMin ?? 1e-12, i.cMax ?? 1e-3];
  if (!(rMin > 0 && rMax >= rMin && Number.isFinite(rMax))) e.push("The resistor range needs 0 < min ≤ max.");
  if (!(cMin > 0 && cMax >= cMin && Number.isFinite(cMax))) e.push("The capacitor range needs 0 < min ≤ max.");
  if (!e.length) {
    const n = seriesValues(i.rSeries, rMin, rMax).length * seriesValues(i.cSeries, cMin, cMax).length;
    if (n === 0) e.push("No series values in the given ranges.");
    if (n > OPTIMIZE_LIMITS.maxPairs) e.push(`${n.toLocaleString("en")} pairs is over the limit of ${OPTIMIZE_LIMITS.maxPairs.toLocaleString("en")}: narrow the ranges.`);
  }
  if (i.verify) {
    const m = validateMetric(i.verify.metric, i.verify.setup);
    if (m) e.push(m);
  }
  return e.length ? { ok: false, errors: e } : { ok: true, value: null };
}

export function optimizeRcCutoff(input: RcInput): RcResult {
  const chk = checkRc(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const [rMin, rMax, cMin, cMax] = [input.rMin ?? 10, input.rMax ?? 1e6, input.cMin ?? 1e-12, input.cMax ?? 1e-3];
  const rs = seriesValues(input.rSeries, rMin, rMax);
  const cs = seriesValues(input.cSeries, cMin, cMax);
  const best = topK<RcCandidate>(input.top ?? 10, byResidual((c) => c.relError, PAIR_TIE, (a, b) => a.r - b.r || a.c - b.c));
  let searched = 0;
  for (const r of rs)
    for (const c of cs) {
      searched++;
      const f = 1 / (2 * Math.PI * r * c);
      best.add({ r, c, f, relError: (f - input.fc) / input.fc });
    }
  let candidates: RcCandidate[] = best.list;
  const ver = input.verify;
  if (ver) {
    const n = Math.min(ver.count ?? 3, candidates.length);
    candidates = candidates.map((cand, i) => {
      if (i >= n) return cand;
      const w = withParams(
        ver.doc,
        [
          [{ kind: "part", ref: ver.r, key: "resistance" }, cand.r],
          [{ kind: "part", ref: ver.c, key: "capacitance" }, cand.c],
        ],
        ver.setup,
      );
      if (!w.ok) return { ...cand, verified: { ok: false, reason: w.message } };
      const m = evaluateAll(w.doc, [ver.metric], w.setup).values[0];
      return { ...cand, verified: m.ok ? { ok: true, value: m.value, diff: m.value - cand.f } : { ok: false, reason: m.reason } };
    });
  }
  return {
    kind: "optimize",
    problem: "rc-cutoff",
    candidates,
    searched,
    statement: `Best within the searched set: all ${searched.toLocaleString("en")} pairs of ${input.rSeries} resistors (${fmtRange(rMin, rMax, "Ω")}) and ${input.cSeries} capacitors (${fmtRange(cMin, cMax, "F")}). Exhaustive over that set only.`,
    model: "f = 1/(2πRC): a first-order RC section driven from an ideal source and unloaded.",
  };
}

// ---------- Standard-value search with real solves ----------

export type Objective = { readonly kind: "target"; readonly target: number } | { readonly kind: "min" } | { readonly kind: "max" };

export type MetricConstraint = { readonly metric: Metric; readonly lo?: number; readonly hi?: number };

export type StandardSearchInput = {
  readonly doc: CircuitDoc;
  readonly setup: AnalysisSetup;
  readonly param: ParamRef;
  readonly series: ESeries;
  readonly min: number;
  readonly max: number;
  readonly metric: Metric;
  readonly objective: Objective;
  readonly constraints?: ReadonlyArray<MetricConstraint>;
  /** Extra metrics reported for each candidate (e.g. a resistor's power). */
  readonly report?: ReadonlyArray<Metric>;
  readonly top?: number;
};

export type StandardCandidate = {
  readonly value: number;
  /** The objective metric's value. */
  readonly y: number | null;
  /** target: y − target; min/max: y. */
  readonly residual: number | null;
  readonly feasible: boolean;
  /** Constraint metrics, then report metrics, in order. */
  readonly others: ReadonlyArray<MetricValue>;
  readonly reason?: string;
};

export type StandardSearchResult = {
  readonly kind: "optimize";
  readonly problem: "standard-value";
  readonly param: string;
  readonly metric: { readonly label: string; readonly unit: string };
  readonly others: ReadonlyArray<{ readonly label: string; readonly unit: string }>;
  /** The best feasible candidates, ranked. */
  readonly candidates: ReadonlyArray<StandardCandidate>;
  /** Every value tried, in ascending order (for a plot). */
  readonly all: ReadonlyArray<StandardCandidate>;
  readonly searched: number;
  readonly feasible: number;
  readonly failed: number;
  readonly cancelled: boolean;
  readonly budgetReached: boolean;
  readonly solverCalls: number;
  readonly statement: string;
};

export function checkStandardSearch(i: StandardSearchInput): Checked<number[]> {
  const e: string[] = [];
  const p = readParam(i.doc, i.param, i.setup);
  if (!p.ok) e.push(p.message);
  if (!seriesOk(i.series)) e.push(`Unknown series "${String(i.series)}".`);
  if (!(i.min > 0 && i.max >= i.min && Number.isFinite(i.max))) e.push("The value range needs 0 < min ≤ max.");
  for (const m of [i.metric, ...(i.constraints ?? []).map((c) => c.metric), ...(i.report ?? [])]) {
    const x = validateMetric(m, i.setup);
    if (x) e.push(x);
  }
  const o = i.objective;
  if (!o || (o.kind !== "target" && o.kind !== "min" && o.kind !== "max")) e.push("The objective must be target, min or max.");
  else if (o.kind === "target" && !Number.isFinite(o.target)) e.push("The objective target must be a finite number.");
  for (const c of i.constraints ?? []) if (c.lo === undefined && c.hi === undefined) e.push("A constraint needs a lower bound, an upper bound or both.");
  if (e.length) return { ok: false, errors: e };
  const vals = seriesValues(i.series, i.min, i.max);
  if (!vals.length) return { ok: false, errors: [`No ${i.series} values between ${i.min} and ${i.max}.`] };
  if (vals.length > OPTIMIZE_LIMITS.maxValues) return { ok: false, errors: [`${vals.length} values is over the limit of ${OPTIMIZE_LIMITS.maxValues}.`] };
  const bad = vals.map((v) => checkParamValue(i.doc, i.param, v, i.setup)).find((x) => x !== null);
  if (bad) return { ok: false, errors: [`The range includes a value the parameter does not allow: ${bad}`] };
  return { ok: true, value: vals };
}

export function searchStandardValue(input: StandardSearchInput, ctl: RunControl = {}): StandardSearchResult {
  const chk = checkStandardSearch(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const vals = chk.value;
  const cons = input.constraints ?? [];
  const metrics = [input.metric, ...cons.map((c) => c.metric), ...(input.report ?? [])];
  const all: StandardCandidate[] = [];
  let calls = 0;
  let cancelled = false;
  let budgetReached = false;
  for (let i = 0; i < vals.length; i++) {
    if (ctl.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (ctl.timeUp?.()) {
      budgetReached = true;
      break;
    }
    const v = vals[i];
    const w = withParam(input.doc, input.param, v, input.setup);
    if (!w.ok) {
      all.push({ value: v, y: null, residual: null, feasible: false, others: [], reason: w.message });
      continue;
    }
    const ev = evaluateAll(w.doc, metrics, w.setup, { signal: ctl.signal });
    calls += ev.solverCalls;
    const [y0, ...others] = ev.values;
    let reason: string | undefined;
    let feasible = y0.ok;
    if (!y0.ok) reason = y0.reason;
    cons.forEach((c, k) => {
      const o = others[k];
      if (!o.ok) {
        feasible = false;
        reason ??= o.reason;
      } else if ((c.lo !== undefined && o.value < c.lo) || (c.hi !== undefined && o.value > c.hi)) {
        feasible = false;
        reason ??= `${metricLabel(c.metric)} = ${o.value.toPrecision(6)} ${metricUnit(c.metric)} is outside ${c.lo ?? "−∞"}…${c.hi ?? "∞"}.`;
      }
    });
    const y = y0.ok ? y0.value : null;
    const residual = y === null ? null : input.objective.kind === "target" ? y - input.objective.target : y;
    all.push({ value: v, y, residual, feasible, others, ...(reason ? { reason } : {}) });
    ctl.onProgress?.(i + 1, vals.length);
  }
  const score = (c: StandardCandidate) => (input.objective.kind === "target" ? Math.abs(c.residual!) : input.objective.kind === "min" ? c.residual! : -c.residual!);
  const ranked = all.filter((c) => c.feasible && c.residual !== null).sort((a, b) => score(a) - score(b) || a.value - b.value);
  const label = readParam(input.doc, input.param, input.setup);
  const plabel = label.ok ? label.label : "parameter";
  return {
    kind: "optimize",
    problem: "standard-value",
    param: plabel,
    metric: { label: metricLabel(input.metric), unit: metricUnit(input.metric) },
    others: metrics.slice(1).map((m) => ({ label: metricLabel(m), unit: metricUnit(m) })),
    candidates: ranked.slice(0, input.top ?? 10),
    all,
    searched: all.length,
    feasible: ranked.length,
    failed: all.filter((c) => c.y === null).length,
    cancelled,
    budgetReached,
    solverCalls: calls,
    statement: `Best within the searched set: ${plabel} over the ${all.length}${all.length < vals.length ? ` of ${vals.length}` : ""} ${input.series} values from ${input.min} to ${input.max}, each solved; ${ranked.length} met the constraints. Exhaustive over that set only.`,
  };
}

export type LedResistorInput = {
  readonly doc: CircuitDoc;
  readonly setup?: AnalysisSetup;
  readonly resistor: string;
  readonly led: string;
  readonly series: ESeries;
  readonly min?: number;
  readonly max?: number;
  readonly targetCurrent: number;
  readonly maxCurrent: number;
  readonly top?: number;
};

/**
 * The standard series resistor for an LED: the resistance whose solved LED current is closest to the target while not
 * exceeding maxCurrent, with each candidate's resistor power (and its rating ratio) reported.
 */
export function ledResistor(input: LedResistorInput, ctl: RunControl = {}): StandardSearchResult & { readonly ratingW: number | null } {
  const res = searchStandardValue(
    {
      doc: input.doc,
      setup: input.setup ?? {},
      param: { kind: "part", ref: input.resistor, key: "resistance" },
      series: input.series,
      min: input.min ?? 10,
      max: input.max ?? 100e3,
      metric: { kind: "dc-current", part: input.led },
      objective: { kind: "target", target: input.targetCurrent },
      constraints: [{ metric: { kind: "dc-current", part: input.led }, hi: input.maxCurrent }],
      report: [{ kind: "dc-power", part: input.resistor }],
      top: input.top,
    },
    ctl,
  );
  const r = input.doc.parts.find((p) => p.ref === input.resistor);
  const rating = r ? numParam(r, "power") : NaN;
  return { ...res, ratingW: Number.isFinite(rating) ? rating : null };
}

// ---------- Golden section ----------

export type GoldenInput = {
  readonly doc: CircuitDoc;
  readonly setup: AnalysisSetup;
  readonly param: ParamRef;
  readonly lo: number;
  readonly hi: number;
  readonly metric: Metric;
  readonly target: number;
  /** "log" (default when lo > 0) searches in log(x). */
  readonly scale?: "lin" | "log";
  /** Stop when the bracket is this small relative to x (default 1e-6). */
  readonly tol?: number;
  readonly maxIter?: number;
};

export type GoldenResult = {
  readonly kind: "optimize";
  readonly problem: "golden-section";
  readonly x: number;
  readonly y: number | null;
  /** y − target. */
  readonly residual: number | null;
  readonly iterations: number;
  readonly converged: boolean;
  /** True when metric − target changes sign between lo and hi (a crossing exists in the range). */
  readonly bracketed: boolean;
  readonly failedEvaluations: number;
  readonly solverCalls: number;
  readonly cancelled: boolean;
  readonly budgetReached: boolean;
  readonly statement: string;
};

const INV_PHI = (Math.sqrt(5) - 1) / 2;

export function checkGolden(i: GoldenInput): Checked<null> {
  const e: string[] = [];
  const p = readParam(i.doc, i.param, i.setup);
  if (!p.ok) e.push(p.message);
  if (!(Number.isFinite(i.lo) && Number.isFinite(i.hi) && i.lo < i.hi)) e.push("The search range needs finite lo < hi.");
  else if (p.ok) {
    const b = checkParamValue(i.doc, i.param, i.lo, i.setup) ?? checkParamValue(i.doc, i.param, i.hi, i.setup);
    if (b) e.push(`The search range leaves the allowed values: ${b}`);
  }
  if (i.scale === "log" && !(i.lo > 0)) e.push("A log-scale search needs lo > 0.");
  if (!Number.isFinite(i.target)) e.push("The target must be a finite number.");
  const m = validateMetric(i.metric, i.setup);
  if (m) e.push(m);
  if (i.tol !== undefined && !(i.tol > 0 && i.tol < 0.5)) e.push("tol must be between 0 and 0.5.");
  if (i.maxIter !== undefined && !(Number.isInteger(i.maxIter) && i.maxIter >= 1 && i.maxIter <= OPTIMIZE_LIMITS.maxIter)) e.push(`maxIter must be 1 to ${OPTIMIZE_LIMITS.maxIter}.`);
  return e.length ? { ok: false, errors: e } : { ok: true, value: null };
}

/** Golden-section iterations needed to shrink the bracket to tol (plus the endpoint and interior evaluations). */
export function goldenEvaluations(i: Pick<GoldenInput, "lo" | "hi" | "scale" | "tol" | "maxIter">): number {
  const log = (i.scale ?? (i.lo > 0 ? "log" : "lin")) === "log";
  const width = log ? Math.log(i.hi / i.lo) : (i.hi - i.lo) / Math.max(Math.abs(i.lo), Math.abs(i.hi));
  const tol = i.tol ?? 1e-6;
  const n = Math.max(1, Math.ceil(Math.log(tol / Math.max(width, tol)) / Math.log(INV_PHI)));
  return Math.min(i.maxIter ?? 100, n) + 4;
}

export function goldenSection(input: GoldenInput, ctl: RunControl = {}): GoldenResult {
  const chk = checkGolden(input);
  if (!chk.ok) throw new Error(chk.errors.join(" "));
  const log = (input.scale ?? (input.lo > 0 ? "log" : "lin")) === "log";
  const toX = (u: number) => (log ? Math.exp(u) : u);
  let calls = 0;
  let failed = 0;
  const memo = new Map<number, number | null>();
  const g = (u: number): number | null => {
    if (memo.has(u)) return memo.get(u)!;
    const w = withParam(input.doc, input.param, toX(u), input.setup);
    let y: number | null = null;
    if (w.ok) {
      const ev = evaluateAll(w.doc, [input.metric], w.setup, { signal: ctl.signal });
      calls += ev.solverCalls;
      const v = ev.values[0];
      y = v.ok ? v.value : null;
    }
    if (y === null) failed++;
    memo.set(u, y);
    return y;
  };
  const cost = (u: number) => {
    const y = g(u);
    return y === null ? Infinity : Math.abs(y - input.target);
  };
  let a = log ? Math.log(input.lo) : input.lo;
  let b = log ? Math.log(input.hi) : input.hi;
  const ya = g(a);
  const yb = g(b);
  const bracketed = ya !== null && yb !== null && Math.sign(ya - input.target) !== Math.sign(yb - input.target);
  const tol = input.tol ?? 1e-6;
  const maxIter = input.maxIter ?? 100;
  let c = b - INV_PHI * (b - a);
  let d = a + INV_PHI * (b - a);
  let fc = cost(c);
  let fd = cost(d);
  let it = 0;
  let converged = false;
  let cancelled = false;
  let budgetReached = false;
  const small = () => (log ? b - a <= tol : b - a <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-300));
  while (it < maxIter) {
    if (small()) {
      converged = true;
      break;
    }
    if (ctl.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (ctl.timeUp?.()) {
      budgetReached = true;
      break;
    }
    it++;
    if (fc <= fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - INV_PHI * (b - a);
      fc = cost(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + INV_PHI * (b - a);
      fd = cost(d);
    }
    ctl.onProgress?.(it, maxIter);
  }
  if (!converged && small()) converged = true;
  // The best point evaluated (including the range ends).
  let bestU = NaN;
  let bestC = Infinity;
  for (const [u, y] of memo) {
    const cst = y === null ? Infinity : Math.abs(y - input.target);
    if (cst < bestC || (cst === bestC && u < bestU)) (bestU = u), (bestC = cst);
  }
  const y = Number.isFinite(bestC) ? memo.get(bestU)! : null;
  return {
    kind: "optimize",
    problem: "golden-section",
    x: Number.isFinite(bestU) ? toX(bestU) : NaN,
    y,
    residual: y === null ? null : y - input.target,
    iterations: it,
    converged,
    bracketed,
    failedEvaluations: failed,
    solverCalls: calls,
    cancelled,
    budgetReached,
    statement: `Golden-section search on ${log ? "log " : ""}${input.lo}…${input.hi}: a local minimum of |${metricLabel(input.metric)} − ${input.target}| only. It is the global one in the range only if that error has a single minimum there${bracketed ? " (the target is crossed inside the range)" : "; the target is not crossed between the range ends, so it may not be reachable"}.`,
  };
}
