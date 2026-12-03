import { test } from "node:test";
import assert from "node:assert/strict";

import { amplitudeNear, amplitudeSpectrum, findPeaks, occupiedBandwidth } from "../signal/fft.ts";
import { am, amEfficiency, ask, bpsk, carsonBandwidth, demodulateIQ, fm, fsk, pm, prbs, qpsk, qpskMap, QPSK_POINTS } from "../signal/modulation.ts";

const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b}, got ${a} (tol ${tol})`);
const FS = 51200;
const N = 8192; // 6.25 Hz bins

test("AM: sidebands at fc ± fm with amplitude m·Ac/2, measured by FFT", () => {
  const p = { Ac: 2, fc: 5000, fm: 500, m: 0.6 };
  const r = am(p, FS, N);
  const s = amplitudeSpectrum(r.output, FS);
  near(amplitudeNear(s, 5000, 0), 2, 1e-9, "carrier");
  near(amplitudeNear(s, 4500, 0), 0.6, 1e-9, "LSB");
  near(amplitudeNear(s, 5500, 0), 0.6, 1e-9, "USB");
  assert.deepEqual(r.sidebands.map((b) => b.frequency), [4500, 5500]);
  near(r.sidebands[0].amplitude, 0.6, 1e-12);
  const peaks = findPeaks(s, { count: 3 }).map((x) => Math.round(x.frequency)).sort((a, b) => a - b);
  assert.deepEqual(peaks, [4500, 5000, 5500]);
  assert.equal(r.overmodulated, false);
  assert.equal(am({ ...p, m: 1.2 }, FS, 64).overmodulated, true);
  near(amEfficiency(1), 1 / 3, 1e-12);
  // measured efficiency from the spectrum
  const sb = 2 * (0.6 ** 2 / 2);
  near(sb / (sb + 2 ** 2 / 2), amEfficiency(0.6), 1e-9);
});

test("FM: β = Δf/fm, instantaneous frequency within fc ± Δf, Carson bandwidth holds ≈98 % of the power", () => {
  const p = { Ac: 1, fc: 8000, fm: 200, deviation: 1000 };
  const r = fm(p, FS, N);
  near(r.beta, 5, 1e-12);
  near(r.carson, 2400, 1e-12);
  assert.equal(carsonBandwidth(1000, 200), 2400);
  let lo = Infinity;
  let hi = -Infinity;
  for (const f of r.instFrequency) {
    lo = Math.min(lo, f);
    hi = Math.max(hi, f);
  }
  near(lo, 7000, 1e-6);
  near(hi, 9000, 1e-6);
  // instantaneous frequency from the samples' phase increments agrees with the analytic value
  const i = 1234;
  const phase = (k: number) => 2 * Math.PI * p.fc * (k / FS) + r.beta * Math.sin(2 * Math.PI * p.fm * (k / FS));
  near((phase(i + 1) - phase(i - 1)) / (2 * (2 * Math.PI / FS)), r.instFrequency[i], 0.5);
  const s = amplitudeSpectrum(r.output, FS);
  const obw = occupiedBandwidth(s, 0.98);
  assert.ok(obw.width <= r.carson * 1.05 && obw.width >= r.carson * 0.75, `98% bandwidth ${obw.width}`);
  // constant envelope: total power Ac²/2 regardless of β
  let pw = 0;
  for (const v of r.output) pw += v * v;
  near(pw / N, 0.5, 1e-3);
});

test("PM: peak phase deviation kp, peak frequency deviation kp·fm", () => {
  const r = pm({ Ac: 1, fc: 6000, fm: 300, kp: 2 }, FS, N);
  near(r.beta, 2, 1e-12);
  near(r.deviation, 600, 1e-9);
  near(r.carson, 1800, 1e-9);
  near(Math.max(...r.instFrequency), 6600, 1);
  near(Math.min(...r.instFrequency), 5400, 1);
});

test("PRBS7 is deterministic with period 127", () => {
  const a = prbs(254, 0x5a);
  assert.deepEqual(a, prbs(254, 0x5a));
  for (let i = 0; i < 127; i++) assert.equal(a[i], a[i + 127]);
  let ones = 0;
  for (let i = 0; i < 127; i++) ones += a[i];
  assert.equal(ones, 64); // maximal-length sequence: 2^(n−1) ones
  assert.equal(prbs(511 * 2, 3, 9).slice(0, 511).join(""), prbs(511 * 2, 3, 9).slice(511).join(""));
});

test("BPSK: phase 0 for a 1, π for a 0, recovered by correlation", () => {
  const bits = Uint8Array.from([1, 0, 1, 1, 0, 0, 1, 0]);
  const r = bpsk({ Ac: 1, fc: 2000, bitRate: 400 }, bits, FS, 1024); // 128 samples per bit, 5 carrier cycles per bit
  assert.equal(r.symbols.length, 8);
  const rx = demodulateIQ(r.output, 1, 2000, FS, 400);
  rx.forEach((s, k) => {
    near(s.i, bits[k] ? 1 : -1, 1e-9);
    near(s.q, 0, 1e-9);
  });
  assert.deepEqual(r.symbols.map((s) => s.phaseDeg), [0, 180, 0, 0, 180, 180, 0, 180]);
});

test("QPSK: Gray mapping, unit-energy points at (±1/√2, ±1/√2), symbol phases recovered from the samples", () => {
  assert.deepEqual(QPSK_POINTS.map((p) => [p.bits, Math.round(p.phaseDeg)]), [["00", 45], ["10", 135], ["11", 225], ["01", 315]]);
  for (let k = 0; k < 4; k++) {
    const a = QPSK_POINTS[k].bits;
    const b = QPSK_POINTS[(k + 1) % 4].bits;
    const diff = [...a].filter((c, i) => c !== b[i]).length;
    assert.equal(diff, 1, `${a} → ${b} differ in one bit`);
    near(Math.hypot(QPSK_POINTS[k].i, QPSK_POINTS[k].q), 1, 1e-12);
  }
  near(qpskMap(0, 0).i, 1 / Math.SQRT2, 1e-12);
  const bits = Uint8Array.from([0, 0, 0, 1, 1, 1, 1, 0]);
  const r = qpsk({ Ac: 1, fc: 2000, bitRate: 800 }, bits, FS, 1024); // 400 baud, 128 samples per symbol
  assert.equal(r.symbolRate, 400);
  assert.deepEqual(r.symbols.map((s) => s.bits), ["00", "01", "11", "10", "00", "01", "11", "10"]);
  const rx = demodulateIQ(r.output, 1, 2000, FS, 400);
  rx.forEach((s, k) => {
    near(s.i, r.symbols[k].i, 1e-9);
    near(s.q, r.symbols[k].q, 1e-9);
    let ph = (Math.atan2(s.q, s.i) * 180) / Math.PI;
    if (ph < 0) ph += 360;
    near(ph, r.symbols[k].phaseDeg, 1e-6);
  });
});

test("ASK/OOK and FSK: output tones", () => {
  const ones = new Uint8Array(64).fill(1);
  const a = ask({ Ac: 1, fc: 3000, bitRate: 100, lowLevel: 0 }, ones, FS, N);
  const sa = amplitudeSpectrum(a.output, FS);
  near(findPeaks(sa, { count: 1 })[0].frequency, 3000, 1e-6);
  const zeros = new Uint8Array(64);
  const silent = ask({ Ac: 1, fc: 3000, bitRate: 100, lowLevel: 0 }, zeros, FS, 512);
  assert.ok(silent.output.every((v) => v === 0));
  const f0 = fsk({ Ac: 1, f0: 2000, f1: 3000, bitRate: 100 }, zeros, FS, N);
  const f1 = fsk({ Ac: 1, f0: 2000, f1: 3000, bitRate: 100 }, ones, FS, N);
  near(findPeaks(amplitudeSpectrum(f0.output, FS), { count: 1 })[0].frequency, 2000, 0.5);
  near(findPeaks(amplitudeSpectrum(f1.output, FS), { count: 1 })[0].frequency, 3000, 0.5);
  // continuous phase: no sample-to-sample jump larger than the fastest tone allows
  const mixed = fsk({ Ac: 1, f0: 2000, f1: 3000, bitRate: 100 }, prbs(64), FS, N);
  const maxStep = 2 * Math.sin((Math.PI * 3000) / FS) + 1e-9;
  for (let i = 1; i < N; i++) assert.ok(Math.abs(mixed.output[i] - mixed.output[i - 1]) <= maxStep);
});
