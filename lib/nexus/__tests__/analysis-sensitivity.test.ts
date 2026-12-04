// Sensitivity (M4) against analytical derivatives (reference case 4).
//
//   Divider Vout = Vin·R2/(R1 + R2):  dV/dR1 = −Vin·R2/(R1 + R2)², dV/dR2 = Vin·R1/(R1 + R2)², dV/dVin = R2/(R1 + R2);
//     normalised S_R1 = −R1/(R1 + R2), S_R2 = +R1/(R1 + R2), S_Vin = 1 (1 kΩ + 1 kΩ: −0.5, +0.5, 1).
//   RC f_c = 1/(2πRC): S_R = S_C = −1.
//   Central differences with h = 1e-3 have relative truncation error O(h²) ≈ 1e-6: tolerance 1e-5.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { runSensitivity } from "../analysis/sensitivity.ts";
import { templateById } from "../circuit/templates.ts";
import { divider, rcLowpass, rel, set, withoutGround } from "./analysis-helpers.ts";

const p = (ref: string, key: string) => ({ kind: "part", ref, key }) as const;
const VOUT = { kind: "dc-voltage", net: "VOUT" } as const;

describe("divider sensitivities", () => {
  for (const [vin, r1, r2] of [
    [10, 1000, 1000],
    [9, 10000, 4700],
  ] as const)
    test(`Vin ${vin} V, R1 ${r1} Ω, R2 ${r2} Ω: absolute and normalised vs analytical`, (t) => {
      const res = runSensitivity({ doc: divider(vin, r1, r2), setup: {}, metrics: [VOUT], params: [p("R1", "resistance"), p("R2", "resistance"), p("V1", "voltage")] });
      const rows = res.table[0];
      const by = (id: string) => rows.find((e) => e.param.id === id)!;
      const s = r1 + r2;
      const exp = {
        "R1.resistance": { d: (-vin * r2) / (s * s), n: -r1 / s },
        "R2.resistance": { d: (vin * r1) / (s * s), n: r1 / s },
        "V1.voltage": { d: r2 / s, n: 1 },
      };
      for (const [id, e] of Object.entries(exp)) {
        const row = by(id);
        t.diagnostic(`${id}: dV/dX ${row.dydx} (exact ${e.d}, rel ${rel(row.dydx!, e.d).toExponential(2)}); S ${row.normalized} (exact ${e.n}); check ${row.dydxCheck}; ${row.method}`);
        assert.equal(row.stable, true);
        assert.equal(row.method, "central");
        assert.ok(rel(row.dydx!, e.d) < 1e-5);
        assert.ok(rel(row.dydxCheck!, e.d) < 1e-5);
        assert.ok(rel(row.normalized!, e.n) < 1e-5);
      }
      if (r1 === r2) {
        assert.ok(Math.abs(by("R1.resistance").normalized! + 0.5) < 1e-6);
        assert.ok(Math.abs(by("R2.resistance").normalized! - 0.5) < 1e-6);
      }
      // Ranked by |S|: Vin (1) first.
      assert.equal(rows[0].param.id, "V1.voltage");
      assert.equal(rows[0].rank, 1);
      assert.equal(res.solverCalls, 1 + 4 * 3);
    });

  test("Y = 0 at the operating point: no normalised sensitivity, with the reason; ranked by |dY/dX·X|", () => {
    const res = runSensitivity({ doc: divider(0, 1000, 1000), setup: {}, metrics: [VOUT], params: [p("R1", "resistance"), p("V1", "voltage")] });
    for (const row of res.table[0]) {
      assert.equal(row.normalized, null);
      assert.ok(row.normalizedReason);
    }
    const vin = res.table[0].find((r) => r.param.id === "V1.voltage")!;
    assert.match(vin.normalizedReason!, /output is 0/);
    assert.ok(Math.abs(vin.dydx! - 0.5) < 1e-9);
    assert.equal(vin.step, 1e-3, "absolute step at X = 0");
  });

  test("solver failure: flagged unstable with the solver's reason", () => {
    const res = runSensitivity({ doc: withoutGround(divider()), setup: {}, metrics: [VOUT], params: [p("R1", "resistance")] });
    const row = res.table[0][0];
    assert.equal(row.stable, false);
    assert.equal(row.dydx, null);
    assert.match(row.reason!, /fails at the operating point/);
  });
});

describe("RC cutoff sensitivities", () => {
  test("S_R = S_C = −1", (t) => {
    const { doc, setup, rRef, cRef } = rcLowpass(1000, 1e-6);
    const res = runSensitivity({ doc, setup, metrics: [{ kind: "ac-cutoff", out: "VOUT", reference: 0 }], params: [p(rRef, "resistance"), p(cRef, "capacitance")] });
    for (const row of res.table[0]) {
      t.diagnostic(`${row.param.id}: S = ${row.normalized} (check ${(row.dydxCheck! * row.x) / row.y!}), stable ${row.stable}`);
      assert.equal(row.stable, true);
      assert.ok(Math.abs(row.normalized! + 1) < 1e-5);
    }
  });
});

describe("one-sided differences and discontinuities", () => {
  test("a parameter at its lower bound uses a forward difference; a kink there is flagged unstable", () => {
    let doc = templateById("npn-led-switch")!.build();
    doc = set(doc, "R1", "resistance", 150e3); // with R3 = 100 kΩ: I_B ≈ 22 µA, forward-active, I_C ≈ β·I_B
    const res = runSensitivity({ doc, setup: {}, metrics: [{ kind: "dc-current", part: "D1" }], params: [p("Q1", "bf"), p("Q1", "vaf")] });
    const bf = res.table[0].find((r) => r.param.id === "Q1.bf")!;
    assert.equal(bf.method, "central");
    assert.equal(bf.stable, true);
    assert.ok(bf.normalized! > 0.8 && bf.normalized! <= 1.0001, `S_bf ≈ 1 in the forward-active region (got ${bf.normalized})`);
    const docV0 = set(doc, "Q1", "vaf", 0); // VAF = 0 means "no Early effect" (VAF = ∞): discontinuous at 0
    const r2 = runSensitivity({ doc: docV0, setup: {}, metrics: [{ kind: "dc-current", part: "D1" }], params: [p("Q1", "vaf")] });
    const v = r2.table[0][0];
    assert.equal(v.method, "forward");
    assert.equal(v.stable, false);
    assert.match(v.reason!, /disagree/);
    assert.equal(v.rank, 1);
  });
});
