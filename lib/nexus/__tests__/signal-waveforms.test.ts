import { test } from "node:test";
import assert from "node:assert/strict";

import { properties, sample, valueAt, type WaveformDef } from "../signal/waveforms.ts";
import { measureAll, measureDuty, measurePeriod, measurePhase, stats } from "../signal/measure.ts";

const def = (p: Partial<WaveformDef>): WaveformDef => ({ shape: "sine", frequency: 1000, amplitude: 1, phaseDeg: 0, offset: 0, duty: 0.5, ...p });
const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b}, got ${a} (tol ${tol})`);

test("1 kHz, 2 V peak sine at 100 kHz: frequency within 0.1 %, Vpp = 4 V", () => {
  const x = sample(def({ amplitude: 2 }), 100e3, 2000);
  const m = measureAll(x, 100e3);
  assert.ok(m.frequency.valid);
  near(m.frequency.value, 1000, 1, "frequency");
  near(m.period.value, 1e-3, 1e-6, "period");
  near(m.vpp.value, 4, 1e-3, "Vpp");
  near(m.vpk.value, 2, 1e-3, "Vpk");
  near(m.vavg.value, 0, 1e-9, "Vavg");
  assert.equal(m.basis, "integer-periods");
});

test("valueAt: amplitude is peak, phase in degrees advances, offset adds", () => {
  const d = def({ amplitude: 3, offset: 1, phaseDeg: 90 });
  near(valueAt(d, 0), 4, 1e-12); // sin(90°) = 1 → 1 + 3
  near(valueAt(def({ shape: "square", amplitude: 2 }), 0.0001), 2, 0);
  near(valueAt(def({ shape: "square", amplitude: 2 }), 0.0006), -2, 0);
  near(valueAt(def({ shape: "triangle" }), 0.00025), 1, 1e-12);
  near(valueAt(def({ shape: "sawtooth" }), 0), 0, 1e-12);
});

test("RMS: sine A/√2, square A, triangle A/√3, sawtooth A/√3 (measured and analytic)", () => {
  const fs = 1e6;
  const A = 2.5;
  const cases: Array<[WaveformDef["shape"], number]> = [
    ["sine", A / Math.SQRT2],
    ["square", A],
    ["triangle", A / Math.sqrt(3)],
    ["sawtooth", A / Math.sqrt(3)],
  ];
  for (const [shape, expected] of cases) {
    const d = def({ shape, amplitude: A });
    near(properties(d).vrms, expected, 1e-12, `${shape} analytic`);
    const m = measureAll(sample(d, fs, 10_500), fs);
    near(m.vrms.value, expected, expected * 2e-3, `${shape} measured`);
  }
});

test("RMS with DC offset: Vrms = √(Vac_rms² + Vdc²)", () => {
  const d = def({ amplitude: 2, offset: 1.5 });
  const p = properties(d);
  near(p.vrms, Math.sqrt(2 + 2.25), 1e-12);
  near(p.vpk, 3.5, 1e-12);
  const m = measureAll(sample(d, 100e3, 1000), 100e3);
  near(m.vrms.value, p.vrms, 1e-3);
  near(m.vavg.value, 1.5, 1e-3);
  near(m.vmax.value, 3.5, 1e-3);
  const sq = properties(def({ shape: "square", amplitude: 1, offset: 1 }));
  near(sq.vrms, Math.SQRT2, 1e-12);
});

test("25 % pulse: duty measured 0.25, mean and RMS match theory", () => {
  const d = def({ shape: "pulse", duty: 0.25, amplitude: 1 });
  const x = sample(d, 1e6, 10_000, 1.3e-6);
  const duty = measureDuty(x, 1e6);
  assert.ok(duty.valid);
  near(duty.duty, 0.25, 0.002);
  const p = properties(d);
  near(p.vdc, -0.5, 1e-12);
  near(p.vacRms, 2 * Math.sqrt(0.25 * 0.75), 1e-12);
  near(p.vrms, 1, 1e-12); // a ±1 V two-level signal has RMS 1 V
  const m = measureAll(x, 1e6);
  near(m.vavg.value, -0.5, 0.01);
  near(m.frequency.value, 1000, 0.5);
  near(m.duty.value, 0.25, 0.002);
});

test("phase difference of two sines 90° apart (CH2 leads: +90°)", () => {
  const fs = 100e3;
  const a = sample(def({}), fs, 5000);
  const b = sample(def({ phaseDeg: 90 }), fs, 5000);
  const r = measurePhase(a, b, fs);
  assert.ok(r.valid);
  near(r.phaseDeg, 90, 0.1);
  near(measurePhase(b, a, fs).phaseDeg, -90, 0.1);
  near(measurePhase(a, sample(def({ phaseDeg: 180 }), fs, 5000), fs).phaseDeg, 180, 0.1);
});

test("fewer than two crossings → period, frequency and duty invalid", () => {
  const x = sample(def({ frequency: 10 }), 1000, 50); // half a cycle
  const m = measureAll(x, 1000);
  assert.equal(m.frequency.valid, false);
  assert.equal(m.period.valid, false);
  assert.equal(m.duty.valid, false);
  assert.ok(Number.isNaN(m.frequency.value));
  assert.equal(m.basis, "whole-record");
  assert.equal(m.vpp.valid, true);
  const flat = measurePeriod(new Float64Array(100).fill(1), 1000);
  assert.equal(flat.valid, false);
  assert.equal(stats(new Float64Array(0)).n, 0);
});
