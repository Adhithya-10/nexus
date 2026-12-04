// The off-main-thread transient run: request limits, the worker handler's messages, the compute budget, structured
// cloning of the result (as postMessage does), and the latest-run gate.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { tranTemplateById } from "../circuit/templates-tran.ts";
import { checkTranRequest, createRunGate, handleTranRequest, resultTransfer, TRAN_RUN_LIMITS, type TranMessage } from "../sim/tran-run.ts";
import { solveTransient } from "../sim/transient.ts";

const rc = tranTemplateById("tran-rc-charge")!;

function runInHandler(config = rc.analysis, budgetMs = 60_000, now?: () => number) {
  const msgs: TranMessage[] = [];
  const transfers: ArrayBuffer[][] = [];
  handleTranRequest({ type: "run", id: 7, doc: rc.build(), config, budgetMs }, (m, t) => {
    msgs.push(m);
    transfers.push(t ?? []);
  }, now);
  return { msgs, transfers };
}

describe("transient run limits", () => {
  test("the RC example fits: 5001 points, traces counted from nets and parts", () => {
    const c = checkTranRequest(rc.build(), rc.analysis, true);
    assert.equal(c.ok, true);
    assert.equal(c.points, 5001);
    assert.ok(c.traces >= 4);
    assert.equal(c.bytes, c.points * c.traces * 8);
  });
  test("too many steps: rejected with the limit named; the page limit is lower than the worker's", () => {
    const doc = rc.build();
    const w = checkTranRequest(doc, { tStop: 1, tStep: 1 / (TRAN_RUN_LIMITS.workerMaxPoints + 10) }, true);
    assert.equal(w.ok, false);
    assert.match(w.errors.join(), /over the limit of 200,000/);
    const pageOnly = { tStop: 1, tStep: 1 / 150_000 };
    assert.equal(checkTranRequest(doc, pageOnly, true).ok, true);
    assert.match(checkTranRequest(doc, pageOnly, false).errors.join(), /in the page/);
  });
  test("invalid times are rejected before any allocation", () => {
    for (const bad of [{ tStop: 0, tStep: 1e-6 }, { tStop: 1e-3, tStep: -1 }, { tStop: 1e-3, tStep: 1e-2 }, { tStop: NaN, tStep: 1e-6 }, { tStop: Infinity, tStep: 1 }]) {
      const c = checkTranRequest(rc.build(), bad, true);
      assert.equal(c.ok, false, JSON.stringify(bad));
      assert.match(c.errors[0], /positive/);
    }
  });
  test("memory: a request whose traces exceed the byte limit is rejected", () => {
    // Many parts on few nets: a 60-resistor ladder at 200k points is ~ 61+ traces × 200001 × 8 B ≈ 100 MB.
    let b = rc.build();
    const big = { ...b, parts: [...b.parts, ...Array.from({ length: 60 }, (_, i) => ({ ...b.parts.find((p) => p.kind === "resistor")!, id: `extra${i}`, ref: `RX${i}` }))] };
    const c = checkTranRequest(big, { tStop: 0.2, tStep: 1e-6 }, true);
    assert.equal(c.ok, false);
    assert.match(c.errors.join(), /MB of traces/);
  });
});

describe("worker handler", () => {
  test("posts progress (monotone, ≤ ~101) then one done with the same numbers as a direct solve", () => {
    const { msgs, transfers } = runInHandler();
    const prog = msgs.filter((m) => m.type === "progress");
    const done = msgs.filter((m) => m.type === "done");
    assert.equal(done.length, 1);
    assert.equal(msgs.at(-1)!.type, "done");
    assert.ok(prog.length >= 10 && prog.length <= 102, `${prog.length} progress messages`);
    for (let i = 1; i < prog.length; i++) assert.ok((prog[i] as { fraction: number }).fraction >= (prog[i - 1] as { fraction: number }).fraction);
    assert.ok(msgs.every((m) => m.id === 7));
    const d = done[0] as Extract<TranMessage, { type: "done" }>;
    assert.equal(d.budgetReached, false);
    assert.equal(d.result.complete, true);
    const direct = solveTransient(rc.build(), rc.analysis);
    assert.deepEqual(Array.from(d.result.voltages.VC), Array.from(direct.voltages.VC));
    // The trace buffers are listed for transfer, each once.
    const t = transfers.at(-1)!;
    assert.ok(t.length >= 3);
    assert.equal(new Set(t).size, t.length);
    assert.deepEqual(t, resultTransfer(d.result));
  });

  test("the result survives structured cloning (postMessage) intact", () => {
    const d = runInHandler().msgs.at(-1) as Extract<TranMessage, { type: "done" }>;
    const clone = structuredClone(d);
    assert.ok(clone.result.time instanceof Float64Array);
    const i = Math.round(1e-3 / rc.analysis.tStep);
    assert.ok(Math.abs(clone.result.voltages.VC[i] - 5 * (1 - Math.exp(-1))) < 1e-4);
  });

  test("compute budget: a run that reaches it returns a partial trace flagged as such, never a complete one", () => {
    let clock = 0;
    const now = () => (clock += 0.01); // each read advances 10 µs of "compute"
    const { msgs } = runInHandler(rc.analysis, 1, now);
    const d = msgs.at(-1) as Extract<TranMessage, { type: "done" }>;
    assert.equal(d.type, "done");
    assert.equal(d.budgetReached, true);
    assert.equal(d.result.complete, false);
    assert.ok(d.result.failedAt !== null && d.result.failedAt < rc.analysis.tStop);
  });

  test("bad requests produce one error message with a reason, never a throw", () => {
    const msgs: TranMessage[] = [];
    handleTranRequest({ type: "run", id: 3, doc: rc.build(), config: { ...rc.analysis, tStep: 0 }, budgetMs: 1000 }, (m) => msgs.push(m));
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].type, "error");
    assert.match((msgs[0] as { message: string }).message, /positive/);
    const m2: TranMessage[] = [];
    handleTranRequest(null as never, (m) => m2.push(m));
    assert.equal(m2[0].type, "error");
    const m3: TranMessage[] = [];
    handleTranRequest({ type: "run", id: 4, doc: { broken: true } as never, config: rc.analysis, budgetMs: 1000 }, (m) => m3.push(m));
    assert.equal(m3.length, 1);
    assert.ok(m3[0].type === "error" || (m3[0].type === "done" && m3[0].result.complete === false));
  });
});

describe("latest run wins", () => {
  test("messages from an older or ended run are refused", () => {
    const g = createRunGate();
    const a = g.begin();
    assert.equal(g.accepts(a), true);
    const b = g.begin();
    assert.equal(g.accepts(a), false, "a superseded run's late result is ignored");
    assert.equal(g.accepts(b), true);
    g.end(a); // ending an old id does not end the current run
    assert.equal(g.accepts(b), true);
    g.end(b);
    assert.equal(g.accepts(b), false, "nothing is accepted after cancel or completion");
    assert.equal(g.running, false);
  });
});
