// Cycle 3 numerical verification: the reference cases of the completion directive, run on the SAME example circuits
// and settings the Simulate workspace opens (templates), the transient one through the worker's handler. Each test
// reports its measured error with t.diagnostic (visible in `node --test` output) and asserts the documented tolerance.
//
//   RC low-pass 1 kΩ / 1 µF     f_c = 1/(2πRC) = 159.154943 Hz; |H(f_c)| = −10·log10 2 = −3.010300 dB; ∠H(f_c) = −45°
//                                tolerance 1e-9 relative (complex MNA is exact for a linear circuit up to rounding)
//   RC charging 5 V, τ = 1 ms    V_C(1 ms) = 5(1 − e^−1) = 3.160603 V; V_C(5 ms) = 5(1 − e^−5) = 4.966310 V
//                                tolerance 1e-5 relative (trapezoidal, h = 1 µs = τ/1000: global error ≈ (h²/12)·T·|x‴|)
//   series RLC 10 mH / 1 µF      f_0 = 1/(2π√(LC)) = 1591.549431 Hz; peak located by a parabolic fit to the sampled
//                                log sweep: tolerance 1e-4 relative (set by the 100-points-per-decade grid)
//   −3 dB crossing               the RC low-pass −3 dB frequency found from the template's own 50-points-per-decade
//                                sweep (what the UI marker shows): 1e-3 relative (interpolation between samples)

import assert from "node:assert/strict";
import { test } from "node:test";

import { acTemplateById } from "../circuit/templates-ac.ts";
import { tranTemplateById } from "../circuit/templates-tran.ts";
import { bode, findCrossing, findPeak, magnitudeDb, phaseDeg, solveAc, transfer, type AcOk } from "../sim/ac.ts";
import { handleTranRequest, type TranMessage } from "../sim/tran-run.ts";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);

test("RC low-pass 1 kΩ / 1 µF: f_c, −3.0103 dB and −45° at f_c", (t) => {
  const tpl = acTemplateById("ac-rc-lowpass")!;
  const doc = tpl.build();
  const fc = 1 / (2 * Math.PI * 1e3 * 1e-6);
  const r = solveAc(doc, { ...tpl.analysis, sweep: { kind: "point", start: fc, stop: fc, points: 1 } }) as AcOk;
  assert.equal(r.ok, true);
  const H = transfer(r, tpl.plot.out, "0")![0];
  const db = magnitudeDb(H);
  const ph = phaseDeg(H);
  t.diagnostic(`fc = ${fc.toFixed(6)} Hz; |H| = ${db.toFixed(7)} dB (err ${(db + 10 * Math.log10(2)).toExponential(2)} dB); phase = ${ph.toFixed(7)}° (err ${(ph + 45).toExponential(2)}°)`);
  assert.ok(Math.abs(fc - 159.154943) < 1e-6);
  assert.ok(rel(db, -10 * Math.log10(2)) < 1e-9);
  assert.ok(rel(ph, -45) < 1e-9);

  // The marker the UI shows: the −3 dB crossing of the template's own sweep.
  const full = solveAc(doc, tpl.analysis) as AcOk;
  const b = bode(full, tpl.plot.out)!;
  const f3 = findCrossing(b.f, b.magDb, -10 * Math.log10(2))!;
  t.diagnostic(`−3 dB crossing from the 50/decade sweep: ${f3.toFixed(4)} Hz (rel err ${rel(f3, fc).toExponential(2)})`);
  assert.ok(rel(f3, fc) < 1e-3);
});

test("RC charging 5 V, τ = 1 ms (through the worker handler): V_C(1 ms) = 3.1606 V, V_C(5 ms) = 4.9663 V", (t) => {
  const tpl = tranTemplateById("tran-rc-charge")!;
  const msgs: TranMessage[] = [];
  handleTranRequest({ type: "run", id: 1, doc: tpl.build(), config: tpl.analysis, budgetMs: 60_000 }, (m) => msgs.push(m));
  const d = msgs.at(-1)!;
  assert.equal(d.type, "done");
  const r = (d as Extract<TranMessage, { type: "done" }>).result;
  assert.equal(r.complete, true);
  const at = (s: number) => r.voltages.VC[Math.round(s / tpl.analysis.tStep)];
  const e1 = 5 * (1 - Math.exp(-1));
  const e5 = 5 * (1 - Math.exp(-5));
  t.diagnostic(`VC(1 ms) = ${at(1e-3).toFixed(7)} V vs ${e1.toFixed(7)} (rel ${rel(at(1e-3), e1).toExponential(2)}); VC(5 ms) = ${at(5e-3).toFixed(7)} V vs ${e5.toFixed(7)} (rel ${rel(at(5e-3), e5).toExponential(2)})`);
  assert.ok(Math.abs(e1 - 3.1606) < 1e-4 && Math.abs(e5 - 4.9663) < 1e-4);
  assert.ok(rel(at(1e-3), e1) < 1e-5);
  assert.ok(rel(at(5e-3), e5) < 1e-5);
});

test("series RLC 10 mH / 1 µF: resonance 1591.55 Hz", (t) => {
  const tpl = acTemplateById("ac-series-rlc")!;
  const r = solveAc(tpl.build(), tpl.analysis) as AcOk;
  assert.equal(r.ok, true);
  const b = bode(r, tpl.plot.out)!;
  const pk = findPeak(b.f, b.magDb)!;
  const f0 = 1 / (2 * Math.PI * Math.sqrt(10e-3 * 1e-6));
  t.diagnostic(`f0 = ${f0.toFixed(4)} Hz; peak found at ${pk.f.toFixed(4)} Hz (rel err ${rel(pk.f, f0).toExponential(2)}), ${pk.magDb.toFixed(5)} dB`);
  assert.ok(Math.abs(f0 - 1591.55) < 0.01);
  assert.ok(rel(pk.f, f0) < 1e-4);
  // At exactly f0 the reactances cancel: the output across R is the input (0 dB, 0°).
  const at0 = solveAc(tpl.build(), { ...tpl.analysis, sweep: { kind: "point", start: f0, stop: f0, points: 1 } }) as AcOk;
  const H = transfer(at0, tpl.plot.out, "0")![0];
  t.diagnostic(`at f0: ${magnitudeDb(H).toExponential(2)} dB, ${phaseDeg(H).toExponential(2)}°`);
  assert.ok(Math.abs(magnitudeDb(H)) < 1e-9 && Math.abs(phaseDeg(H)) < 1e-7);
});
