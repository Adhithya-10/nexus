// Transistors in transient analysis (quasi-static large-signal models, Newton at every time point).
//
// References and tolerances:
//   steady state      with DC sources and initial "op", every output sample equals the DC operating point: 1e-6 V
//   small signal      a 1 mV, 1 kHz sine through the BJT stage gives an output swing of |H|·1 mV, where H is the AC
//                     analysis gain: relative 2e-3 (the input at the base is ~20 µV, so distortion is ~1e-4)
//   MOSFET switch     2N7000 with a 1 kΩ drain resistor and 1 µF from drain to ground; the gate steps 10 V → 0 at
//                     t0: v(t) = VDD − (VDD − v0)·e^{−(t−t0)/τ}, τ = R·C = 1 ms (the off transistor carries only gmin):
//                     relative 1e-4 with trapezoidal h = 1 µs. While on, the drain settles to the triode divider value
//                     from the closed-form square law: 1e-6 relative
//   robustness        a 0–5 V pulse train through an NPN LED switch converges at every edge (no E-TRAN-NOCONV)

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { CircuitDoc } from "../circuit/model.ts";
import { MOS_MODELS } from "../circuit/parts.ts";
import { TEMPLATES } from "../circuit/templates.ts";
import { solveAc, transfer, type AcOk } from "../sim/ac.ts";
import { solveDc, type DcResult } from "../sim/dc.ts";
import { solveTransient, type TranResult } from "../sim/transient.ts";
import { circuit } from "./circuit-helpers.ts";

const done = (r: TranResult) => {
  assert.equal(r.complete, true, r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "));
  return r;
};
const close = (a: number, b: number, rel: number, abs = 0) => Math.abs(a - b) <= Math.max(abs, rel * Math.max(Math.abs(a), Math.abs(b)));

function commonEmitter() {
  return circuit()
    .add("VCC", "vsource", { voltage: 10 })
    .add("VBB", "vsource", { voltage: 2 })
    .add("RC", "resistor", { resistance: 2000 })
    .add("RS", "resistor", { resistance: 100e3 })
    .add("Q1", "npn")
    .add("VS", "vsource", { voltage: 0 })
    .add("NL", "label", { name: "OUT" })
    .w("VCC.pos", "RC.1")
    .w("RC.2", "Q1.collector")
    .w("Q1.collector", "NL.net")
    .w("VBB.pos", "VS.neg")
    .w("VS.pos", "RS.1")
    .w("RS.2", "Q1.base")
    .gnd("VCC.neg")
    .gnd("VBB.neg")
    .gnd("Q1.emitter");
}

describe("transient: transistors", () => {
  test("DC sources from the operating point: every sample equals the DC solution (NPN LED switch example)", () => {
    const tpl = TEMPLATES.find((t) => t.id === "npn-led-switch")!;
    const doc = tpl.build();
    const dc = solveDc(doc) as Extract<DcResult, { ok: true }>;
    assert.equal(dc.ok, true);
    const r = done(solveTransient(doc, { tStop: 1e-3, tStep: 1e-5, method: "trap", initial: "op" }));
    for (const n of dc.nodes) {
      if (n.v === null || !r.voltages[n.net]) continue;
      for (const v of r.voltages[n.net]) assert.ok(Math.abs(v - n.v) < 1e-6, `${n.net}: ${v} vs ${n.v}`);
    }
    const q = r.currents.Q1;
    const icDc = dc.parts.find((p) => p.ref === "Q1")!.terminals.find((t) => t.pin === "collector")!.i!;
    assert.ok(close(q[q.length - 1], icDc, 1e-6), `Ic ${q[q.length - 1]} vs ${icDc}`);
  });

  test("a 1 mV sine through the common-emitter stage is amplified by the AC-analysis gain (2e-3)", () => {
    const doc = commonEmitter().doc;
    const H = transfer(solveAc(doc, { sweep: { kind: "point", start: 1e3, stop: 1e3, points: 1 }, stimulus: [{ sourceRef: "VS", magnitude: 1 }] }) as AcOk, "OUT", "0", "VS")![0];
    const r = done(solveTransient(doc, { tStop: 3e-3, tStep: 1e-6, method: "trap", initial: "op", sources: { VS: { kind: "sine", vo: 0, va: 1e-3, freq: 1e3 } } }));
    const out = r.voltages.OUT;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 1000; i < out.length; i++) (lo = Math.min(lo, out[i])), (hi = Math.max(hi, out[i]));
    const swing = (hi - lo) / 2;
    assert.ok(close(swing, Math.abs(H.re) * 1e-3, 2e-3), `swing ${swing} vs ${Math.abs(H.re) * 1e-3}`);
    // Inverting: OUT is at its minimum when VS peaks (t = 1.25 ms).
    const iPk = Math.round(1.25e-3 / 1e-6);
    assert.ok(out[iPk] < out[Math.round(1.75e-3 / 1e-6)]);
  });

  test("MOSFET switch: on-state triode value from the square law, then the RC charge after turn-off (1e-4)", () => {
    const m = MOS_MODELS["2n7000"];
    const doc: CircuitDoc = circuit()
      .add("VDD", "vsource", { voltage: 10 })
      .add("RD", "resistor", { resistance: 1000 })
      .add("C1", "capacitor", { capacitance: 1e-6 })
      .add("M1", "nmos")
      .add("VG", "vsource", { voltage: 10 })
      .add("NL", "label", { name: "D" })
      .w("VDD.pos", "RD.1")
      .w("RD.2", "M1.drain")
      .w("M1.drain", "C1.1")
      .w("M1.drain", "NL.net")
      .w("VG.pos", "M1.gate")
      .gnd("VDD.neg")
      .gnd("VG.neg")
      .gnd("C1.2")
      .gnd("M1.source").doc;
    const t0 = 1e-3;
    const r = done(solveTransient(doc, { tStop: 4e-3, tStep: 1e-6, method: "trap", initial: "op", sources: { VG: { kind: "step", v0: 10, v1: 0, tDelay: t0 } } }));
    const d = r.voltages.D;
    // On: (VDD − v)/R = kp·((VGS − VTO)·v − v²/2)·(1 + λ·v), solved by bisection.
    const f = (v: number) => (10 - v) / 1000 - m.kp * ((10 - m.vto) * v - (v * v) / 2) * (1 + m.lambda * v) - 1e-12 * v;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 200; k++) {
      const mid = (lo + hi) / 2;
      if (f(mid) > 0) lo = mid;
      else hi = mid;
    }
    const vOn = (lo + hi) / 2;
    assert.ok(close(d[500], vOn, 1e-6), `on ${d[500]} vs ${vOn}`);
    const i0 = Math.round(t0 / 1e-6);
    for (const dt of [0.5e-3, 1e-3, 2e-3, 3e-3]) {
      const v = d[i0 + Math.round(dt / 1e-6)];
      const exact = 10 - (10 - vOn) * Math.exp(-dt / 1e-3);
      assert.ok(close(v, exact, 1e-4), `t0 + ${dt}: ${v} vs ${exact}`);
    }
    assert.ok(r.currents.M1[i0 + 2000] < 1e-9, "off: no drain current");
  });

  test("a pulse train through the NPN LED switch converges at every edge", () => {
    const tpl = TEMPLATES.find((t) => t.id === "npn-led-switch")!;
    const doc = tpl.build();
    const src = doc.parts.find((p) => p.kind === "vsource" && p.params.voltage === 5) ?? doc.parts.find((p) => p.kind === "vsource")!;
    const r = solveTransient(doc, { tStop: 2e-3, tStep: 1e-6, method: "trap", initial: "op", sources: { [src.ref]: { kind: "pulse", v1: 0, v2: Number(src.params.voltage ?? 5), td: 0.1e-3, tr: 1e-6, tf: 1e-6, pw: 0.4e-3, per: 1e-3 } } });
    assert.equal(r.complete, true, r.diagnostics.map((x) => x.code).join());
    assert.ok(!r.diagnostics.some((x) => x.code === "E-TRAN-NOCONV"));
    assert.ok(r.stats.newtonIterations > r.stats.steps, "Newton ran (nonlinear)");
  });
});
