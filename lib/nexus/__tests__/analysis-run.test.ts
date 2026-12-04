// The analysis job protocol (the worker's body): limits checked before solving, progress, cancellation, compute budget,
// one terminal message per request, and determinism of seeded jobs through the protocol.

import assert from "node:assert/strict";
import { test } from "node:test";

import { ANALYSIS_LIMITS, checkAnalysisJob, handleAnalysisRequest, type AnalysisJob, type AnalysisMessage } from "../analysis/run.ts";
import { divider } from "./analysis-helpers.ts";

const R1 = { kind: "part", ref: "R1", key: "resistance" } as const;
const R2 = { kind: "part", ref: "R2", key: "resistance" } as const;
const VOUT = { kind: "dc-voltage", net: "VOUT" } as const;
const mc = (samples: number, seed = 7): AnalysisJob => ({
  kind: "montecarlo",
  doc: divider(),
  setup: {},
  metrics: [VOUT],
  tolerances: [
    { param: R1, tol: { kind: "percent", value: 5 }, dist: "uniform" },
    { param: R2, tol: { kind: "percent", value: 5 }, dist: "uniform" },
  ],
  samples,
  seed,
});
const run = (job: AnalysisJob, opts: { signal?: { aborted: boolean }; budgetMs?: number; now?: () => number; onMsg?: (m: AnalysisMessage) => void } = {}) => {
  const msgs: AnalysisMessage[] = [];
  handleAnalysisRequest({ type: "run", id: 3, job, budgetMs: opts.budgetMs }, (m) => (msgs.push(m), opts.onMsg?.(m)), opts.now, opts.signal);
  return msgs;
};

test("a valid job posts progress then exactly one done for its id", () => {
  const msgs = run(mc(200));
  const done = msgs.filter((m) => m.type === "done");
  assert.equal(done.length, 1);
  assert.equal(msgs.at(-1)!.type, "done");
  assert.ok(msgs.every((m) => m.id === 3));
  const prog = msgs.filter((m) => m.type === "progress");
  assert.ok(prog.length >= 10);
  for (let i = 1; i < prog.length; i++) assert.ok((prog[i] as { fraction: number }).fraction >= (prog[i - 1] as { fraction: number }).fraction);
  const d = done[0] as Extract<AnalysisMessage, { type: "done" }>;
  assert.equal(d.partial, false);
  assert.equal(d.cost.runs >= 200, true);
});

test("the same seed gives identical results through the protocol; another seed differs", () => {
  const a = run(mc(100, 99)).find((m) => m.type === "done") as Extract<AnalysisMessage, { type: "done" }>;
  const b = run(mc(100, 99)).find((m) => m.type === "done") as Extract<AnalysisMessage, { type: "done" }>;
  const c = run(mc(100, 100)).find((m) => m.type === "done") as Extract<AnalysisMessage, { type: "done" }>;
  assert.deepEqual(a.result, b.result);
  assert.notDeepEqual((a.result as { runs: unknown }).runs, (c.result as { runs: unknown }).runs);
});

test("resource limits reject a job before anything is solved", () => {
  const big = mc(ANALYSIS_LIMITS.maxSamples + 1);
  const chk = checkAnalysisJob(big);
  assert.equal(chk.ok, false);
  assert.ok(chk.errors.some((e) => /limit/.test(e)));
  const msgs = run(big);
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].type, "error");
  assert.equal(msgs.filter((m) => m.type === "progress").length, 0);
});

test("malformed requests and invalid jobs come back as errors in words, never a throw", () => {
  const msgs: AnalysisMessage[] = [];
  handleAnalysisRequest(null as never, (m) => msgs.push(m));
  assert.equal(msgs[0].type, "error");
  const bad = run({ ...mc(10), tolerances: [{ param: R1, tol: { kind: "percent", value: -5 }, dist: "uniform" }] } as AnalysisJob);
  assert.equal(bad.at(-1)!.type, "error");
  const unknown = run({ ...mc(10), tolerances: [{ param: R1, tol: { kind: "percent", value: 5 }, dist: "cauchy" }] } as unknown as AnalysisJob);
  assert.equal(unknown.at(-1)!.type, "error");
});

test("cancellation mid-run returns a partial result flagged cancelled", () => {
  const signal = { aborted: false };
  const msgs = run(mc(2000), { signal, onMsg: (m) => m.type === "progress" && m.fraction >= 0.25 && (signal.aborted = true) });
  const d = msgs.find((m) => m.type === "done") as Extract<AnalysisMessage, { type: "done" }>;
  assert.ok(d);
  assert.equal(d.cancelled, true);
  assert.equal(d.partial, true);
  const runs = (d.result as unknown as { runs: unknown[] }).runs.length;
  assert.ok(runs > 0 && runs < 2000, String(runs));
});

test("reaching the compute budget returns the completed runs flagged budgetReached", () => {
  let t = 0;
  const msgs = run(mc(2000), { budgetMs: 50, now: () => (t += 1) });
  const d = msgs.find((m) => m.type === "done") as Extract<AnalysisMessage, { type: "done" }>;
  assert.equal(d.budgetReached, true);
  assert.equal(d.partial, true);
  assert.ok((d.result as unknown as { runs: unknown[] }).runs.length < 2000);
});
