// AC (phasor) analysis validation against closed-form transfer functions.
//
// Tolerances:
//   linear circuits at a given frequency      relative 1e-9 against the closed-form phasor (complex modulus of the error)
//   |H| at an exact analysis point            ±1e-3 dB (achieved ~1e-12); phase ±1e-3° (achieved ~1e-12)
//   −3 dB crossing from a 50/decade log sweep within 0.01 % of the analytic corner (quadratic interpolation)
//   resonance peak from a 100/decade sweep    within 0.1 % of 1/(2π√(LC)) (parabola in 1/|H|² vs log f)
//   Q from the two −3 dB crossings            within 0.1 %
//   diode small-signal conductance            relative 1e-6 against (I + Is)/(n·Vt) at the DC operating point

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { schEndPos } from "../circuit/edit.ts";
import { holeById } from "../circuit/board.ts";
import { erc } from "../circuit/erc.ts";
import { type CircuitDoc } from "../circuit/model.ts";
import { bbPinPos, buildNetlist, ratsnest } from "../circuit/nets.ts";
import { DIODE_MODELS, VT_27C } from "../circuit/parts.ts";
import { AC_TEMPLATES } from "../circuit/templates-ac.ts";
import {
  bode,
  currentSeries,
  findCrossing,
  findCrossings,
  findPeak,
  impedance,
  magnitudeDb,
  phaseDeg,
  solveAc,
  sweepFrequencies,
  transfer,
  unwrapPhaseDeg,
  voltageSeries,
  type AcConfig,
  type AcOk,
  type AcResult,
} from "../sim/ac.ts";
import { cabs, cadd, cclose, cdiv, cmatrix, cmul, cvector, cx, solveComplexDense, type Complex } from "../sim/complex.ts";
import { solveDc } from "../sim/dc.ts";
import { circuit } from "./circuit-helpers.ts";

const ok = (r: AcResult): AcOk => {
  assert.equal(r.ok, true, r.ok ? "" : r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "));
  return r as AcOk;
};
const codes = (r: AcResult) => r.diagnostics.map((d) => d.code);
const noValues = (r: AcResult) => {
  assert.equal(r.ok, false);
  assert.equal("points" in r, false, "a failed analysis carries no values");
};
const point = (f: number, stimulus: AcConfig["stimulus"] = [{ sourceRef: "V1", magnitude: 1 }]): AcConfig => ({ sweep: { kind: "point", start: f, stop: f, points: 1 }, stimulus });
const logSweep = (start: number, stop: number, ppd: number, stimulus: AcConfig["stimulus"] = [{ sourceRef: "V1", magnitude: 1 }]): AcConfig => ({ sweep: { kind: "log", start, stop, points: ppd }, stimulus });
const close = (a: number, b: number, rel: number) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b));
const assertC = (got: Complex, want: Complex, msg = "", rel = 1e-9) => assert.ok(cclose(got, want, rel, 1e-15), `${msg} got ${got.re}+j${got.im}, want ${want.re}+j${want.im}`);
const j = (x: number) => cx(0, x);
const DB3 = -10 * Math.log10(2); // −3.0103 dB

const R = 1000;
const C = 1e-6;
const FC = 1 / (2 * Math.PI * R * C); // 159.1549 Hz

function rcLowPass(r = R, c = C) {
  return circuit()
    .add("V1", "vsource", { voltage: 0 })
    .add("R1", "resistor", { resistance: r })
    .add("C1", "capacitor", { capacitance: c })
    .add("NO", "label", { name: "VOUT" })
    .w("V1.pos", "R1.1")
    .w("R1.2", "C1.1", "NO.net")
    .w("C1.2", "V1.neg")
    .gnd("V1.neg");
}

function seriesRlc() {
  return circuit()
    .add("V1", "vsource", { voltage: 0 })
    .add("L1", "inductor", { inductance: 0.01 })
    .add("C1", "capacitor", { capacitance: 1e-6 })
    .add("R1", "resistor", { resistance: 10 })
    .add("NO", "label", { name: "VOUT" })
    .w("V1.pos", "L1.1")
    .w("L1.2", "C1.1")
    .w("C1.2", "R1.1", "NO.net")
    .w("R1.2", "V1.neg")
    .gnd("V1.neg");
}

describe("complex dense LU", () => {
  test("solves a complex system and detects singularity", () => {
    const A = cmatrix(3);
    const vals: Complex[][] = [
      [cx(2, 1), cx(0, -1), cx(1, 0)],
      [cx(0, 0), cx(1e-3, 0), cx(3, -2)],
      [cx(1, 1), cx(0, 0), cx(0, 4)],
    ];
    vals.forEach((r, i) => r.forEach((z, k) => ((A.re[i][k] = z.re), (A.im[i][k] = z.im))));
    const xTrue = [cx(1, -2), cx(0.5, 3), cx(-1, 0.25)];
    const b = cvector(3);
    for (let i = 0; i < 3; i++) {
      let s = cx(0);
      for (let k = 0; k < 3; k++) s = cadd(s, cmul(vals[i][k], xTrue[k]));
      b.re[i] = s.re;
      b.im[i] = s.im;
    }
    const s = solveComplexDense(A, b);
    assert.ok(s.ok);
    for (let i = 0; i < 3; i++) assertC(cx(s.x.re[i], s.x.im[i]), xTrue[i], `x${i}`, 1e-12);
    const S = cmatrix(2);
    S.re[0][0] = 1;
    S.im[0][1] = 2;
    S.re[1][0] = 2;
    S.im[1][1] = 4; // row 2 = 2 × row 1
    assert.equal(solveComplexDense(S, cvector(2)).ok, false);
    assert.ok(cclose(cdiv(cx(1, 1), cx(0, 2)), cx(0.5, -0.5)));
  });
});

describe("sweeps and validation", () => {
  test("log sweep: SPICE DEC point count and constant ratio", () => {
    const s = sweepFrequencies({ kind: "log", start: 1, stop: 1e6, points: 10 });
    assert.ok(s.ok);
    assert.equal(s.f.length, 61);
    assert.equal(s.f[0], 1);
    assert.equal(s.f[60], 1e6);
    for (let i = 1; i < s.f.length; i++) assert.ok(close(s.f[i] / s.f[i - 1], Math.pow(10, 0.1), 1e-12));
    // Not a whole number of steps: the last point stays at or below stop.
    const t = sweepFrequencies({ kind: "log", start: 10, stop: 500, points: 5 });
    assert.ok(t.ok);
    assert.equal(t.f.length, Math.floor(Math.log10(50) * 5) + 1);
    assert.ok(t.f[t.f.length - 1] <= 500);
    const r = ok(solveAc(rcLowPass().doc, logSweep(1, 1e6, 10)));
    assert.equal(r.frequencies.length, 61);
    assert.equal(r.points.length, 61);
  });

  test("lin and point sweeps", () => {
    const s = sweepFrequencies({ kind: "lin", start: 100, stop: 1000, points: 10 });
    assert.ok(s.ok);
    assert.deepEqual([...s.f], [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
    const p = sweepFrequencies({ kind: "point", start: 50, stop: 0, points: 0 });
    assert.ok(p.ok);
    assert.deepEqual([...p.f], [50]);
  });

  test("invalid sweeps are diagnostics, never numbers", () => {
    const d = rcLowPass().doc;
    const bad: AcConfig["sweep"][] = [
      { kind: "log", start: 1000, stop: 10, points: 10 }, // start ≥ stop
      { kind: "log", start: 0, stop: 10, points: 10 }, // f ≤ 0
      { kind: "lin", start: -5, stop: 10, points: 10 },
      { kind: "lin", start: 1, stop: 10, points: 1 }, // too few
      { kind: "lin", start: 1, stop: 10, points: 2.5 }, // not an integer
      { kind: "lin", start: 1, stop: 10, points: 5000 }, // above the 2000-point cap
      { kind: "log", start: 1e-3, stop: 1e9, points: 200 }, // 2401 points
      { kind: "log", start: 1, stop: 10, points: 0 },
      { kind: "point", start: Number.NaN, stop: 0, points: 1 },
      { kind: "point", start: 1e13, stop: 0, points: 1 }, // above the frequency limit
      { kind: "bogus" as "lin", start: 1, stop: 10, points: 10 },
    ];
    for (const sweep of bad) {
      const r = solveAc(d, { sweep, stimulus: [{ sourceRef: "V1", magnitude: 1 }] });
      noValues(r);
      assert.ok(codes(r).includes("E-AC-SWEEP"), JSON.stringify(sweep));
    }
  });

  test("stimulus and probe errors", () => {
    const d = rcLowPass().doc;
    const sw = { kind: "point", start: 100, stop: 100, points: 1 } as const;
    let r = solveAc(d, { sweep: sw, stimulus: [] });
    noValues(r);
    assert.ok(codes(r).includes("E-AC-NOSTIM"));
    r = solveAc(d, { sweep: sw, stimulus: [{ sourceRef: "V9", magnitude: 1 }] });
    noValues(r);
    assert.ok(codes(r).includes("E-AC-STIM"));
    r = solveAc(d, { sweep: sw, stimulus: [{ sourceRef: "R1", magnitude: 1 }] });
    noValues(r);
    assert.match(r.diagnostics[0].message, /not a voltage or current source/);
    r = solveAc(d, { sweep: sw, stimulus: [{ sourceRef: "V1", magnitude: Number.POSITIVE_INFINITY }] });
    noValues(r);
    r = solveAc(d, { sweep: sw, stimulus: [{ sourceRef: "V1", magnitude: 1 }], outputs: [{ kind: "v", net: "NOPE" }] });
    noValues(r);
    assert.ok(codes(r).includes("E-AC-PROBE"));
    // A valid probe set: a voltage and a current.
    const g = ok(solveAc(d, { sweep: sw, stimulus: [{ sourceRef: "V1", magnitude: 1 }], outputs: [{ kind: "v", net: "VOUT" }, { kind: "i", part: "C1" }] }));
    const H = cdiv(cx(1), cx(1, 2 * Math.PI * 100 * R * C));
    assertC(g.probes[0].values[0]!, H, "V(VOUT)");
    assertC(g.probes[1].values[0]!, cmul(j(2 * Math.PI * 100 * C), H), "I(C1) = jωC·VOUT");
    assert.equal(g.probes[1].label, "I(C1)");
  });
});

describe("first-order filters", () => {
  test("RC low-pass 1 kΩ / 1 µF: corner, −3 dB, −45°, −20.04 dB a decade up, the whole curve", () => {
    const d = rcLowPass().doc;
    // The corner from a sweep.
    const r = ok(solveAc(d, logSweep(1, 100e3, 50)));
    const b = bode(r, "VOUT")!;
    const fc = findCrossing(b.f, b.magDb, DB3)!;
    assert.ok(close(fc, 159.15494309, 1e-4), `fc = ${fc}`);
    assert.ok(close(fc, FC, 1e-6), "in fact within 1 ppm");
    // Every point against H = 1/(1 + jωRC).
    const h = transfer(r, "VOUT")!;
    r.frequencies.forEach((f, i) => assertC(h[i], cdiv(cx(1), cx(1, 2 * Math.PI * f * R * C)), `H(${f})`));
    assert.ok(r.stats.maxResidual < 1e-12);
    // Exactly at fc.
    const p = ok(solveAc(d, point(FC)));
    const hc = transfer(p, "VOUT")![0];
    assert.ok(Math.abs(magnitudeDb(hc) - -3.0103) < 1e-3, `|H(fc)| = ${magnitudeDb(hc)} dB`);
    assert.ok(Math.abs(magnitudeDb(hc) - DB3) < 1e-9);
    assert.ok(Math.abs(phaseDeg(hc) - -45) < 1e-3, `phase = ${phaseDeg(hc)}`);
    // A decade above: −10·log10(101) = −20.043 dB.
    const t = transfer(ok(solveAc(d, point(10 * FC))), "VOUT")![0];
    assert.ok(Math.abs(magnitudeDb(t) - -20.0432) < 1e-3, `${magnitudeDb(t)}`);
    assert.ok(Math.abs(magnitudeDb(t) - -10 * Math.log10(101)) < 1e-9);
    // The capacitor current and the source current agree (series circuit).
    const iC = currentSeries(p, "C1")![0]!;
    const iV = currentSeries(p, "V1")![0]!;
    assertC(iV, cx(-iC.re, -iC.im), "source branch current is −I(C1)");
  });

  test("RC high-pass: +45° and −3 dB at fc", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 0 })
      .add("C1", "capacitor", { capacitance: C })
      .add("R1", "resistor", { resistance: R })
      .add("NO", "label", { name: "VOUT" })
      .w("V1.pos", "C1.1")
      .w("C1.2", "R1.1", "NO.net")
      .w("R1.2", "V1.neg")
      .gnd("V1.neg");
    const h = transfer(ok(solveAc(c.doc, point(FC))), "VOUT")![0];
    assert.ok(Math.abs(phaseDeg(h) - 45) < 1e-3, `${phaseDeg(h)}`);
    assert.ok(Math.abs(magnitudeDb(h) - DB3) < 1e-9);
    const r = ok(solveAc(c.doc, logSweep(1, 100e3, 50)));
    const b = bode(r, "VOUT")!;
    assert.ok(close(findCrossing(b.f, b.magDb, DB3)!, FC, 1e-4));
    r.frequencies.forEach((f, i) => {
      const x = cx(0, 2 * Math.PI * f * R * C);
      assertC(transfer(r, "VOUT")![i], cdiv(x, cadd(cx(1), x)));
    });
  });

  test("RL low-pass 100 Ω / 10 mH: corner at R/(2πL)", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 0 })
      .add("L1", "inductor", { inductance: 0.01 })
      .add("R1", "resistor", { resistance: 100 })
      .add("NO", "label", { name: "VOUT" })
      .w("V1.pos", "L1.1")
      .w("L1.2", "R1.1", "NO.net")
      .w("R1.2", "V1.neg")
      .gnd("V1.neg");
    const fc = 100 / (2 * Math.PI * 0.01); // 1591.55 Hz
    const r = ok(solveAc(c.doc, logSweep(10, 1e6, 50)));
    const b = bode(r, "VOUT")!;
    assert.ok(close(findCrossing(b.f, b.magDb, DB3)!, fc, 1e-4));
    const h = transfer(ok(solveAc(c.doc, point(fc))), "VOUT")![0];
    assert.ok(Math.abs(phaseDeg(h) - -45) < 1e-3);
    r.frequencies.forEach((f, i) => assertC(transfer(r, "VOUT")![i], cdiv(cx(100), cx(100, 2 * Math.PI * f * 0.01))));
  });

  test("impedance seen by the source of the RC at fc is R(1 − j)", () => {
    const z = impedance(ok(solveAc(rcLowPass().doc, point(FC))), "V1")![0];
    assertC(z, cx(R, -R), "Z(fc)");
    // An inductor straight across the source: no DC-style conflict in AC, Z = jωL.
    const c = circuit().add("V1", "vsource", { voltage: 0 }).add("L1", "inductor", { inductance: 0.01 }).w("V1.pos", "L1.1").w("L1.2", "V1.neg").gnd("V1.neg");
    const zl = impedance(ok(solveAc(c.doc, point(1000))), "V1")![0];
    assertC(zl, j(2 * Math.PI * 1000 * 0.01), "Z = jωL");
  });
});

describe("second-order resonance", () => {
  const f0 = 1 / (2 * Math.PI * Math.sqrt(0.01 * 1e-6)); // 1591.549 Hz
  const Q = (1 / 10) * Math.sqrt(0.01 / 1e-6); // 10

  test("series RLC: f₀ from the peak, |H| = 1 and 0° at f₀, Q from the −3 dB bandwidth", () => {
    const d = seriesRlc().doc;
    const r = ok(solveAc(d, logSweep(10, 100e3, 100)));
    const b = bode(r, "VOUT")!;
    const pk = findPeak(b.f, b.magDb)!;
    assert.equal(pk.atEdge, false);
    assert.ok(close(pk.f, 1591.55, 1e-3), `peak ${pk.f}`);
    assert.ok(close(pk.f, f0, 1e-5), "in fact within 10 ppm");
    const p = ok(solveAc(d, point(f0)));
    const h = transfer(p, "VOUT")![0];
    assert.ok(Math.abs(cabs(h) - 1) < 1e-9, `|H(f0)| = ${cabs(h)}`);
    assert.ok(Math.abs(phaseDeg(h)) < 1e-6, `phase ${phaseDeg(h)}`);
    // Band edges and Q.
    const edges = findCrossings(b.f, b.magDb, DB3);
    assert.equal(edges.length, 2);
    const k = 1 / (2 * Q);
    assert.ok(close(edges[0], f0 * (Math.sqrt(1 + k * k) - k), 1e-4));
    assert.ok(close(edges[1], f0 * (Math.sqrt(1 + k * k) + k), 1e-4));
    const qMeasured = pk.f / (edges[1] - edges[0]);
    assert.ok(close(qMeasured, Q, 1e-3), `Q = ${qMeasured}`);
    // The whole curve against R / (R + j(ωL − 1/(ωC))).
    r.frequencies.forEach((f, i) => {
      const w = 2 * Math.PI * f;
      assertC(transfer(r, "VOUT")![i], cdiv(cx(10), cx(10, w * 0.01 - 1 / (w * 1e-6))));
    });
    // Phase runs from +90° to −90° without wrapping.
    assert.ok(b.phaseDeg[0] > 89 && b.phaseDeg[b.phaseDeg.length - 1] < -89);
  });

  test("parallel tank through 1 kΩ: peak at f₀ where the tank is open", () => {
    const t = AC_TEMPLATES.find((x) => x.id === "ac-parallel-tank")!;
    const r = ok(solveAc(t.build(), t.analysis));
    const b = bode(r, "VOUT")!;
    assert.ok(close(findPeak(b.f, b.magDb)!.f, f0, 1e-3));
    const h = transfer(ok(solveAc(t.build(), point(f0))), "VOUT")![0];
    assert.ok(Math.abs(cabs(h) - 1) < 1e-9 && Math.abs(phaseDeg(h)) < 1e-6);
    const edges = findCrossings(b.f, b.magDb, DB3);
    assert.ok(close(f0 / (edges[1] - edges[0]), 1000 * Math.sqrt(1e-6 / 0.01), 1e-3), "Q = R·√(C/L) = 10");
  });

  test("three-section RC ladder: phase unwraps past −180°", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 0 })
      .add("R1", "resistor", { resistance: 1000 })
      .add("C1", "capacitor", { capacitance: 1e-6 })
      .add("R2", "resistor", { resistance: 1000 })
      .add("C2", "capacitor", { capacitance: 1e-6 })
      .add("R3", "resistor", { resistance: 1000 })
      .add("C3", "capacitor", { capacitance: 1e-6 })
      .add("NO", "label", { name: "VOUT" })
      .w("V1.pos", "R1.1")
      .w("R1.2", "C1.1", "R2.1")
      .w("R2.2", "C2.1", "R3.1")
      .w("R3.2", "C3.1", "NO.net")
      .w("C1.2", "C2.2", "C3.2", "V1.neg")
      .gnd("V1.neg");
    const r = ok(solveAc(c.doc, logSweep(1, 1e6, 20)));
    const b = bode(r, "VOUT")!;
    for (let i = 1; i < b.phaseDeg.length; i++) assert.ok(b.phaseDeg[i] < b.phaseDeg[i - 1] + 1e-9, "monotonic");
    assert.ok(b.phaseDeg[b.phaseDeg.length - 1] < -260, `${b.phaseDeg[b.phaseDeg.length - 1]}`);
    assert.deepEqual(unwrapPhaseDeg([170, -170, -150, 160]), [170, 190, 210, 160]);
    // −180° crossing of the RC ladder: ωRC = √6.
    const i180 = b.phaseDeg.findIndex((p) => p < -180);
    assert.ok(b.f[i180 - 1] < Math.sqrt(6) / (2 * Math.PI * 1e-3) && b.f[i180] > Math.sqrt(6) / (2 * Math.PI * 1e-3));
  });
});

describe("sources, superposition and small-signal devices", () => {
  test("two AC sources: the response is the sum of each alone; single-input helpers refuse", () => {
    const make = () =>
      circuit()
        .add("V1", "vsource", { voltage: 5 })
        .add("I1", "isource", { current: 0.002 })
        .add("R1", "resistor", { resistance: 1000 })
        .add("R2", "resistor", { resistance: 2200 })
        .add("C1", "capacitor", { capacitance: 100e-9 })
        .add("NO", "label", { name: "VOUT" })
        .w("V1.pos", "R1.1")
        .w("R1.2", "R2.1", "C1.1", "I1.out", "NO.net")
        .w("R2.2", "C1.2", "I1.in", "V1.neg")
        .gnd("V1.neg");
    const d = make().doc;
    const sw = { kind: "log", start: 10, stop: 100e3, points: 5 } as const;
    const va = { sourceRef: "V1", magnitude: 1, phaseDeg: 30 };
    const ib = { sourceRef: "I1", magnitude: 1e-3, phaseDeg: 90 };
    const both = ok(solveAc(d, { sweep: sw, stimulus: [va, ib] }));
    const a = ok(solveAc(d, { sweep: sw, stimulus: [va] }));
    const b = ok(solveAc(d, { sweep: sw, stimulus: [ib] }));
    const vb = voltageSeries(both, "VOUT")!;
    const vsum = voltageSeries(a, "VOUT")!.map((z, i) => cadd(z!, voltageSeries(b, "VOUT")![i]!));
    vb.forEach((z, i) => assertC(z!, vsum[i], `VOUT at ${both.frequencies[i]} Hz`, 1e-12));
    // Closed form: VOUT = (V/R1 + I) / (1/R1 + 1/R2 + jωC).
    both.frequencies.forEach((f, i) => {
      const y = cx(1 / 1000 + 1 / 2200, 2 * Math.PI * f * 100e-9);
      const src = cadd(cdiv(both.sources[0].phasor, cx(1000)), both.sources[1].phasor);
      assertC(vb[i]!, cdiv(src, y), `closed form ${f}`);
    });
    assert.equal(transfer(both, "VOUT"), null, "H is undefined with two inputs");
    assert.equal(impedance(both, "V1"), null);
    // I1 alone: a transimpedance, and the driving-point impedance of the network.
    const zt = transfer(b, "VOUT", "0", "I1")!;
    const zi = impedance(b, "I1")!;
    b.frequencies.forEach((f, i) => {
      const z = cdiv(cx(1), cx(1 / 1000 + 1 / 2200, 2 * Math.PI * f * 100e-9));
      assertC(zt[i], z);
      assertC(zi[i], z);
    });
  });

  test("diode linearised at its DC operating point: g_d = (I + Is)/(n·Vt)", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 5 })
      .add("R1", "resistor", { resistance: 1000 })
      .add("D1", "diode", { model: "1n4148" })
      .add("NO", "label", { name: "VOUT" })
      .w("V1.pos", "R1.1")
      .w("R1.2", "D1.anode", "NO.net")
      .w("D1.cathode", "V1.neg")
      .gnd("V1.neg");
    const dc = solveDc(c.doc);
    assert.ok(dc.ok);
    const r = ok(solveAc(c.doc, logSweep(10, 1e6, 2)));
    const m = DIODE_MODELS["1n4148"];
    const ss = r.smallSignal.find((x) => x.ref === "D1")!;
    const op = dc.parts.find((p) => p.ref === "D1")!;
    assert.ok(close(ss.idc, op.i!, 1e-12) && close(ss.vd, op.v!, 1e-12));
    assert.ok(close(ss.vj, op.v! - op.i! * m.rs, 1e-12));
    const nVt = m.n * VT_27C;
    assert.ok(close(ss.gd, (op.i! + m.is) / nVt, 1e-6), `gd ${ss.gd} vs ${(op.i! + m.is) / nVt}`);
    // Small-signal divider: VOUT/VIN = (rd + rs)/(R + rd + rs), the same at every frequency (no junction capacitance).
    const want = (ss.rd + m.rs) / (1000 + ss.rd + m.rs);
    for (const h of transfer(r, "VOUT")!) assertC(h, cx(want), "diode divider");
    // An LED is linearised the same way.
    const led = circuit()
      .add("V1", "vsource", { voltage: 5 })
      .add("R1", "resistor", { resistance: 330 })
      .add("D1", "led", { colour: "red" })
      .add("NO", "label", { name: "VOUT" })
      .w("V1.pos", "R1.1")
      .w("R1.2", "D1.anode", "NO.net")
      .w("D1.cathode", "V1.neg")
      .gnd("V1.neg");
    const rl = ok(solveAc(led.doc, point(1000)));
    const sl = rl.smallSignal[0];
    assertC(transfer(rl, "VOUT")![0], cx((sl.rd + sl.rs) / (330 + sl.rd + sl.rs)));
  });

  test("no DC operating point for a diode: E-AC-OP; a linear circuit needs none", () => {
    // 1 mA DC into a node that reaches the diode only through C1: no DC solution (E-ICUT at DC), so no bias for D1.
    const make = (kind: "diode" | "resistor") =>
      circuit()
        .add("I1", "isource", { current: 0.001 })
        .add("C1", "capacitor", { capacitance: 1e-6 })
        .add("X1", kind)
        .add("R1", "resistor", { resistance: 1000 })
        .w("I1.out", "C1.1")
        .w("C1.2", kind === "diode" ? "X1.anode" : "X1.1", "R1.1")
        .w(kind === "diode" ? "X1.cathode" : "X1.2", "R1.2", "I1.in")
        .gnd("I1.in");
    const stim = [{ sourceRef: "I1", magnitude: 1e-3 }];
    const sw = { kind: "point", start: 1000, stop: 1000, points: 1 } as const;
    const d = solveAc(make("diode").doc, { sweep: sw, stimulus: stim });
    noValues(d);
    assert.ok(codes(d).includes("E-AC-OP"));
    assert.equal(solveDc(make("resistor").doc).ok, false, "no DC solution either way");
    const lin = ok(solveAc(make("resistor").doc, { sweep: sw, stimulus: stim }));
    assertC(impedance(lin, "I1")![0], cadd(cdiv(cx(1), cx(0, 2 * Math.PI * 1000 * 1e-6)), cx(500)), "Z = 1/(jωC) + 1k∥1k");
  });

  test("pot and switches: pot is two resistors, an open switch passes nothing", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 0 })
      .add("P1", "pot", { resistance: 10000, position: 0.3 })
      .add("S1", "switch", { closed: true })
      .add("NO", "label", { name: "VOUT" })
      .w("V1.pos", "S1.1")
      .w("S1.2", "P1.3")
      .w("P1.w", "NO.net")
      .w("P1.1", "V1.neg")
      .gnd("V1.neg");
    const r = ok(solveAc(c.doc, point(1000)));
    assertC(transfer(r, "VOUT")![0], cx(0.3), "wiper at 0.3 from pin 1 (ground)");
    const s = c.doc.parts.find((p) => p.ref === "S1")!;
    const open = { ...c.doc, parts: c.doc.parts.map((p) => (p.id === s.id ? { ...p, params: { ...p.params, closed: false } } : p)) };
    const ro = ok(solveAc(open, point(1000)));
    assertC(transfer(ro, "VOUT")![0], cx(0), "open switch: no signal");
    assert.deepEqual(ro.points[0].parts.find((p) => p.ref === "S1")!.i, cx(0));
  });
});

describe("diagnostics (same semantics as DC)", () => {
  test("unsupported part: E-UNSUPPORTED and no values", () => {
    // Transistors have an AC model since the Cycle 3 completion pass; the 555 timer has none.
    const c = rcLowPass().add("Q1", "npn").add("U1", "ne555");
    const r = solveAc(c.doc, point(100));
    noValues(r);
    const d = r.diagnostics.find((x) => x.code === "E-UNSUPPORTED")!;
    assert.ok(d);
    assert.match(d.message, /U1.*no AC/);
    assert.deepEqual([...d.parts], [c.id("U1")]);
  });

  test("no ground: E-NOGND and no values", () => {
    const c = circuit().add("V1", "vsource", { voltage: 0 }).add("R1", "resistor").add("C1", "capacitor").w("V1.pos", "R1.1").w("R1.2", "C1.1").w("C1.2", "V1.neg");
    const r = solveAc(c.doc, point(100));
    noValues(r);
    assert.ok(codes(r).includes("E-NOGND"));
    noValues(solveAc(circuit().doc, point(100)));
    assert.deepEqual(codes(solveAc(circuit().doc, point(100))), ["E-EMPTY"]);
  });

  test("invalid part parameter: E-PARAM", () => {
    const c = rcLowPass(R, -1e-6);
    const r = solveAc(c.doc, point(100));
    noValues(r);
    assert.ok(codes(r).includes("E-PARAM"));
  });

  test("floating island: W-FLOAT with null values, the rest solved", () => {
    const c = rcLowPass().add("R9", "resistor").add("R8", "resistor").w("R9.2", "R8.1");
    const r = ok(solveAc(c.doc, point(FC)));
    assert.ok(codes(r).includes("W-FLOAT"));
    const pt = r.points[0];
    assert.equal(pt.parts.find((p) => p.ref === "R9")!.v, null);
    assert.ok(Math.abs(magnitudeDb(transfer(r, "VOUT")![0]) - DB3) < 1e-9);
  });

  test("AC current into a node with no path back: E-ICUT", () => {
    const c = circuit()
      .add("I1", "isource", { current: 0 })
      .add("S1", "switch", { closed: false })
      .add("R1", "resistor")
      .w("I1.out", "S1.1")
      .w("S1.2", "R1.1")
      .w("R1.2", "I1.in")
      .gnd("I1.in");
    const r = solveAc(c.doc, { sweep: { kind: "point", start: 100, stop: 100, points: 1 }, stimulus: [{ sourceRef: "I1", magnitude: 1e-3 }] });
    noValues(r);
    assert.ok(codes(r).includes("E-ICUT"));
  });

  test("voltage-source loops: contradictory AC values and undetermined currents", () => {
    const c = circuit().add("V1", "vsource", { voltage: 5 }).add("V2", "vsource", { voltage: 5 }).add("R1", "resistor").w("V1.pos", "V2.pos", "R1.1").w("V1.neg", "V2.neg", "R1.2").gnd("V1.neg");
    const conflict = solveAc(c.doc, point(100));
    noValues(conflict);
    assert.ok(codes(conflict).includes("E-VCONFLICT"), "V1 = 1 V AC, V2 = 0 V AC in parallel");
    const both = solveAc(c.doc, { ...point(100), stimulus: [{ sourceRef: "V1", magnitude: 1 }, { sourceRef: "V2", magnitude: 1 }] });
    noValues(both);
    assert.ok(codes(both).includes("E-VLOOP"));
  });

  test("ideal LC tank driven only by a current source at exact resonance: E-SINGULAR, no values", () => {
    const f0 = 1 / (2 * Math.PI * Math.sqrt(0.01 * 1e-6));
    const c = circuit().add("I1", "isource", { current: 0 }).add("L1", "inductor", { inductance: 0.01 }).add("C1", "capacitor", { capacitance: 1e-6 }).w("I1.out", "L1.1", "C1.1").w("I1.in", "L1.2", "C1.2").gnd("I1.in");
    const stim = [{ sourceRef: "I1", magnitude: 1e-3 }];
    const r = solveAc(c.doc, { sweep: { kind: "point", start: f0, stop: f0, points: 1 }, stimulus: stim });
    noValues(r);
    assert.ok(codes(r).includes("E-SINGULAR"));
    assert.match(r.diagnostics[0].message, /1591\.55 Hz/);
    // Off resonance it is an ordinary impedance.
    const off = ok(solveAc(c.doc, { sweep: { kind: "point", start: 1000, stop: 1000, points: 1 }, stimulus: stim }));
    const w = 2 * Math.PI * 1000;
    assertC(impedance(off, "I1")![0], cdiv(cx(1), cx(0, w * 1e-6 - 1 / (w * 0.01))));
  });
});

describe("AC templates", () => {
  const posOf = (doc: CircuitDoc) => (e: Parameters<typeof schEndPos>[1]): [number, number] | null => {
    if (e.t === "hole") {
      const h = holeById(e.hole);
      return h ? [h.x, h.y] : null;
    }
    if (e.t === "pin") {
      const p = doc.parts.find((x) => x.id === e.part);
      return p ? bbPinPos(p, e.pin) : null;
    }
    return null;
  };
  const f0 = 1 / (2 * Math.PI * Math.sqrt(0.01 * 1e-6));
  const feature: Record<string, (fq: number[], db: number[]) => void> = {
    "ac-rc-lowpass": (fq, db) => assert.ok(close(findCrossing(fq, db, DB3)!, FC, 1e-4)),
    "ac-rc-highpass": (fq, db) => assert.ok(close(findCrossing(fq, db, DB3)!, FC, 1e-4)),
    "ac-rl-lowpass": (fq, db) => assert.ok(close(findCrossing(fq, db, DB3)!, 100 / (2 * Math.PI * 0.01), 1e-4)),
    "ac-series-rlc": (fq, db) => assert.ok(close(findPeak(fq, db)!.f, f0, 1e-3)),
    "ac-parallel-tank": (fq, db) => assert.ok(close(findPeak(fq, db)!.f, f0, 1e-3)),
  };

  test("five templates with unique ids", () => {
    assert.equal(AC_TEMPLATES.length, 5);
    assert.equal(new Set(AC_TEMPLATES.map((t) => t.id)).size, 5);
  });

  test("every template: both views agree (no ratsnest), ERC clean, DC solves, AC solves with no errors, analytic feature", () => {
    for (const t of AC_TEMPLATES) {
      const d = t.build();
      assert.equal(ratsnest(d, "sch", (e) => schEndPos(d, e)).length, 0, `${t.id} schematic ratsnest`);
      assert.equal(ratsnest(d, "bb", posOf(d)).length, 0, `${t.id} breadboard ratsnest`);
      assert.deepEqual(erc(d).filter((x) => x.severity !== "info").map((x) => x.message), [], t.id);
      assert.ok(solveDc(d).ok, `${t.id} DC`);
      const names = buildNetlist(d).nets.map((n) => n.name);
      assert.ok(names.includes("VIN") && names.includes(t.plot.out), `${t.id} nets ${names}`);
      const r = solveAc(d, t.analysis);
      assert.deepEqual(r.diagnostics.filter((x) => x.severity === "error"), [], t.id);
      const ac = ok(r);
      assert.ok(ac.diagnostics.length === 0, `${t.id}: ${ac.diagnostics.map((x) => x.message)}`);
      const b = bode(ac, t.plot.out, t.plot.ref)!;
      assert.ok(b && b.f.length > 100);
      assert.ok(b.magDb.every(Number.isFinite) && b.phaseDeg.every(Number.isFinite));
      feature[t.id](b.f, b.magDb);
    }
  });

  test("breadboard-only and schematic-only wiring give the same nets", () => {
    for (const t of AC_TEMPLATES) {
      const full = t.build();
      const sig = (d: CircuitDoc) =>
        buildNetlist(d)
          .nets.map((n) => n.pins.map((p) => `${d.parts.find((x) => x.id === p.part)!.ref}.${p.pin}`).filter((s) => !s.startsWith("GND") && !s.startsWith("NL")).sort().join(","))
          .filter(Boolean)
          .sort()
          .join(" | ");
      assert.equal(sig({ ...full, links: full.links.filter((l) => !l.sch) }), sig({ ...full, links: full.links.filter((l) => l.sch) }), t.id);
    }
  });
});
