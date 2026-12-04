// Parameter sweep (M1), addressable parameters and metrics, on the example circuits.
//
//   RC low-pass, C = 1 µF, R ∈ {500, 1000, 2000} Ω: f_c = 1/(2πRC) = 318.3099, 159.1549, 79.5775 Hz.
//     reference 0 dB (classical −3.0103 dB point): refined by AC point solves, tolerance 1e-9 relative;
//     default reference (sampled maximum of the template's 1 Hz–100 kHz sweep): 1e-3 relative (the reference level is
//     |H(1 Hz)|, slightly below 0 dB, so the crossing sits ≈ (1 Hz/f_c)² relative above f_c).

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { evaluate, evaluateAll, metricLabel, type Metric } from "../analysis/metrics.ts";
import { listSweepable, readParam, withParam } from "../analysis/params.ts";
import { checkSweep, runSweep, sweepCsv, sweepValues } from "../analysis/sweep.ts";
import { tranTemplateById } from "../circuit/templates-tran.ts";
import { divider, rcLowpass, rel, withoutGround } from "./analysis-helpers.ts";

describe("parameters", () => {
  test("listSweepable: resistances, capacitance, source voltage and the AC stimulus, with bounds", () => {
    const { doc, setup } = rcLowpass();
    const list = listSweepable(doc, setup);
    const ids = list.map((p) => p.id);
    assert.ok(ids.includes("R1.resistance") && ids.includes("C1.capacitance") && ids.includes("V1.voltage") && ids.includes("V1.ac.magnitude"));
    const r = list.find((p) => p.id === "R1.resistance")!;
    assert.equal(r.min, 0);
    assert.equal(r.exclusiveMin, true);
    assert.equal(r.unit, "Ω");
    assert.equal(r.value, 1000);
  });
  test("withParam goes through setParam and enforces bounds; unknown refs are rejected with a message", () => {
    const d = divider();
    const ok = withParam(d, { kind: "part", ref: "R1", key: "resistance" }, 2200);
    assert.equal(ok.ok, true);
    assert.equal(readParam(ok.ok ? ok.doc : d, { kind: "part", ref: "R1", key: "resistance" }).ok && (readParam(ok.ok ? ok.doc : d, { kind: "part", ref: "R1", key: "resistance" }) as { value: number }).value, 2200);
    assert.equal(readParam(d, { kind: "part", ref: "R1", key: "resistance" }).ok && (readParam(d, { kind: "part", ref: "R1", key: "resistance" }) as { value: number }).value, 1000, "input not modified");
    const neg = withParam(d, { kind: "part", ref: "R1", key: "resistance" }, 0);
    assert.equal(neg.ok, false);
    assert.match((neg as { message: string }).message, /greater than 0/);
    assert.match((withParam(d, { kind: "part", ref: "R9", key: "resistance" }, 1) as { message: string }).message, /No part R9/);
    assert.match((withParam(d, { kind: "part", ref: "R1", key: "power" }, 1) as { message: string }).message, /no variable parameter "power"/);
    assert.match((withParam(d, { kind: "ac-stimulus", sourceRef: "V1", field: "magnitude" }, 1) as { message: string }).message, /No AC stimulus/);
  });
});

describe("metrics", () => {
  test("DC voltage, current and power of the divider from the solver", () => {
    const d = divider(10, 1000, 1000);
    const ev = evaluateAll(d, [{ kind: "dc-voltage", net: "VOUT" }, { kind: "dc-current", part: "R1" }, { kind: "dc-power", part: "R2" }], {});
    assert.equal(ev.solverCalls, 1, "one DC solve shared by the three metrics");
    const [v, i, p] = ev.values.map((x) => (x.ok ? x.value : NaN));
    assert.ok(Math.abs(v - 5) < 1e-9);
    assert.ok(Math.abs(Math.abs(i) - 5e-3) < 1e-12);
    assert.ok(Math.abs(p - 0.025) < 1e-12);
  });
  test("unknown net and missing AC settings are metric / config failures, not numbers", () => {
    const d = divider();
    const bad = evaluate(d, { kind: "dc-voltage", net: "NOPE" });
    assert.equal(bad.ok, false);
    assert.equal(!bad.ok && bad.failure, "metric");
    const cfg = evaluate(d, { kind: "ac-cutoff", out: "VOUT" });
    assert.equal(!cfg.ok && cfg.failure, "config");
    const solver = evaluate(withoutGround(d), { kind: "dc-voltage", net: "VOUT" });
    assert.equal(!solver.ok && solver.failure, "solver");
    assert.match(!solver.ok ? solver.reason : "", /ground/i);
  });
  test("transient metrics on the RC charge example: value at τ, final, Vpp, 10–90 % rise", (t) => {
    const tpl = tranTemplateById("tran-rc-charge")!;
    const ev = evaluateAll(
      tpl.build(),
      [
        { kind: "tran-value", signal: { kind: "v", net: "VC" }, t: 1e-3 },
        { kind: "tran-final", signal: { kind: "v", net: "VC" } },
        { kind: "tran-vpp", signal: { kind: "v", net: "VC" } },
        { kind: "tran-rise", signal: { kind: "v", net: "VC" } },
      ],
      { tran: tpl.analysis },
    );
    assert.equal(ev.solverCalls, 1);
    const [v1, vf, vpp, tr] = ev.values.map((x) => (x.ok ? x.value : NaN));
    assert.ok(rel(v1, 5 * (1 - Math.exp(-1))) < 1e-5);
    assert.ok(rel(vf, 5 * (1 - Math.exp(-5))) < 1e-5);
    assert.ok(Math.abs(vpp - vf) < 1e-12, "starts at 0 V");
    // Levels are 10 % and 90 % of the first-to-last change (to V(5 ms), not to 5 V): t = −τ·ln(1 − k·Vf/5).
    const k = vf / 5;
    const expect = -1e-3 * Math.log(1 - 0.9 * k) + 1e-3 * Math.log(1 - 0.1 * k);
    t.diagnostic(`rise ${tr} s vs ${expect} s`);
    assert.ok(rel(tr, expect) < 1e-4);
  });
});

describe("sweep values", () => {
  test("lin and log values, last exactly stop", () => {
    assert.deepEqual((sweepValues({ param: { kind: "part", ref: "R1", key: "resistance" }, scale: "lin", start: 1, stop: 3, count: 3 }) as { value: number[] }).value, [1, 2, 3]);
    const lg = (sweepValues({ param: { kind: "part", ref: "R1", key: "resistance" }, scale: "log", start: 500, stop: 2000, count: 3 }) as { value: number[] }).value;
    assert.deepEqual(lg, [500, 1000, 2000]);
  });
  test("invalid sweeps: log with start ≤ 0, count < 2, too many points, start = stop, values outside bounds", () => {
    const p = { kind: "part", ref: "R1", key: "resistance" } as const;
    const e = (x: ReturnType<typeof sweepValues>) => (x.ok ? "" : x.errors.join(" "));
    assert.match(e(sweepValues({ param: p, scale: "log", start: 0, stop: 10, count: 5 })), /log sweep needs start and stop both above 0/);
    assert.match(e(sweepValues({ param: p, scale: "log", start: -1, stop: 10, count: 5 })), /above 0/);
    assert.match(e(sweepValues({ param: p, scale: "lin", start: 1, stop: 10, count: 1 })), /at least 2/);
    assert.match(e(sweepValues({ param: p, scale: "lin", start: 1, stop: 10, count: 2.5 })), /whole number/);
    assert.match(e(sweepValues({ param: p, scale: "lin", start: 1, stop: 10, count: 100_000 })), /over the limit of 1000/);
    assert.match(e(sweepValues({ param: p, scale: "lin", start: 5, stop: 5, count: 3 })), /equal/);
    const c = checkSweep({ doc: divider(), setup: {}, sweep: { param: p, scale: "lin", start: -100, stop: 100, count: 3 }, metrics: [{ kind: "dc-voltage", net: "VOUT" }] });
    assert.equal(c.ok, false);
    assert.match(c.ok ? "" : c.errors.join(" "), /does not allow/);
    assert.throws(() => runSweep({ doc: divider(), setup: {}, sweep: { param: p, scale: "lin", start: -100, stop: 100, count: 3 }, metrics: [{ kind: "dc-voltage", net: "VOUT" }] }));
  });
});

describe("RC low-pass cutoff sweep (reference case 1)", () => {
  const C = 1e-6;
  const Rs = [500, 1000, 2000];
  const expected = [318.3099, 159.1549, 79.5775];

  test("R ∈ {500, 1000, 2000} Ω: f_c = 1/(2πRC) to 1e-9 (0 dB reference) and 1e-3 (sampled-peak reference)", (t) => {
    const { doc, setup, rRef } = rcLowpass(1000, C);
    const metrics: Metric[] = [
      { kind: "ac-cutoff", out: "VOUT", reference: 0 },
      { kind: "ac-cutoff", out: "VOUT" },
      { kind: "ac-mag-db", out: "VOUT", f: 1 / (2 * Math.PI * 1000 * C) },
    ];
    const res = runSweep({ doc, setup, sweep: { param: { kind: "part", ref: rRef, key: "resistance" }, scale: "list", values: Rs }, metrics, bode: { out: "VOUT" } });
    assert.equal(res.completed, 3);
    assert.equal(res.counts.ok, 3);
    Rs.forEach((R, i) => {
      const fc = 1 / (2 * Math.PI * R * C);
      const run = res.runs[i];
      const exact = run.outputs[0].ok ? run.outputs[0].value : NaN;
      const sampled = run.outputs[1].ok ? run.outputs[1].value : NaN;
      t.diagnostic(`R = ${R} Ω: fc ${exact.toFixed(6)} Hz (0 dB ref, rel ${rel(exact, fc).toExponential(2)}), ${sampled.toFixed(4)} Hz (peak ref, rel ${rel(sampled, fc).toExponential(2)}); 1/(2πRC) = ${fc.toFixed(6)}`);
      assert.ok(Math.abs(fc - expected[i]) < 1e-4);
      assert.ok(rel(exact, expected[i]) < 1e-6);
      assert.ok(rel(exact, fc) < 1e-9);
      assert.ok(rel(sampled, fc) < 1e-3);
      assert.ok(rel(sampled, expected[i]) < 1e-3);
      // One Bode curve per run for overlays, from the same sweep.
      assert.ok(run.bode && run.bode.f.length > 100);
    });
    // |H| at 1/(2π·1kΩ·C) is −3.0103 dB only for the 1 kΩ run.
    const db = res.runs.map((r) => (r.outputs[2].ok ? r.outputs[2].value : NaN));
    assert.ok(Math.abs(db[1] + 10 * Math.log10(2)) < 1e-9);
    assert.ok(db[0] > db[1] && db[1] > db[2]);
  });

  test("a cutoff outside the AC sweep is a metric failure for that run, not a number", () => {
    const { doc, setup, rRef } = rcLowpass(1000, C);
    const narrow = { ac: { ...setup.ac!, sweep: { kind: "log" as const, start: 1, stop: 200, points: 50 } } };
    const res = runSweep({ doc, setup: narrow, sweep: { param: { kind: "part", ref: rRef, key: "resistance" }, scale: "list", values: [500, 1000] }, metrics: [{ kind: "ac-cutoff", out: "VOUT" }] });
    assert.equal(res.runs[0].status, "metric-failed");
    assert.match(res.runs[0].message!, /never crosses/);
    assert.equal(res.runs[1].status, "ok");
    assert.equal(res.counts.metricFailed, 1);
  });
});

describe("sweep runs, failures and CSV", () => {
  test("a circuit with no ground: every run is a solver failure with the solver's message", () => {
    const d = withoutGround(divider());
    const res = runSweep({ doc: d, setup: {}, sweep: { param: { kind: "part", ref: "R1", key: "resistance" }, scale: "lin", start: 1000, stop: 2000, count: 3 }, metrics: [{ kind: "dc-voltage", net: "VOUT" }] });
    assert.equal(res.completed, 3);
    assert.equal(res.counts.solverFailed, 3);
    assert.equal(res.counts.ok, 0);
    assert.match(res.runs[0].message!, /No ground reference/);
  });
  test("divider sweep of R2 and its CSV", () => {
    const res = runSweep({ doc: divider(10, 1000, 1000), setup: {}, sweep: { param: { kind: "part", ref: "R2", key: "resistance" }, scale: "lin", start: 1000, stop: 3000, count: 3 }, metrics: [{ kind: "dc-voltage", net: "VOUT" }] });
    const v = res.runs.map((r) => (r.outputs[0].ok ? r.outputs[0].value : NaN));
    [1000, 2000, 3000].forEach((r2, i) => assert.ok(Math.abs(v[i] - (10 * r2) / (1000 + r2)) < 1e-9));
    const csv = sweepCsv(res);
    const lines = csv.trimEnd().split("\r\n");
    assert.equal(lines[0], "run,R2 Resistance (Ω),V(VOUT) (V),status,message");
    assert.equal(lines.length, 4);
    assert.ok(lines[2].startsWith(`1,2000,${v[1]},ok`));
    assert.equal(metricLabel({ kind: "ac-cutoff", out: "VOUT" }), "f-3dB(VOUT)");
  });
  test("cancellation between runs returns the runs done so far", () => {
    const signal = { aborted: false };
    let n = 0;
    const res = runSweep(
      { doc: divider(), setup: {}, sweep: { param: { kind: "part", ref: "R1", key: "resistance" }, scale: "lin", start: 100, stop: 1000, count: 10 }, metrics: [{ kind: "dc-voltage", net: "VOUT" }] },
      { signal, onProgress: () => (++n === 4 ? (signal.aborted = true) : undefined) },
    );
    assert.equal(res.cancelled, true);
    assert.equal(res.completed, 4);
    assert.equal(res.total, 10);
  });
});
