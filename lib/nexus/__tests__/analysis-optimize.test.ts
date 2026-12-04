// Standard-value optimisation (M5) against independently computed brute-force candidate lists (reference case 5).
// The E24/E12/E6 decade tables are written out here again (IEC 60063), not taken from eseries.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { evaluate } from "../analysis/metrics.ts";
import { withParam } from "../analysis/params.ts";
import { checkDivider, goldenSection, ledResistor, optimizeDivider, optimizeRcCutoff, searchStandardValue } from "../analysis/optimize.ts";
import { templateById } from "../circuit/templates.ts";
import { divider, rcLowpass, rel } from "./analysis-helpers.ts";

const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const E6 = [1.0, 1.5, 2.2, 3.3, 4.7, 6.8];
/** Decade values × 10^k for k in [k0, k1], within [lo, hi] (1e-9 relative slack). */
const values = (decade: number[], k0: number, k1: number, lo: number, hi: number) => {
  const out: number[] = [];
  for (let k = k0; k <= k1; k++) for (const m of decade) out.push(Number((m * 10 ** k).toPrecision(12)));
  return out.filter((v) => v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9)).sort((a, b) => a - b);
};

describe("divider", () => {
  test("9 V → 3.3 V from E24 1 kΩ…100 kΩ: the top 10 residuals equal the brute-force ones; verified by solving", (t) => {
    const vals = values(E24, 3, 5, 1e3, 1e5);
    assert.equal(vals.length, 49);
    const all: Array<{ r1: number; r2: number; err: number }> = [];
    for (const r1 of vals) for (const r2 of vals) all.push({ r1, r2, err: Math.abs((9 * r2) / (r1 + r2) - 3.3) });
    all.sort((a, b) => a.err - b.err);
    const res = optimizeDivider({ vin: 9, vout: 3.3, series: "E24", rMin: 1e3, rMax: 1e5, top: 10, verify: { doc: divider(9, 1000, 1000), r1: "R1", r2: "R2", out: "VOUT", source: "V1", count: 3 } });
    assert.equal(res.searched, 49 * 49);
    assert.equal(res.feasible, 49 * 49);
    assert.match(res.statement, /Best within the searched set/);
    assert.match(res.statement, /not a global optimum/);
    t.diagnostic(`best ${res.candidates[0].r1} / ${res.candidates[0].r2}: ${res.candidates[0].vout} V (error ${res.candidates[0].error.toExponential(3)} V); brute force best error ${all[0].err.toExponential(3)}`);
    res.candidates.forEach((c, i) => assert.ok(Math.abs(Math.abs(c.error) - all[i].err) <= 1e-12, `rank ${i}: ${Math.abs(c.error)} vs ${all[i].err}`));
    // The best pair is one of the brute-force pairs with the minimum error.
    const bestSet = all.filter((x) => Math.abs(x.err - all[0].err) <= 1e-12).map((x) => `${x.r1}/${x.r2}`);
    assert.ok(bestSet.includes(`${res.candidates[0].r1}/${res.candidates[0].r2}`));
    // Verification: the DC solve of the real circuit with those values agrees with the formula.
    for (const c of res.candidates.slice(0, 3)) {
      assert.ok(c.verified && c.verified.ok, "verified");
      assert.ok(Math.abs((c.verified as { diff: number }).diff) < 1e-9);
    }
    assert.equal(res.candidates[3].verified, undefined);
  });

  test("current and total-resistance bounds are respected and counted", () => {
    const res = optimizeDivider({ vin: 5, vout: 2.5, series: "E12", rMin: 100, rMax: 1e5, maxCurrent: 1e-3, totalMax: 50e3, top: 12 });
    const vals = values(E12, 2, 5, 100, 1e5);
    const feasible = vals.flatMap((r1) => vals.map((r2) => ({ r1, r2 }))).filter(({ r1, r2 }) => 5 / (r1 + r2) <= 1e-3 && r1 + r2 <= 50e3);
    assert.equal(res.feasible, feasible.length);
    assert.ok(res.candidates.every((c) => c.current <= 1e-3 && c.total <= 50e3));
    // Exactly 2.5 V needs R1 = R2: 12 such E12 pairs have 5 kΩ ≤ R1 + R2 ≤ 50 kΩ (2.7 kΩ … 22 kΩ each).
    assert.equal(feasible.filter(({ r1, r2 }) => r1 === r2).length, 12);
    assert.ok(res.candidates.every((c) => Math.abs(c.error) < 1e-12 && c.r1 === c.r2), "equal pairs give exactly 2.5 V");
    // Ties (equal |error|) are listed by R1 ascending.
    for (let i = 1; i < res.candidates.length; i++) assert.ok(res.candidates[i - 1].r1 <= res.candidates[i].r1);
  });

  test("impossible targets and bad series are rejected", () => {
    const e = (x: ReturnType<typeof checkDivider>) => (x.ok ? "" : x.errors.join(" "));
    assert.match(e(checkDivider({ vin: 5, vout: 6, series: "E24" })), /between 0 and Vin/);
    assert.match(e(checkDivider({ vin: 5, vout: 2, series: "E48" as "E24" })), /Unknown series/);
    assert.match(e(checkDivider({ vin: 5, vout: 2, series: "E96", rMin: 1e-3, rMax: 1e12 })), /over the limit/);
  });
});

describe("RC cutoff", () => {
  test("1 kHz from E12 resistors (1 kΩ…100 kΩ) × E6 capacitors (1 nF…1 µF) vs brute force; verified by the AC solver", (t) => {
    const rs = values(E12, 3, 5, 1e3, 1e5);
    const cs = values(E6, -9, -6, 1e-9, 1e-6);
    const all = rs.flatMap((r) => cs.map((c) => ({ r, c, e: Math.abs(1 / (2 * Math.PI * r * c) - 1000) / 1000 }))).sort((a, b) => a.e - b.e);
    const { doc, setup, rRef, cRef } = rcLowpass();
    const res = optimizeRcCutoff({ fc: 1000, rSeries: "E12", cSeries: "E6", rMin: 1e3, rMax: 1e5, cMin: 1e-9, cMax: 1e-6, top: 5, verify: { doc, r: rRef, c: cRef, metric: { kind: "ac-cutoff", out: "VOUT", reference: 0 }, setup, count: 2 } });
    assert.equal(res.searched, rs.length * cs.length);
    res.candidates.forEach((c, i) => assert.ok(Math.abs(Math.abs(c.relError) - all[i].e) <= 1e-12));
    t.diagnostic(`best R ${res.candidates[0].r} Ω, C ${res.candidates[0].c} F → ${res.candidates[0].f.toFixed(3)} Hz; AC solver ${(res.candidates[0].verified as { value: number }).value.toFixed(6)} Hz`);
    for (const c of res.candidates.slice(0, 2)) assert.ok(c.verified?.ok && rel((c.verified as { value: number }).value, c.f) < 1e-9);
  });
});

describe("LED resistor (solved per value)", () => {
  test("E24 100 Ω…10 kΩ, target 10 mA, limit 15 mA: the solved argmin, with P = I²R from the DC result", (t) => {
    const doc = templateById("led-resistor")!.build();
    const res = ledResistor({ doc, resistor: "R1", led: "D1", series: "E24", min: 100, max: 10e3, targetCurrent: 0.01, maxCurrent: 0.015 });
    const vals = values(E24, 2, 4, 100, 10e3);
    assert.equal(res.searched, vals.length);
    // Independent: solve each value here and take the argmin of |I − 10 mA| among I ≤ 15 mA.
    let best = { r: NaN, e: Infinity, i: NaN };
    for (const r of vals) {
      const w = withParam(doc, { kind: "part", ref: "R1", key: "resistance" }, r);
      assert.ok(w.ok);
      const m = evaluate(w.ok ? w.doc : doc, { kind: "dc-current", part: "D1" });
      assert.ok(m.ok);
      const i = (m as { value: number }).value;
      if (i <= 0.015 && Math.abs(i - 0.01) < best.e) best = { r, e: Math.abs(i - 0.01), i };
    }
    const c = res.candidates[0];
    const pR = (c.others[1] as { value: number }).value;
    t.diagnostic(`best ${c.value} Ω: I_LED ${(c.y! * 1e3).toFixed(4)} mA, P_R ${(pR * 1e3).toFixed(4)} mW (rating ${res.ratingW} W); independent argmin ${best.r} Ω`);
    assert.equal(c.value, best.r);
    assert.ok(Math.abs(c.y! - best.i) < 1e-15);
    assert.ok(res.candidates.every((x) => x.feasible && x.y! <= 0.015));
    // P = I²R (series: the LED current is the resistor current).
    assert.ok(rel(pR, c.y! * c.y! * c.value) < 1e-9);
    assert.equal(res.ratingW, 0.25);
    assert.match(res.statement, /Best within the searched set/);
  });

  test("minimise the resistor's power subject to the LED current ≥ 5 mA", () => {
    const doc = templateById("led-resistor")!.build();
    const res = searchStandardValue({
      doc,
      setup: {},
      param: { kind: "part", ref: "R1", key: "resistance" },
      series: "E12",
      min: 100,
      max: 10e3,
      metric: { kind: "dc-power", part: "R1" },
      objective: { kind: "min" },
      constraints: [{ metric: { kind: "dc-current", part: "D1" }, lo: 0.005 }],
    });
    const feasible = res.all.filter((c) => c.feasible);
    const minP = Math.min(...feasible.map((c) => c.y!));
    assert.equal(res.candidates[0].y, minP);
    assert.ok((res.candidates[0].others[0] as { value: number }).value >= 0.005);
    assert.ok(res.all.some((c) => !c.feasible), "high resistances give too little current");
  });
});

describe("golden section", () => {
  test("R2 for 3.3 V from 10 V with R1 = 1 kΩ: 492.537 Ω, a local optimum statement", (t) => {
    const res = goldenSection({ doc: divider(10, 1000, 1000), setup: {}, param: { kind: "part", ref: "R2", key: "resistance" }, lo: 100, hi: 10e3, metric: { kind: "dc-voltage", net: "VOUT" }, target: 3.3, tol: 1e-9 });
    const exact = (3.3 * 1000) / 6.7;
    t.diagnostic(`x ${res.x} Ω (exact ${exact}), residual ${res.residual} V, ${res.iterations} iterations, ${res.solverCalls} solves`);
    assert.equal(res.converged, true);
    assert.equal(res.bracketed, true);
    assert.ok(rel(res.x, exact) < 1e-6);
    assert.ok(Math.abs(res.residual!) < 1e-6);
    assert.match(res.statement, /local minimum/);
  });
  test("an unreachable target is reported as not bracketed", () => {
    const res = goldenSection({ doc: divider(10, 1000, 1000), setup: {}, param: { kind: "part", ref: "R2", key: "resistance" }, lo: 100, hi: 10e3, metric: { kind: "dc-voltage", net: "VOUT" }, target: 9.99 });
    assert.equal(res.bracketed, false);
    assert.ok(rel(res.x, 10e3) < 1e-3, "ends at the range edge closest to the target");
    assert.match(res.statement, /may not be reachable/);
  });
});
