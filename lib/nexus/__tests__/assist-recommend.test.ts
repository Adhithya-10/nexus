// Guided recommendations (Phase 11 M4): every calculator against an independent hand calculation, input validation in
// words, standard-value choices against the E-series tables, and a proposal applied through undo history and re-solved.

import assert from "node:assert/strict";
import { test } from "node:test";

import { applyChange, ledResistor, npnSwitch, powerDissipation, previewChange, pullResistor, rcFilter, rcTiming, voltageDivider } from "../assist/index.ts";
import { historyOf, push, undo } from "../circuit/history.ts";
import { setParam } from "../circuit/edit.ts";
import { templateById } from "../circuit/templates.ts";
import { isStandard, nearestStandard, seriesValues, E_SERIES } from "../eseries.ts";
import { solveDc } from "../sim/dc.ts";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
const ok = <T extends { ok: boolean }>(x: T): Extract<T, { ok: true }> => {
  assert.equal(x.ok, true, JSON.stringify((x as { errors?: unknown }).errors));
  return x as Extract<T, { ok: true }>;
};

test("E-series tables: sizes, members and rounding", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(E_SERIES).map(([k, v]) => [k, v.decade.length])), { E6: 6, E12: 12, E24: 24, E96: 96 });
  assert.equal(nearestStandard(4600, "E12"), 4700);
  assert.equal(nearestStandard(301, "E24", "up"), 330);
  assert.equal(nearestStandard(299, "E24", "down"), 270);
  assert.ok(isStandard(300, "E24") && !isStandard(300, "E12"));
  assert.deepEqual(seriesValues("E6", 100, 1000), [100, 150, 220, 330, 470, 680, 1000]);
});

test("LED resistor: 5 V, V_F 2.0 V, 10 mA → 300 Ω exactly (an E24 value), 30 mW, rating with 2× margin", () => {
  const r = ok(ledResistor({ vs: 5, vf: 2, iF: 0.01 }));
  assert.ok(rel(r.result.r, 300) < 1e-12);
  assert.equal(r.result.rStandard, 300);
  assert.ok(rel(r.result.current, 0.01) < 1e-12);
  assert.ok(rel(r.result.resistorPower, 0.03) < 1e-12);
  assert.ok(r.result.ratingW! >= 0.06);
  assert.ok(r.steps.length >= 5 && r.assumptions.length >= 2);
  // E12 rounds up to 330 Ω: I = 3/330 = 9.0909 mA (never above the target).
  const e12 = ok(ledResistor({ vs: 5, vf: 2, iF: 0.01, series: "E12" }));
  assert.equal(e12.result.rStandard, 330);
  assert.ok(e12.result.current <= 0.01);
  const bad = ledResistor({ vs: 1.8, vf: 2, iF: 0.01 });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.errors.join(" "), /above the LED's forward voltage/);
});

test("voltage divider 10 V → 5 V: equal resistors, V_out with the standard pair, Thevenin resistance", () => {
  const r = ok(voltageDivider({ vin: 10, vout: 5, rTotal: 20000 }));
  assert.ok(rel(r.result.r1, 10000) < 1e-12 && rel(r.result.r2, 10000) < 1e-12);
  assert.ok(isStandard(r.result.r1Standard, "E24") && isStandard(r.result.r2Standard, "E24"));
  assert.ok(rel(r.result.voutStandard, (10 * r.result.r2Standard) / (r.result.r1Standard + r.result.r2Standard)) < 1e-12);
  assert.ok(rel(r.result.rThevenin, (r.result.r1Standard * r.result.r2Standard) / (r.result.r1Standard + r.result.r2Standard)) < 1e-12);
  assert.equal(voltageDivider({ vin: 5, vout: 6 }).ok, false);
});

test("RC low-pass: 1 kΩ and 1 µF → 159.1549 Hz; a target of 1 kHz with 10 nF → 15.915 kΩ and its standard value", () => {
  const a = ok(rcFilter({ kind: "low-pass", r: 1000, c: 1e-6 }));
  assert.ok(Math.abs(a.result.fc - 159.1549) < 1e-4);
  assert.ok(rel(a.result.tau, 1e-3) < 1e-12);
  const b = ok(rcFilter({ kind: "low-pass", fc: 1000, c: 10e-9 }));
  assert.ok(rel(b.result.r, 1 / (2 * Math.PI * 1000 * 10e-9)) < 1e-12);
  assert.ok(isStandard(b.result.rStandard, "E24"));
  assert.ok(rel(b.result.fcStandard, 1 / (2 * Math.PI * b.result.rStandard * b.result.cStandard)) < 1e-12);
});

test("RC timing: τ = RC, time to 63.2 % = τ, time to 90 % = τ·ln 10", () => {
  const r = ok(rcTiming({ r: 10000, c: 100e-6, fraction: 0.9 }));
  assert.ok(rel(r.result.tau, 1) < 1e-12);
  assert.ok(rel(r.result.time, Math.log(10)) < 1e-12);
  assert.ok(rel(r.result.settle5tau, 5) < 1e-12);
  assert.equal(rcTiming({ r: 1000, c: 1e-6, fraction: 1 }).ok, false);
});

test("NPN low-side switch: I_C 20 mA, β_min 100, 5 V drive, 2× overdrive → I_B 0.4 mA, R_B = (5 − 0.7)/0.4 mA = 10.75 kΩ", () => {
  const r = ok(npnSwitch({ vcc: 5, ic: 0.02, betaMin: 100, vDrive: 5, overdrive: 2, vbe: 0.7 }));
  assert.ok(rel(r.result.ib, 0.0004) < 1e-12);
  assert.ok(rel(r.result.rb, 4.3 / 0.0004) < 1e-12);
  assert.ok(r.result.rbStandard <= r.result.rb);
  assert.ok(rel(r.result.ibActual, 4.3 / r.result.rbStandard) < 1e-12);
  assert.ok(rel(r.result.forcedBeta, 0.02 / r.result.ibActual) < 1e-12);
});

test("power dissipation: P = V·I = I²R = V²/R for 9 V across 100 Ω", () => {
  const a = ok(powerDissipation({ v: 9, r: 100 }));
  const b = ok(powerDissipation({ i: 0.09, r: 100 }));
  assert.ok(rel(a.result.p, 0.81) < 1e-12 && rel(b.result.p, 0.81) < 1e-12);
  assert.equal(powerDissipation({ v: 9 }).ok, false);
});

test("pull-up: leakage sets R_max, the driver's sink current sets R_min, rise time with bus capacitance tightens R_max", () => {
  const r = ok(pullResistor({ vdd: 3.3, kind: "pull-up", iLeak: 1e-6, vDropMax: 0.33, iDrive: 3e-3, vDriven: 0.4 }));
  assert.ok(rel(r.result.rMax!, 0.33 / 1e-6) < 1e-12);
  assert.ok(rel(r.result.rMin!, (3.3 - 0.4) / 3e-3) < 1e-12);
  assert.ok(r.result.rStandard >= r.result.rMin! && r.result.rStandard <= r.result.rMax!);
  const i2c = ok(pullResistor({ vdd: 3.3, kind: "pull-up", iDrive: 3e-3, vDriven: 0.4, cBus: 200e-12, riseTime: 300e-9, riseDef: "30-70" }));
  // I²C: t_r = 0.8473·R·C (30 % → 70 %).
  assert.ok(rel(i2c.result.rMax!, 300e-9 / (Math.log(0.7 / 0.3) * 200e-12)) < 1e-3, String(i2c.result.rMax));
});

test("a calculator proposal on a real circuit: preview, confirm (apply), re-solve, undo restores the circuit", () => {
  let doc = templateById("led-resistor")!.build();
  const r1 = doc.parts.find((p) => p.ref === "R1")!;
  doc = setParam(doc, r1.id, "resistance", 47).doc;
  const vs = Number(doc.parts.find((p) => p.kind === "vsource")!.params.voltage ?? 5);
  const calc = ok(ledResistor({ vs, vf: 2, iF: 0.01, target: { doc, part: r1.id } }));
  assert.ok(calc.proposed);
  const pv = previewChange(doc, calc.proposed);
  assert.ok(pv.effects.length >= 1);
  assert.deepEqual(doc.parts.find((p) => p.id === r1.id)!.params.resistance, 47); // preview did not modify
  const applied = applyChange(doc, calc.proposed);
  assert.ok(applied.ok, applied.message);
  let h = historyOf(doc);
  h = push(h, applied.doc);
  const dc = solveDc(h.present);
  assert.ok(dc.ok);
  const iLed = Math.abs(dc.ok ? dc.parts.find((p) => p.kind === "led")!.i! : NaN);
  assert.ok(iLed > 0.005 && iLed <= 0.0125, String(iLed));
  h = undo(h);
  assert.deepEqual(h.present, doc);
});
