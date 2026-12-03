import { test } from "node:test";
import assert from "node:assert/strict";

import { amplitudeSpectrum, coherentGain, dbv, fft, findPeaks, nextPow2, windowCoefficients } from "../signal/fft.ts";
import { aliasFrequency, nyquistCheck, sampleFunction } from "../signal/dsp.ts";

const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b}, got ${a} (tol ${tol})`);

test("FFT of a known sequence matches the DFT definition", () => {
  const n = 16;
  const x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1) + (i % 3));
  const re = Float64Array.from(x);
  const im = new Float64Array(n);
  fft(re, im);
  for (let k = 0; k < n; k++) {
    let r = 0;
    let s = 0;
    for (let j = 0; j < n; j++) {
      r += x[j] * Math.cos((-2 * Math.PI * k * j) / n);
      s += x[j] * Math.sin((-2 * Math.PI * k * j) / n);
    }
    near(re[k], r, 1e-9);
    near(im[k], s, 1e-9);
  }
  assert.throws(() => fft(new Float64Array(12), new Float64Array(12)));
  assert.equal(nextPow2(1000), 1024);
  assert.equal(nextPow2(1024), 1024);
});

test("coherent 1 kHz at fs 8192, N 8192 → bin 1000, amplitude A within 1e-9, DC bin = offset", () => {
  const fs = 8192;
  const A = 1.7;
  const x = sampleFunction((t) => 0.4 + A * Math.sin(2 * Math.PI * 1000 * t + 0.3), fs, 8192);
  for (const window of ["rectangular", "hann", "blackman-harris"] as const) {
    const s = amplitudeSpectrum(x, fs, { window });
    assert.equal(s.binHz, 1);
    near(s.mag[1000], A, 1e-9, `${window} amplitude`);
    near(s.mag[0], 0.4, 1e-9, `${window} DC`);
    const p = findPeaks(s, { count: 1 })[0];
    assert.equal(p.bin, 1000);
    near(p.frequency, 1000, 1e-6);
  }
  const rect = amplitudeSpectrum(x, fs);
  near(rect.mag[999], 0, 1e-9);
  near(rect.mag[1001], 0, 1e-9);
});

test("non-coherent tone: interpolated frequency within 0.5 bin, leakage visible", () => {
  const fs = 8192;
  const N = 1024; // bin = 8 Hz
  const f = 1003.3;
  const x = sampleFunction((t) => Math.sin(2 * Math.PI * f * t), fs, N);
  for (const window of ["rectangular", "hann", "hamming", "blackman-harris"] as const) {
    const s = amplitudeSpectrum(x, fs, { window });
    const p = findPeaks(s, { count: 1 })[0];
    assert.ok(Math.abs(p.frequency - f) < 0.5 * s.binHz, `${window}: ${p.frequency}`);
  }
  const rect = amplitudeSpectrum(x, fs);
  assert.ok(rect.mag[140] > 1e-3, "rectangular window leaks far from the tone");
  const bh = amplitudeSpectrum(x, fs, { window: "blackman-harris" });
  assert.ok(bh.mag[140] < 1e-5, "Blackman-Harris suppresses far leakage");
});

test("zero-padding: nfft is the next power of two, amplitude normalised by the real N", () => {
  const fs = 1000;
  const x = sampleFunction((t) => 2 * Math.cos(2 * Math.PI * 125 * t), fs, 800);
  const s = amplitudeSpectrum(x, fs);
  assert.equal(s.nfft, 1024);
  assert.equal(s.n, 800);
  near(s.resolutionHz, 1.25, 1e-12);
  near(s.binHz, 1000 / 1024, 1e-12);
  const p = findPeaks(s, { count: 1 })[0];
  near(p.frequency, 125, 0.5 * s.binHz);
  near(p.amplitude, 2, 0.1);
});

test("FFT linearity and Parseval", () => {
  const n = 256;
  const a = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 0.37) * Math.cos(i * 0.011));
  const b = Float64Array.from({ length: n }, (_, i) => ((i * 7919) % 13) / 13 - 0.5);
  const fa = [Float64Array.from(a), new Float64Array(n)] as const;
  const fb = [Float64Array.from(b), new Float64Array(n)] as const;
  const sum = [Float64Array.from(a, (v, i) => 2 * v - 3 * b[i]), new Float64Array(n)] as const;
  fft(fa[0], fa[1]);
  fft(fb[0], fb[1]);
  fft(sum[0], sum[1]);
  let et = 0;
  let ef = 0;
  for (let k = 0; k < n; k++) {
    near(sum[0][k], 2 * fa[0][k] - 3 * fb[0][k], 1e-9);
    near(sum[1][k], 2 * fa[1][k] - 3 * fb[1][k], 1e-9);
    et += a[k] * a[k];
    ef += fa[0][k] ** 2 + fa[1][k] ** 2;
  }
  near(et, ef / n, 1e-9);
  // inverse round trip
  fft(fa[0], fa[1], true);
  for (let k = 0; k < n; k++) near(fa[0][k] / n, a[k], 1e-12);
});

test("windows: coherent gains and symmetry", () => {
  near(coherentGain(windowCoefficients("rectangular", 64)), 1, 1e-12);
  near(coherentGain(windowCoefficients("hann", 64)), 0.5, 1e-12);
  near(coherentGain(windowCoefficients("hamming", 64)), 0.54, 1e-12);
  near(coherentGain(windowCoefficients("blackman-harris", 64)), 0.35875, 1e-12);
  const w = windowCoefficients("blackman", 31, true);
  for (let i = 0; i < 31; i++) near(w[i], w[30 - i], 1e-12);
  near(dbv(1), 0, 1e-12);
  near(dbv(Math.SQRT2, "rms"), 0, 1e-12);
});

test("sampling & aliasing: 7 kHz at fs 10 kHz → 3 kHz, FFT peak at 3 kHz", () => {
  near(aliasFrequency(7000, 10000), 3000, 1e-9);
  near(aliasFrequency(12000, 10000), 2000, 1e-9);
  near(aliasFrequency(3000, 10000), 3000, 1e-9);
  const fs = 10000;
  const x = sampleFunction((t) => Math.sin(2 * Math.PI * 7000 * t), fs, 1000); // 10 Hz bins
  const s = amplitudeSpectrum(x, fs, { window: "hann" });
  const p = findPeaks(s, { count: 1 })[0];
  near(p.frequency, 3000, s.binHz / 2);
  near(p.amplitude, 1, 0.2);
});

test("Nyquist check", () => {
  const a = nyquistCheck(4000, 10000);
  assert.equal(a.ok, true);
  assert.equal(a.nyquist, 5000);
  assert.equal(nyquistCheck(5000, 10000).ok, false);
  const b = nyquistCheck(7000, 10000);
  assert.equal(b.ok, false);
  near(b.apparent, 3000, 1e-9);
  assert.equal(b.minimumFs, 14000);
});
