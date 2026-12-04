// Running a transient analysis off the main thread: the request limits, the worker message protocol, the worker's
// handler (pure, so Node tests drive it without a Worker), and a "latest run wins" gate for the UI.
//
// Cancellation: a worker busy in the synchronous solve cannot read messages, so the UI cancels by terminating the
// worker (a fresh one is made for the next run) and discards that run. The worker also carries a compute budget through
// solveTransient's abort signal; a run that reaches it comes back as a partial trace (complete = false) stopped at the
// time it reached, never as a complete one.

import type { CircuitDoc } from "../circuit/model.ts";
import { buildNetlist } from "../circuit/nets.ts";
import { solveTransient, TRAN_DEFAULTS, type TranConfig, type TranResult } from "./transient.ts";

export const TRAN_RUN_LIMITS = {
  /** Output points, in a worker (the engine's own cap). */
  workerMaxPoints: TRAN_DEFAULTS.maxPoints,
  /** Output points when no Worker is available and the run blocks the page. */
  mainMaxPoints: 100_000,
  /** Estimated trace memory a run may allocate, bytes. */
  maxBytes: 64 * 1024 * 1024,
  /** Compute budget, ms: in a worker, and on the main thread when there is no worker. */
  workerBudgetMs: 60_000,
  mainBudgetMs: 1_000,
} as const;

export type TranRequestCheck = {
  readonly ok: boolean;
  /** Output points including t = 0. */
  readonly points: number;
  /** Recorded traces: the time axis, one per non-ground net and one current per part. */
  readonly traces: number;
  readonly bytes: number;
  readonly errors: ReadonlyArray<string>;
};

/** Checks a request against the limits before anything is allocated. */
export function checkTranRequest(doc: CircuitDoc, config: Pick<TranConfig, "tStop" | "tStep">, inWorker: boolean): TranRequestCheck {
  const errors: string[] = [];
  const { tStop, tStep } = config;
  const timesOk = Number.isFinite(tStop) && Number.isFinite(tStep) && tStop > 0 && tStep > 0 && tStep <= tStop;
  if (!timesOk) errors.push("Stop time and time step must be positive numbers, with the step no longer than the stop time.");
  const points = timesOk ? Math.floor(tStop / tStep + 1e-9) + 1 : NaN;
  const maxPoints = inWorker ? TRAN_RUN_LIMITS.workerMaxPoints : TRAN_RUN_LIMITS.mainMaxPoints;
  if (timesOk && points - 1 > maxPoints)
    errors.push(`${(points - 1).toLocaleString("en")} time steps is over the limit of ${maxPoints.toLocaleString("en")}${inWorker ? "" : " when the analysis runs in the page"}. Raise the time step or shorten the stop time.`);
  let nets = 0;
  try {
    nets = buildNetlist(doc).nets.length;
  } catch {
    nets = doc.parts.length * 2;
  }
  const traces = 1 + nets + doc.parts.length;
  const bytes = Number.isFinite(points) ? points * traces * 8 : NaN;
  if (Number.isFinite(bytes) && bytes > TRAN_RUN_LIMITS.maxBytes)
    errors.push(`This run would store about ${Math.round(bytes / 1048576)} MB of traces (${traces} traces × ${points.toLocaleString("en")} points); the limit is ${TRAN_RUN_LIMITS.maxBytes / 1048576} MB. Raise the time step or shorten the stop time.`);
  return { ok: errors.length === 0, points, traces, bytes, errors };
}

// ---------- Protocol ----------

export type TranRequest = { readonly type: "run"; readonly id: number; readonly doc: CircuitDoc; readonly config: TranConfig; readonly budgetMs: number };

export type TranMessage =
  | { readonly type: "progress"; readonly id: number; readonly fraction: number }
  | { readonly type: "done"; readonly id: number; readonly result: TranResult; readonly ms: number; readonly budgetReached: boolean }
  | { readonly type: "error"; readonly id: number; readonly message: string };

/** The transferable buffers of a result's traces (each once), so posting it moves them instead of copying. */
export function resultTransfer(r: TranResult): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>();
  const add = (a: Float64Array) => {
    if (a.buffer instanceof ArrayBuffer && a.byteLength) seen.add(a.buffer);
  };
  add(r.time);
  for (const a of Object.values(r.voltages)) add(a);
  for (const a of Object.values(r.currents)) add(a);
  return [...seen];
}

/**
 * The worker's body. Validates the request, runs the solve with progress and the compute budget, and posts exactly one
 * "done" or "error" for the request's id (plus any number of "progress" before it). Never throws.
 */
export function handleTranRequest(req: TranRequest, post: (m: TranMessage, transfer?: ArrayBuffer[]) => void, now: () => number = () => performance.now()): void {
  const id = req?.id ?? -1;
  try {
    if (!req || req.type !== "run" || !req.doc || !req.config) {
      post({ type: "error", id, message: "Malformed transient request." });
      return;
    }
    const check = checkTranRequest(req.doc, req.config, true);
    if (!check.ok) {
      post({ type: "error", id, message: check.errors.join(" ") });
      return;
    }
    const t0 = now();
    const budget = Math.max(1, req.budgetMs);
    let budgetReached = false;
    const signal = {
      get aborted() {
        if (now() - t0 > budget) budgetReached = true;
        return budgetReached;
      },
    };
    let last = -1;
    const result = solveTransient(req.doc, req.config, {
      signal,
      onProgress: (f) => {
        const pct = Math.floor(f * 100);
        if (pct !== last) {
          last = pct;
          post({ type: "progress", id, fraction: Math.min(1, Math.max(0, f)) });
        }
      },
    });
    const msg: TranMessage = { type: "done", id, result, ms: now() - t0, budgetReached };
    post(msg, resultTransfer(result));
  } catch (e) {
    post({ type: "error", id, message: `The transient solver stopped with an internal error: ${(e as Error)?.message ?? String(e)}` });
  }
}

// ---------- Latest run wins ----------

/** Hands out run ids; only the newest id's messages are accepted, so an older run can never replace a newer result. */
export function createRunGate() {
  let current = 0;
  let open = false;
  return {
    begin(): number {
      current += 1;
      open = true;
      return current;
    },
    /** True when a message for `id` belongs to the run in progress. */
    accepts(id: number): boolean {
      return open && id === current;
    },
    /** Ends the run in progress (finished, failed or cancelled): later messages for it are ignored. */
    end(id?: number): void {
      if (id === undefined || id === current) open = false;
    },
    get current() {
      return current;
    },
    get running() {
      return open;
    },
  };
}
