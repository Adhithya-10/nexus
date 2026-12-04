// Tolerance (M2) and Monte Carlo (M3) analysis, and the seeded generator.
//
//   Unloaded divider 10 V, 1 kΩ + 1 kΩ, each ±5 % independent:
//     corners  Vout = 10·R2/(R1 + R2) is monotonic in R1 (falling) and R2 (rising), so the corners give the exact
//              extremes: min 10·950/(1050 + 950) = 4.75 V, max 10·1050/(950 + 1050) = 5.25 V (asserted to 1e-9).
//     Monte Carlo observed min ≥ 4.75 V and max ≤ 5.25 V (observed only; the samples cannot leave the band).

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { computeStats, PERCENTILE_MIN_N } from "../analysis/common.ts";
import { monteCarloCsv, runMonteCarlo, checkMonteCarlo, wilson95, type MonteCarloInput } from "../analysis/montecarlo.ts";
import { createRng } from "../analysis/rng.ts";
import { CORNER_NOTE, defaultTolerance, plannedToleranceRuns, resolveTolerances, runTolerance, seriesTolerance, toleranceCsv, type ToleranceSpec } from "../analysis/tolerance.ts";
import { divider, withoutGround } from "./analysis-helpers.ts";

const R1 = { kind: "part", ref: "R1", key: "resistance" } as const;
const R2 = { kind: "part", ref: "R2", key: "resistance" } as const;
const VOUT = { kind: "dc-voltage", net: "VOUT" } as const;
const pct5 = (param: typeof R1 | typeof R2, dist: "uniform" | "normal" = "uniform"): ToleranceSpec => ({ param, tol: { kind: "percent", value: 5 }, dist });

describe("seeded generator", () => {
  test("same seed, same sequence; different seed, different sequence; uniform in [0, 1)", () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const xa = Array.from({ length: 1000 }, () => a.next());
    const xb = Array.from({ length: 1000 }, () => b.next());
    const xc = Array.from({ length: 1000 }, () => c.next());
    assert.deepEqual(xa, xb);
    assert.notDeepEqual(xa, xc);
    assert.ok(xa.every((x) => x >= 0 && x < 1));
    const mean = xa.reduce((s, x) => s + x, 0) / xa.length;
    assert.ok(Math.abs(mean - 0.5) < 0.05);
    assert.throws(() => createRng(-1));
    assert.throws(() => createRng(1.5));
  });
  test("normal: sample mean and std near μ, σ; truncated normal never leaves ±kσ", () => {
    const r = createRng(7);
    const z = Array.from({ length: 20000 }, () => r.normal(2, 0.5));
    const s = computeStats(z);
    assert.ok(Math.abs(s.mean! - 2) < 0.02);
    assert.ok(Math.abs(s.std! - 0.5) < 0.02);
    const t = Array.from({ length: 20000 }, () => r.truncNormal(0, 1, 1.5));
    assert.ok(t.every((x) => Math.abs(x) <= 1.5));
    assert.throws(() => r.truncNormal(0, 1, 0.5));
  });
});

describe("tolerances", () => {
  test("series default tolerances", () => {
    assert.deepEqual(seriesTolerance("E24"), { kind: "percent", value: 5 });
    assert.deepEqual(seriesTolerance("E6"), { kind: "percent", value: 20 });
    assert.equal(defaultTolerance(4700)!.tol.value, 5);
    assert.equal(defaultTolerance(4870)!.series, "E96");
    assert.equal(defaultTolerance(4870)!.tol.value, 1);
    assert.equal(defaultTolerance(1234), null);
  });
  test("invalid distributions are rejected before any solve", () => {
    const d = divider();
    const err = (specs: ToleranceSpec[]) => {
      const r = resolveTolerances(d, {}, specs);
      return r.ok ? "" : r.errors.join(" ");
    };
    assert.match(err([{ param: R1, tol: { kind: "percent", value: -5 }, dist: "uniform" }]), /0 or more/);
    assert.match(err([{ param: R1, tol: { kind: "percent", value: 100 }, dist: "uniform" }]), /below 100 %/);
    assert.match(err([{ param: R1, tol: { kind: "percent", value: 5 }, dist: "lognormal" as "uniform" }]), /unknown distribution "lognormal"/);
    assert.match(err([{ param: R1, tol: { kind: "ratio" as "percent", value: 5 }, dist: "uniform" }]), /kind must be/);
    assert.match(err([{ param: R1, tol: { kind: "percent", value: 5 }, dist: "normal", sigmas: 0.2 }]), /sigmas must be/);
    assert.match(err([{ param: R1, tol: { kind: "absolute", value: 1500 }, dist: "uniform" }]), /leaves the allowed range/);
    assert.match(err([pct5(R1), pct5(R1)]), /listed twice/);
    assert.match(err([{ param: { kind: "part", ref: "R7", key: "resistance" }, tol: { kind: "percent", value: 5 }, dist: "uniform" }]), /No part R7/);
    assert.match(err([]), /at least one/);
    const ok = resolveTolerances(d, {}, [pct5(R1, "normal")]);
    assert.equal(ok.ok, true);
    const t = (ok as { value: Array<{ lo: number; hi: number; sigma: number | null; sigmas: number | null }> }).value[0];
    assert.equal(t.lo, 950);
    assert.equal(t.hi, 1050);
    assert.equal(t.sigmas, 3);
    assert.ok(Math.abs(t.sigma! - 50 / 3) < 1e-12);
  });
});

describe("divider ±5 % (reference case 2)", () => {
  test("corner enumeration: exactly 4.75 V and 5.25 V, labelled as exact only for monotonic outputs", (t) => {
    const r = runTolerance({ doc: divider(10, 1000, 1000), setup: {}, metrics: [VOUT], tolerances: [pct5(R1), pct5(R2)] });
    assert.equal(r.corners.enumerated, true);
    assert.equal(r.corners.planned, 4);
    assert.equal(r.corners.complete, true);
    const e = r.corners.extremes[0]!;
    t.diagnostic(`corners: min ${e.min} V, max ${e.max} V`);
    assert.ok(Math.abs(e.min - 4.75) < 1e-9);
    assert.ok(Math.abs(e.max - 5.25) < 1e-9);
    // The minimum is R1 high, R2 low (corner 1: bit 0 = R1 high); the maximum R1 low, R2 high (corner 2).
    assert.equal(e.minRun, 1);
    assert.equal(e.maxRun, 2);
    assert.ok(r.nominal!.outputs[0].ok && Math.abs((r.nominal!.outputs[0] as { value: number }).value - 5) < 1e-9);
    assert.equal(r.corners.note, CORNER_NOTE);
    assert.match(r.corners.note, /only if each output is monotonic/);
    assert.ok(r.assumptions.some((a) => /independently/.test(a)));
    assert.equal(r.sampled, null);
    assert.equal(r.completed, 5);
  });
  test("corners not requested, or more than 10 parameters: no enumeration, with the reason", () => {
    const r = runTolerance({ doc: divider(), setup: {}, metrics: [VOUT], tolerances: [pct5(R1)], corners: false });
    assert.equal(r.corners.enumerated, false);
    assert.match(r.corners.reason!, /not requested/);
    const p11 = plannedToleranceRuns({ tolerances: Array.from({ length: 11 }, () => pct5(R1)), samples: 50 });
    assert.equal(p11.corners, 0);
    assert.equal(p11.total, 51);
    assert.match(p11.cornerReason!, /2\^11 = 2,048 corner runs; enumeration is limited to 10 parameters/);
    assert.equal(plannedToleranceRuns({ tolerances: Array.from({ length: 10 }, () => pct5(R1)) }).corners, 1024);
  });
  test("sampled tolerance runs: observed statistics within the band", () => {
    const r = runTolerance({ doc: divider(), setup: {}, metrics: [VOUT], tolerances: [pct5(R1), pct5(R2)], samples: 200, seed: 9 });
    const s = r.sampled!.stats[0];
    assert.equal(s.n, 200);
    assert.ok(s.min! >= 4.75 - 1e-12 && s.max! <= 5.25 + 1e-12);
    assert.ok(s.percentiles !== null);
    assert.match(r.sampled!.note, /not guaranteed worst cases/);
    const csv = toleranceCsv(r).trimEnd().split("\r\n");
    assert.equal(csv[0], "set,run,R1 Resistance (Ω),R2 Resistance (Ω),V(VOUT) (V),status,message");
    assert.equal(csv.length, 1 + 1 + 4 + 200);
    assert.ok(csv[1].startsWith("nominal,0,1000,1000,"));
    assert.ok(csv[2].startsWith("corner,0,950,950,"));
  });

  for (const dist of ["uniform", "normal"] as const)
    test(`Monte Carlo (${dist}): observed min ≥ 4.75 V, max ≤ 5.25 V, and documented as observed`, (t) => {
      const r = runMonteCarlo({ doc: divider(), setup: {}, metrics: [VOUT], tolerances: [pct5(R1, dist), pct5(R2, dist)], samples: 500, seed: 12345 });
      const s = r.stats[0];
      t.diagnostic(`${dist}: n ${s.n}, observed ${s.min!.toFixed(6)}…${s.max!.toFixed(6)} V, mean ${s.mean!.toFixed(6)}, std ${s.std!.toFixed(6)}`);
      assert.equal(s.n, 500);
      assert.ok(s.min! >= 4.75 - 1e-12);
      assert.ok(s.max! <= 5.25 + 1e-12);
      assert.ok(Math.abs(s.mean! - 5) < 0.02);
      assert.match(r.note, /observed/);
      assert.ok(r.assumptions.some((a) => /independently/.test(a)));
      // Every sampled parameter lies in its band.
      assert.ok(r.runs.every((run) => run.params.every((p) => p >= 950 && p <= 1050)));
      // The output is exactly the divider formula of the sampled values.
      assert.ok(r.runs.every((run) => run.outputs[0].ok && Math.abs((run.outputs[0] as { value: number }).value - (10 * run.params[1]) / (run.params[0] + run.params[1])) < 1e-9));
    });
});

describe("Monte Carlo repeatability, yield, statistics and CSV (reference case 3)", () => {
  const base = (seed: number, samples = 300): MonteCarloInput => ({ doc: divider(), setup: {}, metrics: [VOUT], tolerances: [pct5(R1), pct5(R2, "normal")], samples, seed, limits: [{ metric: 0, lo: 4.9, hi: 5.1 }] });

  test("same seed → deep-equal output; different seed → different samples", () => {
    const a = runMonteCarlo(base(2024));
    const b = runMonteCarlo(base(2024));
    const c = runMonteCarlo(base(2025));
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.runs.map((r) => r.params), c.runs.map((r) => r.params));
    assert.equal(monteCarloCsv(a), monteCarloCsv(b));
  });

  test("yield against [4.9, 5.1] V equals an independent count of the samples; estimate with a Wilson interval", (t) => {
    const r = runMonteCarlo(base(77, 400));
    const y = r.yield!;
    const independent = r.runs.filter((run) => {
      const v = (10 * run.params[1]) / (run.params[0] + run.params[1]);
      return v >= 4.9 && v <= 5.1;
    }).length;
    t.diagnostic(`yield ${y.pass}/${y.pass + y.specFail} = ${y.estimate}, 95 % ${y.interval95}`);
    assert.equal(y.pass, independent);
    assert.equal(y.pass + y.specFail, 400);
    assert.equal(y.solverFail, 0);
    assert.equal(y.estimate, independent / 400);
    assert.ok(y.interval95![0] <= y.estimate! && y.estimate! <= y.interval95![1]);
    assert.match(y.note, /estimate/i);
    assert.ok(r.runs.every((run) => run.pass === ((10 * run.params[1]) / (run.params[0] + run.params[1]) >= 4.9 && (10 * run.params[1]) / (run.params[0] + run.params[1]) <= 5.1)));
    const w = wilson95(5, 10)!;
    assert.ok(Math.abs(w[0] - 0.2365931) < 1e-6 && Math.abs(w[1] - 0.7634069) < 1e-6);
  });

  test("solver failures are counted separately from spec failures", () => {
    const r = runMonteCarlo({ ...base(5, 30), doc: withoutGround(divider()) });
    assert.equal(r.yield!.solverFail, 30);
    assert.equal(r.yield!.pass, 0);
    assert.equal(r.yield!.specFail, 0);
    assert.equal(r.yield!.estimate, null);
    assert.equal(r.yield!.estimateAll, 0);
    assert.equal(r.counts.solverFailed, 30);
    assert.equal(r.stats[0].n, 0);
    assert.equal(r.stats[0].failed, 30);
  });

  test("statistics: sample std (n − 1), percentiles only from 20 values, histogram counts", () => {
    const s = computeStats([1, 2, 3, 4]);
    assert.equal(s.mean, 2.5);
    assert.ok(Math.abs(s.std! - Math.sqrt(5 / 3)) < 1e-15);
    assert.equal(s.percentiles, null);
    assert.match(s.percentilesReason!, new RegExp(`at least ${PERCENTILE_MIN_N}`));
    const big = computeStats(Array.from({ length: 21 }, (_, i) => i));
    assert.deepEqual(big.percentiles, { p5: 1, p25: 5, p50: 10, p75: 15, p95: 19 });
    assert.equal(big.histogram!.counts.reduce((a, b) => a + b, 0), 21);
    assert.equal(computeStats([3, 3, 3]).histogram!.counts[0], 3);
    const r = runMonteCarlo(base(3, 10));
    assert.equal(r.stats[0].percentiles, null);
  });

  test("sample export CSV: seed, sample, parameter values, outputs, pass, status", () => {
    const r = runMonteCarlo(base(99, 5));
    const lines = monteCarloCsv(r).trimEnd().split("\r\n");
    assert.equal(lines[0], "seed,sample,R1 Resistance (Ω),R2 Resistance (Ω),V(VOUT) (V),pass,status,message");
    assert.equal(lines.length, 6);
    const cells = lines[1].split(",");
    assert.equal(cells[0], "99");
    assert.equal(cells[1], "0");
    assert.equal(Number(cells[2]), r.runs[0].params[0]);
    assert.equal(Number(cells[3]), r.runs[0].params[1]);
    assert.equal(Number(cells[4]), (r.runs[0].outputs[0] as { value: number }).value);
    assert.equal(cells[5], r.runs[0].pass ? "yes" : "no");
    assert.equal(cells[6], "ok");
  });

  test("invalid Monte Carlo inputs", () => {
    const e = (i: MonteCarloInput) => {
      const c = checkMonteCarlo(i);
      return c.ok ? "" : c.errors.join(" ");
    };
    assert.match(e({ ...base(1), samples: 10_001 }), /over the limit of 10,000/);
    assert.match(e({ ...base(1), samples: 0 }), /at least 1/);
    assert.match(e({ ...base(1), seed: -3 }), /seed/);
    assert.match(e({ ...base(1), limits: [{ metric: 3, lo: 1 }] }), /metric 3/);
    assert.match(e({ ...base(1), limits: [{ metric: 0, lo: 2, hi: 1 }] }), /above the upper bound/);
    assert.throws(() => runMonteCarlo({ ...base(1), samples: 20_000 }));
  });
});
