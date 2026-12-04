// Running an analysis job off the main thread: the job types, the limits checked BEFORE anything is solved, the cost
// estimate, the worker message protocol and the worker's handler (pure, so Node tests drive it without a Worker).
// Mirrors lib/nexus/sim/tran-run.ts.
//
// Cancellation: jobs check `signal.aborted` between runs (never inside one solve). In a browser worker the flag can be
// backed by a SharedArrayBuffer; otherwise the UI terminates the worker and discards the run, as for transient runs.
// A cancelled job, or one that reaches its time budget, still posts "done" with the runs completed so far and
// cancelled / budgetReached set: a partial result, never presented as a complete one.

import type { CircuitDoc } from "../circuit/model.ts";
import type { RunControl } from "./common.ts";
import { evalCostBound, tranPointsOf, type AnalysisSetup, type Metric } from "./metrics.ts";
import { checkMonteCarlo, runMonteCarlo, type MonteCarloInput, type MonteCarloResult } from "./montecarlo.ts";
import {
  checkDivider,
  checkGolden,
  checkRc,
  checkStandardSearch,
  goldenEvaluations,
  goldenSection,
  ledResistor,
  optimizeDivider,
  optimizeRcCutoff,
  searchStandardValue,
  type DividerInput,
  type DividerResult,
  type GoldenInput,
  type GoldenResult,
  type LedResistorInput,
  type RcInput,
  type RcResult,
  type StandardSearchInput,
  type StandardSearchResult,
} from "./optimize.ts";
import { checkSensitivity, runSensitivity, type SensitivityInput, type SensitivityResult } from "./sensitivity.ts";
import { checkSweep, runSweep, type SweepInput, type SweepResult } from "./sweep.ts";
import { checkTolerance, plannedToleranceRuns, runTolerance, type ToleranceInput, type ToleranceResult } from "./tolerance.ts";

export { createRunGate } from "../sim/tran-run.ts";

export const ANALYSIS_LIMITS = {
  /** Random samples (Monte Carlo, sampled tolerance runs). */
  maxSamples: 10_000,
  /** Solver calls (DC, AC sweep or point, transient) one job may make, as estimated before running. */
  maxSolverCalls: 20_000,
  /** Output points of each transient run inside a multi-run job. */
  maxTranPointsPerRun: 20_000,
  /** Transient output points over the whole job. */
  maxTotalTranPoints: 2_000_000,
  /** Default compute budget, ms (a worker); a job that reaches it returns its partial result. */
  workerBudgetMs: 120_000,
  mainBudgetMs: 2_000,
} as const;

export type OptimizeJob =
  | { readonly kind: "optimize"; readonly problem: "divider"; readonly input: DividerInput }
  | { readonly kind: "optimize"; readonly problem: "rc-cutoff"; readonly input: RcInput }
  | { readonly kind: "optimize"; readonly problem: "standard-value"; readonly input: StandardSearchInput }
  | { readonly kind: "optimize"; readonly problem: "led-resistor"; readonly input: LedResistorInput }
  | { readonly kind: "optimize"; readonly problem: "golden-section"; readonly input: GoldenInput };

export type AnalysisJob =
  | ({ readonly kind: "sweep" } & SweepInput)
  | ({ readonly kind: "tolerance" } & ToleranceInput)
  | ({ readonly kind: "montecarlo" } & MonteCarloInput)
  | ({ readonly kind: "sensitivity" } & SensitivityInput)
  | OptimizeJob;

export type AnalysisResult =
  | SweepResult
  | ToleranceResult
  | MonteCarloResult
  | SensitivityResult
  | DividerResult
  | RcResult
  | StandardSearchResult
  | (StandardSearchResult & { readonly ratingW: number | null })
  | GoldenResult;

export type AnalysisCost = {
  /** Circuit evaluations (runs) planned. */
  readonly runs: number;
  /** Upper bound on solver calls. */
  readonly solverCalls: number;
  /** Transient output points over the job (upper bound). */
  readonly tranPoints: number;
  /** Transient output points of one run. */
  readonly tranPointsPerRun: number;
};

export type AnalysisCheck = { readonly ok: boolean; readonly cost: AnalysisCost; readonly errors: ReadonlyArray<string> };

const ZERO_COST: AnalysisCost = { runs: 0, solverCalls: 0, tranPoints: 0, tranPointsPerRun: 0 };

function costOf(runs: number, metrics: ReadonlyArray<Metric>, setup: AnalysisSetup | undefined, withBode = false): AnalysisCost {
  const b = evalCostBound(metrics, withBode);
  const per = b.tranRuns ? tranPointsOf(setup?.tran) : 0;
  return { runs, solverCalls: runs * b.solverCalls, tranPoints: runs * b.tranRuns * per, tranPointsPerRun: per };
}

/** The job's validation errors (every one) and its cost; no solve is made. */
function inspect(job: AnalysisJob): { errors: string[]; cost: AnalysisCost } {
  switch (job.kind) {
    case "sweep": {
      const c = checkSweep(job);
      const runs = c.ok ? c.value.length : 0;
      return { errors: c.ok ? [] : [...c.errors], cost: costOf(runs, job.metrics ?? [], job.setup, !!job.bode) };
    }
    case "tolerance": {
      const c = checkTolerance(job);
      const plan = plannedToleranceRuns(job);
      return { errors: c.ok ? [] : [...c.errors], cost: costOf(plan.total, job.metrics ?? [], job.setup) };
    }
    case "montecarlo": {
      const c = checkMonteCarlo(job);
      const runs = Number.isInteger(job.samples) && job.samples > 0 ? job.samples : 0;
      return { errors: c.ok ? [] : [...c.errors], cost: costOf(runs, job.metrics ?? [], job.setup) };
    }
    case "sensitivity": {
      const c = checkSensitivity(job);
      const n = Array.isArray(job.params) ? job.params.length : 0;
      return { errors: c.ok ? [] : [...c.errors], cost: costOf(1 + 4 * n, job.metrics ?? [], job.setup) };
    }
    case "optimize": {
      switch (job.problem) {
        case "divider": {
          const c = checkDivider(job.input);
          const n = job.input.verify ? (job.input.verify.count ?? 3) : 0;
          return { errors: c.ok ? [] : [...c.errors], cost: { runs: n, solverCalls: n, tranPoints: 0, tranPointsPerRun: 0 } };
        }
        case "rc-cutoff": {
          const c = checkRc(job.input);
          const v = job.input.verify;
          return { errors: c.ok ? [] : [...c.errors], cost: v ? costOf(v.count ?? 3, [v.metric], v.setup) : ZERO_COST };
        }
        case "standard-value": {
          const c = checkStandardSearch(job.input);
          const i = job.input;
          return { errors: c.ok ? [] : [...c.errors], cost: costOf(c.ok ? c.value.length : 0, [i.metric, ...(i.constraints ?? []).map((x) => x.metric), ...(i.report ?? [])], i.setup) };
        }
        case "led-resistor": {
          const i = job.input;
          const errors: string[] = [];
          if (!(Number.isFinite(i.targetCurrent) && i.targetCurrent > 0)) errors.push("The target LED current must be a positive number of amps.");
          if (!(Number.isFinite(i.maxCurrent) && i.maxCurrent > 0)) errors.push("The LED current limit must be a positive number of amps.");
          const std: StandardSearchInput = {
            doc: i.doc,
            setup: i.setup ?? {},
            param: { kind: "part", ref: i.resistor, key: "resistance" },
            series: i.series,
            min: i.min ?? 10,
            max: i.max ?? 100e3,
            metric: { kind: "dc-current", part: i.led },
            objective: { kind: "target", target: i.targetCurrent },
          };
          const c = checkStandardSearch(std);
          if (!c.ok) errors.push(...c.errors);
          if (i.doc && !i.doc.parts.some((p) => p.ref === i.led)) errors.push(`No part ${i.led} in the circuit.`);
          const n = c.ok ? c.value.length : 0;
          return { errors, cost: { runs: n, solverCalls: n, tranPoints: 0, tranPointsPerRun: 0 } };
        }
        case "golden-section": {
          const c = checkGolden(job.input);
          const runs = c.ok ? goldenEvaluations(job.input) : 0;
          return { errors: c.ok ? [] : [...c.errors], cost: costOf(runs, [job.input.metric], job.input.setup) };
        }
        default:
          return { errors: [`Unknown optimisation problem "${String((job as { problem?: unknown }).problem)}".`], cost: ZERO_COST };
      }
    }
    default:
      return { errors: [`Unknown analysis job "${String((job as { kind?: unknown }).kind)}".`], cost: ZERO_COST };
  }
}

/** Upper-bound cost of a job (runs, solver calls, transient points), computed without solving anything. */
export function estimateCost(job: AnalysisJob): AnalysisCost {
  try {
    return inspect(job).cost;
  } catch {
    return ZERO_COST;
  }
}

/** Validates a job and checks it against ANALYSIS_LIMITS before anything runs. */
export function checkAnalysisJob(job: AnalysisJob): AnalysisCheck {
  if (!job || typeof job !== "object") return { ok: false, cost: ZERO_COST, errors: ["Missing analysis job."] };
  let r: { errors: string[]; cost: AnalysisCost };
  try {
    r = inspect(job);
  } catch (e) {
    return { ok: false, cost: ZERO_COST, errors: [`Malformed analysis job: ${(e as Error)?.message ?? String(e)}`] };
  }
  const errors = [...r.errors];
  const c = r.cost;
  const samples = job.kind === "montecarlo" ? job.samples : job.kind === "tolerance" ? (job.samples ?? 0) : 0;
  if (samples > ANALYSIS_LIMITS.maxSamples && !errors.some((e) => /over the limit/.test(e)))
    errors.push(`${samples.toLocaleString("en")} samples is over the limit of ${ANALYSIS_LIMITS.maxSamples.toLocaleString("en")}.`);
  if (c.solverCalls > ANALYSIS_LIMITS.maxSolverCalls)
    errors.push(`This job could need up to ${c.solverCalls.toLocaleString("en")} solver calls (${c.runs.toLocaleString("en")} runs); the limit is ${ANALYSIS_LIMITS.maxSolverCalls.toLocaleString("en")}. Use fewer runs, parameters or metrics.`);
  if (c.tranPointsPerRun > ANALYSIS_LIMITS.maxTranPointsPerRun)
    errors.push(`Each transient run would compute ${c.tranPointsPerRun.toLocaleString("en")} points; multi-run analyses allow ${ANALYSIS_LIMITS.maxTranPointsPerRun.toLocaleString("en")} per run. Raise the time step or shorten the stop time.`);
  if (c.tranPoints > ANALYSIS_LIMITS.maxTotalTranPoints)
    errors.push(`The job would compute ${c.tranPoints.toLocaleString("en")} transient points in total; the limit is ${ANALYSIS_LIMITS.maxTotalTranPoints.toLocaleString("en")}.`);
  return { ok: errors.length === 0, cost: c, errors };
}

/** Runs a job directly (after checkAnalysisJob). Throws on invalid input. */
export function runAnalysisJob(job: AnalysisJob, ctl: RunControl = {}): AnalysisResult {
  switch (job.kind) {
    case "sweep":
      return runSweep(job, ctl);
    case "tolerance":
      return runTolerance(job, ctl);
    case "montecarlo":
      return runMonteCarlo(job, ctl);
    case "sensitivity":
      return runSensitivity(job, ctl);
    case "optimize":
      switch (job.problem) {
        case "divider":
          return optimizeDivider(job.input);
        case "rc-cutoff":
          return optimizeRcCutoff(job.input);
        case "standard-value":
          return searchStandardValue(job.input, ctl);
        case "led-resistor":
          return ledResistor(job.input, ctl);
        case "golden-section":
          return goldenSection(job.input, ctl);
      }
  }
  throw new Error("Unknown analysis job.");
}

const flagsOf = (r: AnalysisResult): { cancelled: boolean; budgetReached: boolean } => {
  const x = r as { cancelled?: boolean; budgetReached?: boolean };
  return { cancelled: !!x.cancelled, budgetReached: !!x.budgetReached };
};

// ---------- Protocol ----------

export type AnalysisRequest = { readonly type: "run"; readonly id: number; readonly job: AnalysisJob; /** Compute budget, ms (default ANALYSIS_LIMITS.workerBudgetMs). */ readonly budgetMs?: number };

export type AnalysisMessage =
  | { readonly type: "progress"; readonly id: number; readonly done: number; readonly total: number; readonly fraction: number }
  | {
      readonly type: "done";
      readonly id: number;
      readonly result: AnalysisResult;
      readonly ms: number;
      readonly cost: AnalysisCost;
      /** cancelled or budgetReached: the result holds only the runs completed. */
      readonly partial: boolean;
      readonly cancelled: boolean;
      readonly budgetReached: boolean;
    }
  | { readonly type: "error"; readonly id: number; readonly message: string; readonly errors: ReadonlyArray<string> };

/**
 * The worker's body. Validates the job and its limits before solving anything, runs it with progress, the compute
 * budget and the cancellation signal, and posts exactly one "done" or "error" for the request's id (plus any number of
 * "progress" before it). Never throws.
 */
export function handleAnalysisRequest(
  req: AnalysisRequest,
  post: (m: AnalysisMessage) => void,
  now: () => number = () => performance.now(),
  signal?: { readonly aborted: boolean },
): void {
  const id = req?.id ?? -1;
  try {
    if (!req || req.type !== "run" || !req.job) {
      post({ type: "error", id, message: "Malformed analysis request.", errors: ["Malformed analysis request."] });
      return;
    }
    const check = checkAnalysisJob(req.job);
    if (!check.ok) {
      post({ type: "error", id, message: check.errors.join(" "), errors: check.errors });
      return;
    }
    const t0 = now();
    const budget = Math.max(1, req.budgetMs ?? ANALYSIS_LIMITS.workerBudgetMs);
    let lastPct = -1;
    const result = runAnalysisJob(req.job, {
      signal,
      timeUp: () => now() - t0 > budget,
      onProgress: (done, total) => {
        const f = total > 0 ? Math.min(1, Math.max(0, done / total)) : 1;
        const pct = Math.floor(f * 100);
        if (pct !== lastPct) {
          lastPct = pct;
          post({ type: "progress", id, done, total, fraction: f });
        }
      },
    });
    const fl = flagsOf(result);
    post({ type: "done", id, result, ms: now() - t0, cost: check.cost, partial: fl.cancelled || fl.budgetReached, cancelled: fl.cancelled, budgetReached: fl.budgetReached });
  } catch (e) {
    const message = `The analysis stopped with an internal error: ${(e as Error)?.message ?? String(e)}`;
    post({ type: "error", id, message, errors: [message] });
  }
}

/** The circuit a job runs on (for the UI's stale-result check). */
export function jobDoc(job: AnalysisJob): CircuitDoc | null {
  if (job.kind !== "optimize") return job.doc;
  const i = job.input as { doc?: CircuitDoc; verify?: { doc?: CircuitDoc } };
  return i.doc ?? i.verify?.doc ?? null;
}
