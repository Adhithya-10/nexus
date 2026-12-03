import { test } from "node:test";
import assert from "node:assert/strict";

import {
  LED_COLOURS,
  bjtCollectorCurrent,
  bjtOperatingPoint,
  ledDesign,
  mosfetDrainCurrent,
  mosfetGm,
  mosfetLowSide,
  mosfetRdsOn,
  mosfetRegion,
} from "../learn/semiconductors.ts";

const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol + Math.abs(b) * 1e-9, `${a} ≉ ${b}`);

test("BJT: IC = β·IB in the active region, clamped at IC(sat)", () => {
  assert.deepEqual(bjtCollectorCurrent(0, 100, 0.01), { ic: 0, region: "cutoff" });
  assert.deepEqual(bjtCollectorCurrent(-1e-6, 100, 0.01), { ic: 0, region: "cutoff" });
  const a = bjtCollectorCurrent(50e-6, 100, 0.01);
  assert.equal(a.region, "active");
  close(a.ic, 5e-3);
  const s = bjtCollectorCurrent(200e-6, 100, 0.01);
  assert.equal(s.region, "saturation");
  close(s.ic, 0.01);
  // Boundary: β·IB exactly equal to IC(sat) counts as saturation (edge of saturation).
  assert.equal(bjtCollectorCurrent(100e-6, 100, 0.01).region, "saturation");
});

test("BJT common-emitter operating point", () => {
  // VBB = 2 V, RB = 100 kΩ → IB = 13 µA; β = 100 → IC = 1.3 mA; VCE = 12 − 1.3 mA × 1 kΩ = 10.7 V.
  const op = bjtOperatingPoint({ vbb: 2, rb: 100e3, vcc: 12, rc: 1e3, beta: 100 });
  assert.equal(op.region, "active");
  close(op.ib, 13e-6);
  close(op.ic, 1.3e-3);
  close(op.vce, 10.7, 1e-9);
  close(op.ie, op.ic + op.ib);
  // Below VBE(on): cutoff, VCE = VCC.
  const off = bjtOperatingPoint({ vbb: 0.5, rb: 10e3, vcc: 12, rc: 1e3, beta: 100 });
  assert.equal(off.region, "cutoff");
  assert.equal(off.ic, 0);
  assert.equal(off.vce, 12);
  // Hard drive: saturation, VCE = VCE(sat), IC = (12 − 0.2)/1 kΩ.
  const sat = bjtOperatingPoint({ vbb: 5, rb: 1e3, vcc: 12, rc: 1e3, beta: 100 });
  assert.equal(sat.region, "saturation");
  close(sat.ic, 11.8e-3);
  close(sat.vce, 0.2);
});

test("MOSFET regions and their boundaries", () => {
  assert.equal(mosfetRegion(1.5, 5, 2), "cutoff");
  assert.equal(mosfetRegion(2, 5, 2), "cutoff"); // VGS = Vth: no channel yet
  assert.equal(mosfetRegion(3, 0.5, 2), "triode");
  assert.equal(mosfetRegion(3, 0.999, 2), "triode");
  assert.equal(mosfetRegion(3, 1, 2), "saturation"); // VDS = VGS − Vth: pinch-off
  assert.equal(mosfetRegion(3, 5, 2), "saturation");
});

test("MOSFET square law: known currents (k = 0.2 A/V², Vth = 2 V)", () => {
  const p = { vth: 2, k: 0.2 };
  close(mosfetDrainCurrent(3, 5, p).id, 0.1); // (k/2)(1)² = 0.1 A
  close(mosfetDrainCurrent(4, 5, p).id, 0.4); // (k/2)(2)² = 0.4 A
  close(mosfetDrainCurrent(3, 0.5, p).id, 0.075); // k[(1)(0.5) − 0.125] = 0.075 A
  assert.equal(mosfetDrainCurrent(1, 5, p).id, 0);
  // Continuous at the triode/saturation boundary.
  close(mosfetDrainCurrent(3, 1 - 1e-12, p).id, mosfetDrainCurrent(3, 1, p).id, 1e-9);
  // Channel-length modulation scales saturation current by (1 + λ·VDS).
  close(mosfetDrainCurrent(3, 5, { ...p, lambda: 0.02 }).id, 0.1 * 1.1);
  close(mosfetGm(3, p), 0.2);
  close(mosfetRdsOn(4, p), 1 / 0.4);
  assert.equal(mosfetRdsOn(1, p), Number.POSITIVE_INFINITY);
});

test("MOSFET low-side switch solves the load line", () => {
  const p = { vth: 2, k: 0.1 };
  // Saturation case: small overdrive, large VDD.
  const s = mosfetLowSide(2.5, 12, 100, p); // ID = 0.05 × 0.25 = 12.5 mA, VDS = 10.75 V ≥ 0.5 V
  assert.equal(s.region, "saturation");
  close(s.id, 0.0125);
  close(s.vds, 10.75, 1e-9);
  // Triode case: the solution must satisfy both the device equation and the load line.
  const t = mosfetLowSide(5, 12, 470, p);
  assert.equal(t.region, "triode");
  close(t.id, (12 - t.vds) / 470, 1e-12);
  close(t.id, mosfetDrainCurrent(5, t.vds, p).id, 1e-9);
  assert.ok(t.vds > 0 && t.vds < 3);
  assert.equal(mosfetLowSide(1, 12, 470, p).region, "cutoff");
});

test("LED design rounds up to E12 and keeps the current at or below target", () => {
  const red = LED_COLOURS.find((c) => c.id === "red")!;
  const d = ledDesign(5, red.vfTyp, 0.015);
  close(d.rExact, 200);
  assert.equal(d.rE12, 220);
  close(d.iActual, 3 / 220);
  assert.ok(d.iActual <= 0.015);
  close(d.pResistor, (3 / 220) ** 2 * 220);
  assert.ok(Number.isNaN(ledDesign(2, 3.1, 0.01).rExact)); // supply below Vf
  for (const c of LED_COLOURS) assert.ok(c.vfMin <= c.vfTyp && c.vfTyp <= c.vfMax, c.id);
});
