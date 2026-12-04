// Power and thermal report (M6), reference case 6: resistor P = I²R = V²/R from the DC result, power balance ≈ 0.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { powerReport, THERMAL_LABEL, type PartPower } from "../analysis/power.ts";
import { templateById } from "../circuit/templates.ts";
import { solveDc } from "../sim/dc.ts";
import { divider, rel, set, withoutGround } from "./analysis-helpers.ts";

describe("power report", () => {
  test("divider 10 V, 1 kΩ + 2 kΩ: P = I²R = V²/R per resistor, supplied = consumed, balance ≈ 0", (t) => {
    const doc = divider(10, 1000, 2000);
    const dc = solveDc(doc);
    assert.equal(dc.ok, true);
    const rep = powerReport({ doc, dc });
    assert.equal(rep.ok, true);
    if (!rep.ok || !dc.ok) return;
    const I = 10 / 3000;
    for (const [ref, R] of [
      ["R1", 1000],
      ["R2", 2000],
    ] as const) {
      const row: PartPower = rep.parts.find((p) => p.ref === ref)!;
      const pr = dc.parts.find((p) => p.ref === ref)!;
      assert.ok(rel(row.p!, I * I * R) < 1e-12);
      assert.ok(rel(row.p!, (pr.v! * pr.v!) / R) < 1e-12);
      assert.ok(rel(row.p!, pr.i! * pr.i! * R) < 1e-12);
      assert.equal(row.role, "absorbing");
      assert.equal(row.rating!.watts, 0.25);
      assert.equal(row.status, "ok");
    }
    const v1 = rep.parts.find((p) => p.ref === "V1")!;
    assert.equal(v1.role, "delivering");
    assert.ok(rel(v1.p!, -10 * I) < 1e-12);
    t.diagnostic(`supplied ${rep.supplied} W, consumed ${rep.consumed} W, balance ${rep.balance} W (relative ${rep.relativeBalance})`);
    assert.ok(rel(rep.supplied, 10 * I) < 1e-12);
    assert.ok(rel(rep.consumed, 10 * I) < 1e-12);
    assert.ok(Math.abs(rep.relativeBalance) < 1e-12);
  });

  test("ratings: above half the rating is high, above it over; transistor model rating used", () => {
    let doc = divider(10, 1000, 1000); // 25 mW each
    doc = set(doc, "R1", "power", 0.04);
    doc = set(doc, "R2", "power", 0.02);
    const rep = powerReport({ doc, dc: solveDc(doc) });
    assert.ok(rep.ok);
    if (!rep.ok) return;
    assert.equal(rep.parts.find((p) => p.ref === "R1")!.status, "high");
    assert.equal(rep.parts.find((p) => p.ref === "R2")!.status, "over");
    assert.ok(Math.abs(rep.parts.find((p) => p.ref === "R2")!.ratio! - 1.25) < 1e-9);
    const sw = templateById("npn-led-switch")!.build();
    const r2 = powerReport({ doc: sw, dc: solveDc(sw) });
    assert.ok(r2.ok);
    if (!r2.ok) return;
    const q = r2.parts.find((p) => p.ref === "Q1")!;
    assert.equal(q.rating!.watts, 0.625);
    assert.match(q.rating!.source, /not derated/);
    assert.equal(r2.parts.find((p) => p.ref === "D1")!.status, "no-rating");
    assert.ok(Math.abs(r2.relativeBalance) < 1e-6);
  });

  test("thermal: ΔT = P·θ_JA only from a user-supplied θ_JA, labelled as a lumped estimate", () => {
    const doc = divider(10, 1000, 1000);
    const rep = powerReport({ doc, dc: solveDc(doc), thermal: [{ ref: "R1", thetaJA: 200 }, { ref: "R2", thetaJA: -1 }, { ref: "R9", thetaJA: 100 }], ambientC: 40 });
    assert.ok(rep.ok);
    if (!rep.ok) return;
    const th = rep.parts.find((p) => p.ref === "R1")!.thermal!;
    assert.ok(th.ok);
    if (th.ok) {
      assert.ok(Math.abs(th.deltaT - 5) < 1e-9);
      assert.ok(Math.abs(th.tempC - 45) < 1e-9);
      assert.equal(th.label, THERMAL_LABEL);
      assert.match(th.label, /not a thermal simulation/);
    }
    assert.equal(rep.parts.find((p) => p.ref === "R2")!.thermal!.ok, false);
    assert.equal(rep.parts.find((p) => p.ref === "V1")!.thermal, undefined, "no θ given: no estimate");
    assert.ok(rep.notes.some((n) => /R9/.test(n)));
  });

  test("a failed DC solve gives no report", () => {
    const doc = withoutGround(divider());
    const rep = powerReport({ doc, dc: solveDc(doc) });
    assert.equal(rep.ok, false);
    assert.match(!rep.ok ? rep.reason : "", /ground/i);
  });
});
