import { test } from "node:test";
import assert from "node:assert/strict";

import {
  firFilter,
  firLowPass,
  frequencyResponse,
  gaussianNoise,
  linearPhaseDelay,
  measuredSqnr,
  movingAverage,
  movingAverageResponse,
  movingAverageTaps,
  quantize,
  quantizeValue,
  quantStep,
  sampleFunction,
  sincReconstruct,
  superpose,
  theoreticalSqnr,
  zeroOrderHold,
} from "../signal/dsp.ts";
import { amplitudeSpectrum, findPeaks } from "../signal/fft.ts";

const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b}, got ${a} (tol ${tol})`);

test("quantization: SQNR of a full-scale sine ≈ 6.02N + 1.76 dB (N = 8, within 1 dB)", () => {
  const fs = 48000;
  const x = sampleFunction((t) => Math.sin(2 * Math.PI * 997 * t), fs, 48000);
  for (const bits of [8, 10, 12]) {
    const q = quantize(x, { bits, fullScale: 1, mode: "mid-rise" });
    const sqnr = measuredSqnr(x, q);
    near(sqnr, theoreticalSqnr(bits), 1, `N=${bits}`);
  }
  near(theoreticalSqnr(8), 49.92, 1e-9);
});

test("quantizer levels: mid-rise has no zero level, mid-tread does; clipping; error ≤ Δ/2", () => {
  const qr = { bits: 3, fullScale: 1, mode: "mid-rise" as const };
  const qt = { bits: 3, fullScale: 1, mode: "mid-tread" as const };
  near(quantStep(qr), 0.25, 1e-12);
  near(quantizeValue(0.01, qr), 0.125, 1e-12);
  near(quantizeValue(-0.01, qr), -0.125, 1e-12);
  near(quantizeValue(0.01, qt), 0, 1e-12);
  near(quantizeValue(5, qr), 0.875, 1e-12);
  near(quantizeValue(-5, qt), -1, 1e-12);
  for (let v = -0.99; v < 0.87; v += 0.013) assert.ok(Math.abs(quantizeValue(v, qr) - v) <= 0.125 + 1e-12);
});

test("moving average: DC gain 1, null at fs/M, |H| formula matches the taps", () => {
  const fs = 1000;
  const M = 8;
  near(movingAverageResponse(0, M, fs), 1, 1e-12);
  near(movingAverageResponse(fs / M, M, fs), 0, 1e-12);
  near(movingAverageResponse((2 * fs) / M, M, fs), 0, 1e-12);
  const h = movingAverageTaps(M);
  for (const f of [13, 77, 200, 333]) near(frequencyResponse(h, fs, f).mag, movingAverageResponse(f, M, fs), 1e-12);
  const dc = movingAverage(new Float64Array(100).fill(2.5), M);
  near(dc[99], 2.5, 1e-12);
  const tone = movingAverage(sampleFunction((t) => Math.sin(2 * Math.PI * (fs / M) * t), fs, 400), M);
  for (let i = M; i < 400; i++) near(tone[i], 0, 1e-9);
});

test("FIR low-pass (Blackman): DC gain 1, linear phase, > 40 dB attenuation well into the stopband", () => {
  const fs = 8000;
  const h = firLowPass(101, 1000, fs, "blackman");
  let sum = 0;
  for (const v of h) sum += v;
  near(sum, 1, 1e-12);
  near(frequencyResponse(h, fs, 0).mag, 1, 1e-12);
  for (let i = 0; i < h.length; i++) near(h[i], h[h.length - 1 - i], 1e-15);
  assert.equal(linearPhaseDelay(101), 50);
  near(frequencyResponse(h, fs, 1000).db, -6, 0.6); // windowed-sinc: −6 dB at the cutoff
  for (const f of [1600, 2000, 3000, 3900]) assert.ok(frequencyResponse(h, fs, f).db < -40, `${f} Hz: ${frequencyResponse(h, fs, f).db}`);
  assert.ok(frequencyResponse(h, fs, 2000).db < -70);
  near(frequencyResponse(h, fs, 400).mag, 1, 1e-3);
  // filtering: a 300 Hz + 2500 Hz mix keeps the 300 Hz tone (delayed by 50 samples), removes 2500 Hz
  const x = superpose([{ frequency: 300, amplitude: 1, phaseDeg: 0 }, { frequency: 2500, amplitude: 1, phaseDeg: 0 }], fs, 2000);
  const y = firFilter(x, h);
  const ref = superpose([{ frequency: 300, amplitude: 1, phaseDeg: 0 }], fs, 2000, -50 / fs);
  for (let i = 200; i < 2000; i++) near(y[i], ref[i], 2e-3);
});

test("superposition: the FFT of a sum shows each component at its amplitude", () => {
  const fs = 8192;
  const comps = [
    { frequency: 200, amplitude: 1, phaseDeg: 0 },
    { frequency: 650, amplitude: 0.5, phaseDeg: 30 },
    { frequency: 1300, amplitude: 0.25, phaseDeg: -45 },
  ];
  const s = amplitudeSpectrum(superpose(comps, fs, 8192), fs);
  for (const c of comps) near(s.mag[c.frequency], c.amplitude, 1e-9);
  const peaks = findPeaks(s, { count: 5 });
  assert.equal(peaks.length, 3);
  assert.deepEqual(peaks.map((p) => p.bin).sort((a, b) => a - b), [200, 650, 1300]);
});

test("reconstruction: sinc interpolation recovers an in-band sine inside the record; ZOH holds", () => {
  const fs = 1000;
  const f = 70;
  const x = sampleFunction((t) => Math.sin(2 * Math.PI * f * t), fs, 400);
  for (const t of [0.1503, 0.2, 0.2177, 0.25]) near(sincReconstruct(x, fs, 0, t), Math.sin(2 * Math.PI * f * t), 0.02);
  near(sincReconstruct(x, fs, 0, 0.123), x[123], 1e-12);
  near(zeroOrderHold(x, fs, 0, 0.1239), x[123], 0);
});

test("seeded noise is deterministic with the requested sigma", () => {
  const a = gaussianNoise(20000, 0.3, 7);
  const b = gaussianNoise(20000, 0.3, 7);
  assert.deepEqual(a, b);
  let s = 0;
  let s2 = 0;
  for (const v of a) {
    s += v;
    s2 += v * v;
  }
  near(s / a.length, 0, 0.01);
  near(Math.sqrt(s2 / a.length), 0.3, 0.01);
  assert.notDeepEqual(gaussianNoise(10, 1, 8), gaussianNoise(10, 1, 7));
});
