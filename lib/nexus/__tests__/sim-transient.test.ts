// Transient solver validation against closed-form solutions.
//
// Tolerances (documented in sim/transient.ts):
//   trapezoidal, h = τ/1000     relative 1e-4 of the analytic value (observed ≈ 2e-7), and second-order convergence
//   backward Euler               equals the exact discrete BE recurrence to 1e-9; its error against the analytic answer
//                                is first order and below the documented bound V·(t/τ)(h/2τ)·e^{−t/τ}
//   RLC (trap, h = 1 µs)         damped frequency and envelope decay rate within 0.5 % of ωd and α
//   KCL between series parts     1e-10 A (the 1e-12 S node shunt carries a few pA); energy balance (source = R heat + ½CV²) 1e-4 relative

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { schEndPos } from "../circuit/edit.ts";
import { holeById } from "../circuit/board.ts";
import { erc } from "../circuit/erc.ts";
import type { CircuitDoc } from "../circuit/model.ts";
import { bbPinPos, buildNetlist, ratsnest } from "../circuit/nets.ts";
import { TRAN_TEMPLATES, tranTemplateById } from "../circuit/templates-tran.ts";
import { solveDc } from "../sim/dc.ts";
import { solveTransient, toSampledSignal, traceCsv, waveformAt, type TranConfig, type TranResult } from "../sim/transient.ts";
import { circuit } from "./circuit-helpers.ts";

const codes = (r: TranResult) => r.diagnostics.map((d) => d.code);
const done = (r: TranResult) => {
  assert.equal(r.complete, true, r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "));
  assert.equal(r.origin, "circuit-simulation");
  return r;
};
/** Index of the output sample at time t (outputs are on the k·tStep grid). */
const at = (r: TranResult, t: number) => {
  const i = Math.round(t / r.config.tStep);
  assert.ok(Math.abs(r.time[i] - t) < r.config.tStep * 1e-6, `no sample at ${t}`);
  return i;
};
const relErr = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);

/** V1 → R1 → (VC) → C1 → ground, with the cap node labelled VC and the input labelled VIN. */
function rc(volts = 5, R = 1000, C = 1e-6) {
  return circuit()
    .add("V1", "vsource", { voltage: volts })
    .add("R1", "resistor", { resistance: R })
    .add("C1", "capacitor", { capacitance: C })
    .add("NL1", "label", { name: "VC" })
    .add("NL2", "label", { name: "VIN" })
    .w("V1.pos", "R1.1")
    .w("R1.2", "C1.1")
    .w("C1.2", "V1.neg")
    .w("C1.1", "NL1.net")
    .w("V1.pos", "NL2.net")
    .gnd("V1.neg");
}
const step5: TranConfig["sources"] = { V1: { kind: "step", v0: 0, v1: 5, tDelay: 0 } };

describe("RC circuits", () => {
  const tau = 1e-3;
  const exact = (t: number) => 5 * (1 - Math.exp(-t / tau));

  test("charging, trapezoidal, h = 1 µs: Vc(τ) = 3.1606 V and Vc(5τ) = 4.9663 V within 1e-4", () => {
    const r = done(solveTransient(rc().doc, { tStop: 5e-3, tStep: 1e-6, method: "trap", initial: "op", sources: step5 }));
    const vc = r.voltages.VC;
    assert.equal(r.time.length, 5001);
    assert.equal(vc[0], 0, "the operating point is taken before the step: C1 starts empty");
    assert.equal(r.voltages.VIN[0], 5, "at t = 0⁺ the source is already at 5 V");
    assert.ok(Math.abs(r.currents.C1[0] - 5e-3) < 1e-12, "i(0⁺) = 5 V / 1 kΩ from the consistent t = 0⁺ solve");
    assert.ok(relErr(vc[at(r, 1e-3)], 3.1606027941) < 1e-4, `Vc(τ) = ${vc[at(r, 1e-3)]}`);
    assert.ok(relErr(vc[at(r, 5e-3)], 4.9663102650) < 1e-4, `Vc(5τ) = ${vc[at(r, 5e-3)]}`);
    let worst = 0;
    for (let i = 1; i < vc.length; i++) worst = Math.max(worst, Math.abs(vc[i] - exact(r.time[i])));
    assert.ok(worst < 1e-5, `max |error| ${worst} V`);
    assert.equal(r.stats.startupSteps, 1, "one BE start-up step, then trapezoidal");
    assert.equal(r.stats.rejected, 0);
  });

  test("trapezoidal is second order: halving h divides the error by ≈ 4", () => {
    const err = (h: number) => {
      const r = done(solveTransient(rc().doc, { tStop: 2e-3, tStep: h, method: "trap", initial: "op", sources: step5 }));
      return Math.abs(r.voltages.VC[at(r, 1e-3)] - exact(1e-3));
    };
    const e1 = err(20e-6);
    const e2 = err(10e-6);
    const ratio = e1 / e2;
    assert.ok(ratio > 3.5 && ratio < 4.5, `error ratio ${ratio}`);
  });

  test("charging, backward Euler: equals the discrete BE recurrence; first-order error within its bound", () => {
    const h = 1e-6;
    const r = done(solveTransient(rc().doc, { tStop: 5e-3, tStep: h, method: "be", initial: "op", sources: step5 }));
    const vc = r.voltages.VC;
    for (const n of [1, 10, 1000, 5000]) {
      const discrete = 5 * (1 - Math.pow(1 + h / tau, -n));
      // 1e-8: the 1e-12 S node shunt shifts the answer by ~1e-9 relative.
      assert.ok(Math.abs(vc[n] - discrete) < 1e-8, `n=${n}: ${vc[n]} vs ${discrete}`);
    }
    // Documented O(h) error at t = τ: ≈ V·(t/τ)(h/2τ)e^{−t/τ} = 9.2e-4 V (2.9e-4 relative).
    const e = exact(1e-3) - vc[1000];
    const bound = 5 * 1 * (h / (2 * tau)) * Math.exp(-1);
    assert.ok(e > 0 && e < 1.05 * bound && e > 0.95 * bound, `BE error ${e} vs ${bound}`);
    assert.ok(relErr(vc[1000], 3.1606027941) < 5e-4);
    assert.equal(r.stats.startupSteps, r.stats.steps);
  });

  test("discharging from a 5 V initial condition: V0·e^{−t/τ}, current −Vc/R", () => {
    const r = done(solveTransient(rc(0).doc, { tStop: 5e-3, tStep: 1e-6, method: "trap", initial: "uic", ic: { C1: 5 } }));
    const vc = r.voltages.VC;
    assert.equal(vc[0], 5);
    for (const t of [0.5e-3, 1e-3, 2e-3, 5e-3]) assert.ok(relErr(vc[at(r, t)], 5 * Math.exp(-t / tau)) < 1e-5, `t=${t}: ${vc[at(r, t)]}`);
    for (const i of [0, 1, 100, 4000]) assert.ok(Math.abs(r.currents.C1[i] + vc[i] / 1000) < 1e-10, "i_C = −Vc/R (to the 1e-12 S shunt's pA)");
  });

  test("energy and KCL: series currents agree; source energy = R heat + ½CV²", () => {
    const r = done(solveTransient(rc().doc, { tStop: 5e-3, tStep: 1e-6, method: "trap", initial: "op", sources: step5 }));
    const { R1, C1, V1 } = r.currents;
    let src = 0;
    let heat = 0;
    for (let i = 0; i < r.time.length; i++) {
      // KCL holds to the 1e-12 S node shunt's current (≤ 5 pA here).
      assert.ok(Math.abs(R1[i] - C1[i]) < 1e-10, "KCL at VC");
      assert.ok(Math.abs(V1[i] + R1[i]) < 1e-10, "KCL at VIN");
      if (i === 0) continue;
      const dt = r.time[i] - r.time[i - 1];
      src += (dt / 2) * (5 * R1[i] + 5 * R1[i - 1]);
      heat += (dt / 2) * (R1[i] ** 2 + R1[i - 1] ** 2) * 1000;
    }
    const vEnd = r.voltages.VC[r.time.length - 1];
    const stored = 0.5 * 1e-6 * vEnd ** 2;
    assert.ok(relErr(heat + stored, src) < 1e-4, `source ${src} J, heat ${heat} J, stored ${stored} J`);
  });

  test("a current source into a capacitor: no DC operating point, but from zero V = I·t/C exactly", () => {
    const c = circuit().add("I1", "isource", { current: 1e-3 }).add("C1", "capacitor", { capacitance: 1e-6 }).add("NL1", "label", { name: "X" }).w("I1.out", "C1.1", "NL1.net").w("C1.2", "I1.in").gnd("I1.in");
    const op = solveTransient(c.doc, { tStop: 1e-3, tStep: 1e-5, method: "trap", initial: "op" });
    assert.ok(codes(op).includes("E-TRAN-OP"));
    assert.equal(op.time.length, 0);
    for (const method of ["be", "trap"] as const) {
      const r = done(solveTransient(c.doc, { tStop: 1e-3, tStep: 1e-5, method, initial: "zero" }));
      assert.ok(Math.abs(r.voltages.X[100] - 1) < 1e-9, `${method}: ${r.voltages.X[100]}`);
    }
  });
});

describe("RL and RLC", () => {
  test("RL current rise: i = V/R·(1 − e^{−tR/L}) within 1e-5", () => {
    const t = tranTemplateById("tran-rl-rise")!;
    const r = done(solveTransient(t.build(), t.analysis));
    const iL = r.currents.L1;
    assert.equal(iL[0], 0);
    assert.ok(Math.abs(r.voltages.VL[0] - 5) < 1e-9, "the full 5 V is across L at t = 0⁺");
    for (const tt of [2e-5, 1e-4, 3e-4, 5e-4]) {
      const want = 0.05 * (1 - Math.exp((-tt * 100) / 0.01));
      assert.ok(relErr(iL[at(r, tt)], want) < 1e-5, `t=${tt}: ${iL[at(r, tt)]} vs ${want}`);
    }
  });

  test("underdamped series RLC: ωd and envelope decay within 0.5 % of analytic", () => {
    const R = 10, L = 0.01, C = 1e-6;
    const alpha = R / (2 * L);
    const wd = Math.sqrt(1 / (L * C) - alpha ** 2);
    const t = tranTemplateById("tran-rlc-step")!;
    const r = done(solveTransient(t.build(), t.analysis));
    const { wdMeas, alphaMeas, peaks } = ringing(r.time, r.voltages.VC, 5);
    assert.ok(relErr(wdMeas, wd) < 0.005, `ωd ${wdMeas} vs ${wd}`);
    assert.ok(relErr(alphaMeas, alpha) < 0.005, `α ${alphaMeas} vs ${alpha}`);
    assert.ok(relErr(peaks[0], 5 * (1 + Math.exp((-alpha * Math.PI) / wd))) < 1e-3, `first peak ${peaks[0]}`);
    // Pointwise against the closed form.
    const vc = (tt: number) => 5 * (1 - Math.exp(-alpha * tt) * (Math.cos(wd * tt) + (alpha / wd) * Math.sin(wd * tt)));
    for (const tt of [1e-4, 1e-3, 5e-3, 1e-2]) assert.ok(Math.abs(r.voltages.VC[at(r, tt)] - vc(tt)) < 1e-3, `t=${tt}`);
  });

  test("backward Euler damps the same RLC numerically (documented): decay rate visibly too high", () => {
    const t = tranTemplateById("tran-rlc-step")!;
    const r = done(solveTransient(t.build(), { ...t.analysis, method: "be" }));
    const { alphaMeas } = ringing(r.time, r.voltages.VC, 5);
    // Extra decay ≈ ω²h/2 = 50 s⁻¹ on top of α = 500 s⁻¹.
    assert.ok(alphaMeas > 500 * 1.05, `α(BE) = ${alphaMeas}`);
  });
});

/** Damped frequency from successive crossings of `level` and decay rate from successive peak excursions. */
function ringing(time: Float64Array, v: Float64Array, level: number) {
  const cross: number[] = [];
  for (let i = 1; i < v.length; i++) {
    const a = v[i - 1] - level;
    const b = v[i] - level;
    if (a !== 0 && Math.sign(a) !== Math.sign(b)) cross.push(time[i - 1] + ((time[i] - time[i - 1]) * a) / (a - b));
  }
  const n = Math.min(cross.length - 1, 12);
  const wdMeas = Math.PI / ((cross[n] - cross[0]) / n);
  // Peak |excursion| in each half cycle, with parabolic interpolation.
  const peaks: number[] = [];
  const ex: number[] = [];
  for (let k = 0; k < n; k++) {
    let best = -1;
    for (let i = 0; i < v.length; i++) if (time[i] > cross[k] && time[i] < cross[k + 1] && (best < 0 || Math.abs(v[i] - level) > Math.abs(v[best] - level))) best = i;
    const [y0, y1, y2] = [v[best - 1], v[best], v[best + 1]];
    const d = (y0 - y2) / (2 * (y0 - 2 * y1 + y2));
    const peak = y1 - ((y0 - y2) * d) / 4;
    peaks.push(peak);
    ex.push(Math.abs(peak - level));
  }
  const halfPeriod = Math.PI / wdMeas;
  const alphaMeas = Math.log(ex[0] / ex[n - 1]) / ((n - 1) * halfPeriod);
  return { wdMeas, alphaMeas, peaks };
}

describe("sources, breakpoints and events", () => {
  test("waveforms follow SPICE semantics, with left/right limits at jumps", () => {
    const p = { kind: "pulse", v1: 0, v2: 5, td: 1, tr: 0.5, tf: 0.5, pw: 2, per: 5 } as const;
    assert.equal(waveformAt(p, 0.5), 0);
    assert.equal(waveformAt(p, 1.25), 2.5);
    assert.equal(waveformAt(p, 2), 5);
    assert.equal(waveformAt(p, 3.75), 2.5, "falling edge 3.5 → 4");
    assert.equal(waveformAt(p, 4.25), 0);
    assert.equal(waveformAt(p, 5), 0);
    assert.equal(waveformAt(p, 6.25), 2.5, "second period");
    const sq = { kind: "pulse", v1: 0, v2: 1, td: 0, tr: 0, tf: 0, pw: 1, per: 2 } as const;
    assert.equal(waveformAt(sq, 2, 0, "left"), 0);
    assert.equal(waveformAt(sq, 2, 0, "right"), 1);
    assert.equal(waveformAt(sq, 3, 0, "left"), 1);
    assert.equal(waveformAt(sq, 3, 0, "right"), 0);
    const st = { kind: "step", v0: 1, v1: 3, tDelay: 2 } as const;
    assert.equal(waveformAt(st, 2, 0, "left"), 1);
    assert.equal(waveformAt(st, 2, 0, "right"), 3);
    assert.equal(waveformAt({ kind: "step", v0: 0, v1: 4, tDelay: 1, tRise: 2 }, 2), 2);
    assert.ok(Math.abs(waveformAt({ kind: "sine", vo: 1, va: 2, freq: 1, td: 0.5, phaseDeg: 90 }, 0.75) - 1) < 1e-12);
    assert.equal(waveformAt({ kind: "sine", vo: 1, va: 2, freq: 1, td: 0.5, phaseDeg: 90 }, 0.1), 3, "before td: vo + va·sin(phase)");
    const pwl = { kind: "pwl", points: [[0, 0], [1, 2], [1, 5], [3, 1]] } as const;
    assert.equal(waveformAt(pwl, 0.5), 1);
    assert.equal(waveformAt(pwl, 1, 0, "left"), 2);
    assert.equal(waveformAt(pwl, 1, 0, "right"), 5);
    assert.equal(waveformAt(pwl, 9), 1);
    assert.equal(waveformAt({ kind: "dc" }, 3, 7), 7);
  });

  test("pulse corners off the output grid are hit exactly, and the response matches the analytic RC", () => {
    const td = 13.7e-6, pw = 200e-6, per = 1e-3, tau = 1e-4;
    const r = done(
      solveTransient(rc(5, 1000, 1e-7).doc, {
        tStop: 1.5e-3,
        tStep: 2e-6,
        method: "trap",
        initial: "op",
        sources: { V1: { kind: "pulse", v1: 0, v2: 5, td, tr: 0, tf: 0, pw, per } },
      }),
    );
    for (const c of [td, td + pw, td + per, td + per + pw]) assert.ok(r.breakpoints.some((b) => Math.abs(b - c) < 1e-18), `corner ${c} not hit`);
    const vEnd = 5 * (1 - Math.exp(-pw / tau));
    const want = (t: number) => (t < td ? 0 : t < td + pw ? 5 * (1 - Math.exp(-(t - td) / tau)) : t < td + per ? vEnd * Math.exp(-(t - td - pw) / tau) : NaN);
    let worst = 0;
    for (let i = 0; i < r.time.length; i++) if (r.time[i] < td + per) worst = Math.max(worst, Math.abs(r.voltages.VC[i] - want(r.time[i])));
    assert.ok(worst < 2e-3, `max |error| ${worst} V (corners between grid points)`);
    // The input itself is exactly the waveform at every output point.
    for (let i = 0; i < r.time.length; i++) assert.equal(r.voltages.VIN[i], waveformAt({ kind: "pulse", v1: 0, v2: 5, td, tr: 0, tf: 0, pw, per }, r.time[i], 0, "right", 2e-15));
  });

  test("a switch event changes the response at the event time", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 5 })
      .add("S1", "switch", { closed: false })
      .add("R1", "resistor", { resistance: 1000 })
      .add("C1", "capacitor", { capacitance: 1e-6 })
      .add("NL1", "label", { name: "VC" })
      .w("V1.pos", "S1.1")
      .w("S1.2", "R1.1")
      .w("R1.2", "C1.1", "NL1.net")
      .w("C1.2", "V1.neg")
      .gnd("V1.neg");
    const tOn = 1.0005e-3; // between output points
    const r = done(solveTransient(c.doc, { tStop: 4e-3, tStep: 1e-6, method: "trap", initial: "op", switchEvents: [{ ref: "S1", t: tOn, closed: true }, { ref: "S1", t: 3e-3, closed: false }] }));
    const vc = r.voltages.VC;
    assert.ok(r.breakpoints.includes(tOn));
    for (let i = 0; i < r.time.length; i++) {
      const t = r.time[i];
      if (t <= tOn) assert.ok(Math.abs(vc[i]) < 1e-9, "nothing happens before the switch closes");
      else if (t <= 3e-3) assert.ok(Math.abs(vc[i] - 5 * (1 - Math.exp(-(t - tOn) / 1e-3))) < 1e-5, `t=${t}`);
    }
    const held = vc[at(r, 3e-3)];
    assert.ok(Math.abs(vc[at(r, 4e-3)] - held) < 1e-6, "opening the switch holds the capacitor voltage");
    assert.equal(r.currents.S1[at(r, 3.5e-3)], 0);
  });

  test("impulsive events: an interrupted inductor is reported and does not ring; a flyback LED carries its current on", () => {
    const build = (flyback: boolean) => {
      const c = circuit()
        .add("V1", "vsource", { voltage: 5 })
        .add("S1", "switch", { closed: true })
        .add("R1", "resistor", { resistance: 100 })
        .add("L1", "inductor", { inductance: 0.01 })
        .add("NL1", "label", { name: "X" })
        .w("V1.pos", "S1.1")
        .w("S1.2", "R1.1")
        .w("R1.2", "L1.1", "NL1.net")
        .w("L1.2", "V1.neg")
        .gnd("V1.neg");
      if (flyback) c.add("D1", "led", { colour: "red" }).w("D1.anode", "V1.neg").w("D1.cathode", "L1.1");
      return c.doc;
    };
    const cfg: TranConfig = { tStop: 2e-3, tStep: 1e-6, method: "trap", initial: "op", switchEvents: [{ ref: "S1", t: 1e-3, closed: false }] };
    const bare = done(solveTransient(build(false), cfg));
    assert.ok(codes(bare).includes("W-TRAN-HUGEV"));
    for (let i = at(bare, 1.1e-3); i < bare.time.length; i++) assert.ok(Math.abs(bare.voltages.X[i]) < 1e-3, `trapezoidal ringing at ${bare.time[i]}: ${bare.voltages.X[i]}`);
    const fly = done(solveTransient(build(true), cfg));
    assert.ok(!codes(fly).includes("W-TRAN-HUGEV"));
    const k = at(fly, 1e-3);
    assert.ok(Math.abs(fly.currents.L1[k] - 0.05) < 1e-6, "inductor current is continuous across the event");
    assert.ok(Math.abs(fly.currents.D1[k + 1] - fly.currents.L1[k + 1]) < 1e-9, "…and now flows through the LED");
    assert.ok(fly.voltages.X[k + 1] < -1.5 && fly.voltages.X[k + 1] > -3, `clamped to one LED drop: ${fly.voltages.X[k + 1]}`);
    assert.ok(fly.currents.L1[fly.time.length - 1] < 0.05 && fly.currents.L1[fly.time.length - 1] >= 0);
  });

  test("closing a switch across a charged capacitor is an impulse: reported, and the capacitor empties at once", () => {
    const c = circuit()
      .add("C1", "capacitor", { capacitance: 1e-6 })
      .add("R1", "resistor", { resistance: 1000 })
      .add("S1", "switch", { closed: false })
      .add("NL1", "label", { name: "VC" })
      .w("C1.1", "R1.1", "S1.1", "NL1.net")
      .w("C1.2", "R1.2", "S1.2")
      .gnd("C1.2");
    const r = done(solveTransient(c.doc, { tStop: 1e-3, tStep: 1e-6, method: "trap", initial: "uic", ic: { C1: 5 }, switchEvents: [{ ref: "S1", t: 0.5e-3, closed: true }] }));
    assert.ok(codes(r).includes("W-TRAN-IMPULSE"));
    assert.ok(Math.abs(r.voltages.VC[at(r, 0.499e-3)] - 5 * Math.exp(-0.499)) < 1e-5);
    for (let i = at(r, 0.5e-3); i < r.time.length; i++) assert.ok(Math.abs(r.voltages.VC[i]) < 1e-6, `t=${r.time[i]}: ${r.voltages.VC[i]}`);
  });

  test("diode half-wave rectifier with a sine source converges; output ≈ 0 in the negative half", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 0 })
      .add("D1", "diode", { model: "1n4148" })
      .add("R1", "resistor", { resistance: 1000 })
      .add("NL1", "label", { name: "VOUT" })
      .add("NL2", "label", { name: "VIN" })
      .w("V1.pos", "D1.anode", "NL2.net")
      .w("D1.cathode", "R1.1", "NL1.net")
      .w("R1.2", "V1.neg")
      .gnd("V1.neg");
    const r = done(solveTransient(c.doc, { tStop: 3e-3, tStep: 2e-6, method: "trap", initial: "op", sources: { V1: { kind: "sine", vo: 0, va: 5, freq: 1000 } } }));
    let peak = 0;
    for (let i = 0; i < r.time.length; i++) {
      const vin = r.voltages.VIN[i];
      const vout = r.voltages.VOUT[i];
      if (vin < -0.1) assert.ok(Math.abs(vout) < 1e-4, `t=${r.time[i]}: ${vout} V while reverse biased`);
      assert.ok(vout <= vin + 1e-9 || vin < 0.7, "the output never exceeds the input");
      assert.ok(Math.abs(r.currents.D1[i] - r.currents.R1[i]) < 1e-9, "KCL through the series diode");
      peak = Math.max(peak, vout);
    }
    assert.ok(peak > 4.1 && peak < 4.6, `peak ${peak} V (5 V minus one diode drop)`);
    assert.ok(r.stats.newtonIterations > r.stats.steps, "Newton ran at each point");
  });
});

describe("guards and diagnostics", () => {
  const ok: TranConfig = { tStop: 1e-3, tStep: 1e-6, method: "trap", initial: "zero" };
  const doc = () => rc().doc;

  test("invalid settings give a diagnostic and no traces", () => {
    const bad: Array<[Partial<TranConfig>, string]> = [
      [{ tStep: 0 }, "E-TRAN-CONFIG"],
      [{ tStep: -1e-6 }, "E-TRAN-CONFIG"],
      [{ tStop: Number.NaN }, "E-TRAN-CONFIG"],
      [{ tStop: 0 }, "E-TRAN-CONFIG"],
      [{ tStep: 2e-3 }, "E-TRAN-CONFIG"],
      [{ tStop: 1, tStep: 1e-6 }, "E-TRAN-POINTS"],
      [{ method: "gear" as never }, "E-TRAN-CONFIG"],
      [{ initial: "warm" as never }, "E-TRAN-CONFIG"],
      [{ maxNewton: 0 }, "E-TRAN-CONFIG"],
      [{ sources: { R1: { kind: "dc" } } }, "E-TRAN-SOURCE"],
      [{ sources: { V9: { kind: "dc" } } }, "E-TRAN-SOURCE"],
      [{ sources: { V1: { kind: "pulse", v1: 0, v2: 1, td: 0, tr: 1, tf: 1, pw: 1, per: 2 } } }, "E-TRAN-SOURCE"],
      [{ sources: { V1: { kind: "pwl", points: [[1, 0], [0, 1]] } } }, "E-TRAN-SOURCE"],
      [{ initial: "uic", ic: { R1: 1 } }, "E-TRAN-IC"],
      [{ switchEvents: [{ ref: "C1", t: 0, closed: true }] }, "E-TRAN-EVENT"],
    ];
    for (const [patch, code] of bad) {
      const r = solveTransient(doc(), { ...ok, ...patch } as TranConfig);
      assert.ok(codes(r).includes(code), `${JSON.stringify(patch)} → ${codes(r).join(",")}`);
      assert.equal(r.complete, false);
      assert.equal(r.time.length, 0);
      assert.deepEqual(Object.keys(r.voltages), []);
    }
    assert.ok(solveTransient(doc(), { tStop: 0.2, tStep: 1e-6, method: "be", initial: "zero" }).complete, "exactly 200 000 points is allowed");
  });

  test("ICs are rejected explicitly (transistors have a model since the Cycle 3 completion pass); missing ground too", () => {
    const c = rc().add("Q1", "npn").add("U1", "ne555");
    const r = solveTransient(c.doc, ok);
    assert.ok(codes(r).includes("E-TRAN-UNSUPPORTED"));
    const msg = r.diagnostics.find((d) => d.code === "E-TRAN-UNSUPPORTED")!.message;
    assert.match(msg, /U1/);
    assert.doesNotMatch(msg, /Q1/);
    assert.equal(r.time.length, 0);
    const ng = circuit().add("V1", "vsource").add("R1", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg");
    assert.ok(codes(solveTransient(ng.doc, ok)).includes("E-NOGND"));
  });

  test("abort: before starting, and part-way through (incomplete, flagged, traces end at the stop time)", () => {
    const pre = solveTransient(doc(), ok, { signal: { aborted: true } });
    assert.equal(pre.cancelled, true);
    assert.equal(pre.complete, false);
    assert.ok(codes(pre).includes("W-TRAN-CANCELLED"));
    const signal = { aborted: false };
    const seen: number[] = [];
    const r = solveTransient(doc(), { ...ok, sources: step5 }, {
      signal,
      onProgress: (f) => {
        seen.push(f);
        if (f >= 0.5) signal.aborted = true;
      },
    });
    assert.equal(r.cancelled, true);
    assert.equal(r.complete, false);
    assert.ok(r.time.length > 400 && r.time.length < 600, `${r.time.length} points`);
    assert.equal(r.voltages.VC.length, r.time.length);
    assert.ok(Math.abs(r.failedAt! - r.time[r.time.length - 1]) < 1e-12);
    assert.ok(seen.every((f, i) => f > 0 && f <= 1 && (i === 0 || f > seen[i - 1])), "progress is increasing");
    const full: number[] = [];
    solveTransient(doc(), ok, { onProgress: (f) => full.push(f) });
    assert.equal(full[full.length - 1], 1);
    assert.ok(full.length <= 102);
  });

  test("a failure mid-run returns what was computed, flagged incomplete with the failure time", () => {
    // Closing S1 straight across V1 at 0.5 ms: two ideal voltage branches in a loop have no solution.
    const c = rc().add("S1", "switch", { closed: false }).w("S1.1", "V1.pos").w("S1.2", "V1.neg");
    const r = solveTransient(c.doc, { ...ok, sources: step5, switchEvents: [{ ref: "S1", t: 0.5e-3, closed: true }] });
    assert.equal(r.complete, false);
    assert.ok(codes(r).includes("E-TRAN-SINGULAR"));
    assert.ok(Math.abs(r.failedAt! - 0.5e-3) < 1e-12);
    assert.equal(r.time.length, 500, "points before the failure are kept");
    assert.ok(Math.abs(r.voltages.VC[499] - 5 * (1 - Math.exp(-0.499))) < 1e-5);
  });
});

describe("export", () => {
  test("CSV: RFC 4180 header with units, one row per output time, CRLF", () => {
    const r = done(solveTransient(rc().doc, { tStop: 1e-3, tStep: 1e-5, method: "trap", initial: "op", sources: step5 }));
    const csv = traceCsv(r, ["V(VC)", "V(VIN,VC)", "I(C1)"]);
    const lines = csv.split("\r\n");
    assert.equal(lines[lines.length - 1], "", "ends with CRLF");
    assert.equal(lines[0], 'time (s),V(VC) (V),"V(VIN,VC) (V)",I(C1) (A)');
    assert.equal(lines.length - 2, r.time.length);
    const row = lines[1 + 100].split(",").map(Number);
    assert.ok(Math.abs(row[0] - 1e-3) < 1e-15);
    assert.ok(Math.abs(row[1] - r.voltages.VC[100]) < 1e-9);
    assert.ok(Math.abs(row[1] + row[2] - 5) < 1e-9);
    assert.ok(Math.abs(row[3] - r.currents.C1[100]) < 1e-15);
    assert.throws(() => traceCsv(r, ["V(NOPE)"]), RangeError);
    const all = traceCsv(r).split("\r\n")[0];
    assert.match(all, /V\(VC\) \(V\).*I\(R1\) \(A\)/);
  });

  test("toSampledSignal gives the shared SampledSignal with circuit-simulation origin", () => {
    const r = done(solveTransient(rc().doc, { tStop: 1e-3, tStep: 1e-5, method: "trap", initial: "op", sources: step5 }));
    const s = toSampledSignal(r, "VC")!;
    assert.equal(s.origin, "circuit-simulation");
    assert.ok(Math.abs(s.fs - 1e5) < 1e-6);
    assert.equal(s.t0, 0);
    assert.equal(s.unit, "V");
    assert.equal(s.samples.length, 101);
    assert.equal(s.samples[50], r.voltages.VC[50]);
    const d = toSampledSignal(r, "VIN", "VC")!;
    assert.ok(Math.abs(d.samples[50] - (5 - r.voltages.VC[50])) < 1e-12);
    assert.equal(toSampledSignal(r, "NOPE"), null);
    // An off-grid final point (tStop not a multiple of tStep) is left out of the uniform signal.
    const odd = done(solveTransient(rc().doc, { tStop: 1.005e-3, tStep: 1e-5, method: "trap", initial: "op", sources: step5 }));
    assert.equal(odd.time.length, 102);
    assert.equal(odd.time[101], 1.005e-3);
    assert.equal(toSampledSignal(odd, "VC")!.samples.length, 101);
  });
});

describe("transient templates", () => {
  const posOf = (doc: CircuitDoc) => (e: Parameters<typeof schEndPos>[1]) => {
    if (e.t === "hole") {
      const h = holeById(e.hole);
      return h ? ([h.x, h.y] as [number, number]) : null;
    }
    if (e.t === "pin") {
      const p = doc.parts.find((x) => x.id === e.part);
      return p ? bbPinPos(p, e.pin) : null;
    }
    return null;
  };

  test("every template: both views agree (no ratsnest), ERC clean, DC solves, transient completes with its plot nets", () => {
    assert.equal(TRAN_TEMPLATES.length, 5);
    for (const t of TRAN_TEMPLATES) {
      const d = t.build();
      assert.equal(ratsnest(d, "sch", (e) => schEndPos(d, e)).length, 0, `${t.id} schematic ratsnest`);
      assert.equal(ratsnest(d, "bb", posOf(d)).length, 0, `${t.id} breadboard ratsnest`);
      assert.deepEqual(erc(d).filter((x) => x.severity !== "info").map((x) => x.message), [], t.id);
      assert.ok(solveDc(d).ok, t.id);
      // Breadboard-only wiring and schematic-only wiring give the same nets.
      const sig = (x: CircuitDoc) =>
        buildNetlist(x)
          .nets.map((n) => n.pins.map((p) => `${x.parts.find((q) => q.id === p.part)!.ref}.${p.pin}`).filter((s) => !s.startsWith("GND") && !s.startsWith("NL")).sort().join(","))
          .filter(Boolean)
          .sort()
          .join(" | ");
      assert.equal(sig({ ...d, links: d.links.filter((l) => !l.sch) }), sig({ ...d, links: d.links.filter((l) => l.sch) }), `${t.id} bb vs sch nets`);
      const r = done(solveTransient(d, t.analysis));
      for (const n of t.plot) assert.ok(r.voltages[n], `${t.id}: net ${n}`);
      for (const p of t.plotCurrents ?? []) assert.ok(r.currents[p], `${t.id}: current ${p}`);
      assert.ok(t.description.length > 40 && t.name && t.level);
    }
  });

  test("template answers: RC charge/discharge, square wave reaches 99.3 % per half period", () => {
    const run = (id: string) => done(solveTransient(tranTemplateById(id)!.build(), tranTemplateById(id)!.analysis));
    const ch = run("tran-rc-charge");
    assert.ok(relErr(ch.voltages.VC[at(ch, 1e-3)], 3.1606027941) < 1e-4);
    const dis = run("tran-rc-discharge");
    assert.ok(relErr(dis.voltages.VC[at(dis, 1e-3)], 1.8393972059) < 1e-4);
    const sq = run("tran-rc-square");
    const tau = 1e-4;
    // 1 µs edges: the ramp's midpoint is 0.5 µs late, so compare against an ideal edge delayed by tr/2.
    const v = sq.voltages.VOUT[at(sq, 0.5e-3)];
    assert.ok(Math.abs(v - 5 * (1 - Math.exp(-(0.5e-3 - 0.5e-6) / tau))) < 2e-3, `VOUT(0.5 ms) = ${v}`);
    assert.ok(sq.breakpoints.length >= 11, "every pulse corner was a breakpoint");
  });
});
