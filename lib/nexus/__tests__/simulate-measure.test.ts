import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { AC_TEMPLATES } from "../circuit/templates-ac.ts";
import { TRAN_TEMPLATES } from "../circuit/templates-tran.ts";
import { bode, findCrossings, findPeak, solveAc } from "../sim/ac.ts";
import { bodeCsv, decadeTicks, measureTrace, minMaxEnvelope, risingCrossings } from "../sim/measure.ts";
import { solveTransient, toSampledSignal } from "../sim/transient.ts";

const close = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, msg ?? `${a} vs ${b} (±${tol})`);

describe("measureTrace", () => {
  const dt = 1e-6;
  const sine = Float64Array.from({ length: 5000 }, (_, i) => 0.5 + 2 * Math.sin(2 * Math.PI * 1000 * i * dt));

  test("offset sine: amplitude statistics and frequency", () => {
    const m = measureTrace(sine, dt)!;
    close(m.vmax, 2.5, 1e-4);
    close(m.vmin, -1.5, 1e-4);
    close(m.vpp, 4, 2e-4);
    close(m.vpk, 2.5, 1e-4);
    close(m.vavg, 0.5, 1e-3);
    close(m.vrms, Math.sqrt(0.25 + 2), 1e-3);
    assert.ok(m.frequency !== null);
    close(m.frequency!, 1000, 0.5);
    assert.equal(m.cycles >= 3, true);
  });

  test("square wave period", () => {
    const sq = Float64Array.from({ length: 10000 }, (_, i) => ((i * dt * 2500) % 1 < 0.5 ? 5 : 0));
    const m = measureTrace(sq, dt)!;
    close(m.period!, 400e-6, 2e-6);
    close(m.vavg, 2.5, 0.01);
  });

  test("monotonic exponential has no period", () => {
    const ex = Float64Array.from({ length: 5000 }, (_, i) => 5 * (1 - Math.exp(-i * dt / 1e-3)));
    const m = measureTrace(ex, dt)!;
    assert.equal(m.period, null);
    assert.equal(m.frequency, null);
  });

  test("window and empty input", () => {
    assert.equal(measureTrace(new Float64Array(0), dt), null);
    const m = measureTrace(sine, dt, 0, 250)!;
    assert.equal(m.n, 250);
    assert.equal(m.period, null); // a quarter cycle
  });

  test("hysteresis ignores chatter near the level", () => {
    const x = [0, 1, 0.99, 1.01, 0.99, 1.01, 2, 0, 2];
    assert.equal(risingCrossings(x, 1, 0.1).length, 2);
  });
});

describe("display helpers", () => {
  test("minMaxEnvelope keeps extremes per bucket", () => {
    const x = Float64Array.from({ length: 100 }, (_, i) => (i === 37 ? 9 : i === 62 ? -9 : 0));
    const e = minMaxEnvelope(x, 0, 100, 4);
    assert.equal(e.max[1], 9);
    assert.equal(e.min[2], -9);
    assert.equal(e.max[0], 0);
  });

  test("decadeTicks", () => {
    assert.deepEqual(decadeTicks(1, 100e3).map((v) => Math.round(Math.log10(v))), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(decadeTicks(15, 2000).map((v) => Math.round(Math.log10(v))), [1, 2, 3, 4]);
    assert.deepEqual(decadeTicks(0, 10), []);
  });

  test("bodeCsv header and rows", () => {
    const csv = bodeCsv([10, 100], [0, -3.0103], [-0.5, -45], "VOUT");
    const lines = csv.split("\r\n");
    assert.equal(lines[0], "frequency (Hz),|VOUT| (dB),phase VOUT (deg)");
    assert.equal(lines[2], "100,-3.0103,-45");
    assert.equal(lines.length, 4);
  });
});

describe("simulate workspace end to end", () => {
  test("RC low-pass template: −3 dB marker at 159.15 Hz", () => {
    const t = AC_TEMPLATES.find((x) => x.id === "ac-rc-lowpass")!;
    const r = solveAc(t.build(), t.analysis);
    const b = bode(r, t.plot.out, t.plot.ref ?? "0")!;
    const pk = findPeak(b.f, b.magDb)!;
    const fc = findCrossings(b.f, b.magDb, pk.magDb - 3.0103);
    assert.equal(fc.length, 1);
    close(fc[0], 1 / (2 * Math.PI * 1e3 * 1e-6), 0.05);
  });

  test("RC charging template: 3.16 V at 1 ms on VC", () => {
    const t = TRAN_TEMPLATES.find((x) => x.id === "tran-rc-charge")!;
    const r = solveTransient(t.build(), t.analysis);
    assert.equal(r.complete, true);
    const s = toSampledSignal(r, "VC")!;
    close(s.samples[Math.round(1e-3 * s.fs)], 5 * (1 - Math.exp(-1)), 1e-3);
    const m = measureTrace(s.samples, 1 / s.fs)!;
    assert.equal(m.period, null);
  });
});
