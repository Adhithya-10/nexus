// External reference values from ngspice-45.2 (EEcircuit-engine 1.9.0, ngspice compiled to WebAssembly), produced by
// tools/validation/ngspice-compare.ts on 2026-12-04 from netlists written by NEXUS's own SPICE exporter, with
// `.options reltol=1e-6 vntol=1e-9 abstol=1e-15 gmin=1e-12`. The full table, the netlists and the model assumptions are
// in docs/VALIDATION.md. ngspice is not needed to run this file: its numbers are frozen here so that any change to the
// NEXUS solvers that moves them away from ngspice fails the suite.
//
// Tolerances:
//   linear DC and AC          1e-9 relative (both are exact linear solves; observed ≤ 1e-13)
//   diodes, BJTs              2e-6 relative (Newton stopping tolerances: NEXUS reltol 1e-6, ngspice reltol 1e-6;
//                             observed ≤ 3.4e-7)
//   MOSFET level 1            1e-9 relative (observed ≤ 7e-13)
//   CE amplifier AC gain      1e-6 relative in dB, 1e-4° in phase (follows from the DC point; observed 9e-8, 1.2e-5°)
//   RC charging transient     1e-6 relative (observed ≤ 1.2e-7; both are within 1.5e-7 V of the closed form)
//   RLC step transient        5e-4 absolute, V (both integrators' truncation error on a ringing circuit at h ≤ 1 µs;
//                             observed ≤ 1.7e-4 V between them)

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { acTemplateById } from "../circuit/templates-ac.ts";
import { templateById } from "../circuit/templates.ts";
import { tranTemplateById } from "../circuit/templates-tran.ts";
import { magnitudeDb, phaseDeg, solveAc, transfer, type AcOk } from "../sim/ac.ts";
import { solveDc, type DcResult } from "../sim/dc.ts";
import { exportSpice, validateSpice } from "../sim/spice.ts";
import { solveTransient } from "../sim/transient.ts";
import { circuit } from "./circuit-helpers.ts";
import type { CircuitDoc } from "../circuit/model.ts";

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
const ok = (r: DcResult) => {
  assert.equal(r.ok, true, r.ok ? "" : JSON.stringify(r.diagnostics));
  return r as Extract<DcResult, { ok: true }>;
};
const v = (r: Extract<DcResult, { ok: true }>, net: string) => r.nodes.find((n) => n.net === net)!.v!;
const op = (r: Extract<DcResult, { ok: true }>, ref: string) => r.parts.find((p) => p.ref === ref)!.transistor!;
const near = (t: { diagnostic: (s: string) => void }, label: string, nexus: number, ngspice: number, tol: number) => {
  t.diagnostic(`${label}: NEXUS ${nexus} vs ngspice ${ngspice} (rel ${rel(nexus, ngspice).toExponential(2)})`);
  assert.ok(rel(nexus, ngspice) <= tol, `${label}: ${nexus} vs ${ngspice}`);
};

const diode = (model: string, volts: number, ohms: number) =>
  circuit().add("V1", "vsource", { voltage: volts }).add("R1", "resistor", { resistance: ohms }).add("D1", "diode", { model }).w("V1.pos", "R1.1").w("R1.2", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg").doc;
const ceBias = () =>
  circuit()
    .add("V1", "vsource", { voltage: 12 }).add("RB1", "resistor", { resistance: 47e3 }).add("RB2", "resistor", { resistance: 10e3 })
    .add("RC", "resistor", { resistance: 2200 }).add("RE", "resistor", { resistance: 470 }).add("Q1", "npn")
    .w("V1.pos", "RB1.1", "RC.1").w("RB1.2", "Q1.base", "RB2.1").w("RC.2", "Q1.collector").w("Q1.emitter", "RE.1").w("RE.2", "RB2.2", "V1.neg").gnd("V1.neg").doc;
const nmos = (vgs: number, rd: number) =>
  circuit().add("V1", "vsource", { voltage: 10 }).add("VG", "vsource", { voltage: vgs }).add("RD", "resistor", { resistance: rd }).add("Q1", "nmos")
    .w("V1.pos", "RD.1").w("RD.2", "Q1.drain").w("VG.pos", "Q1.gate").w("Q1.source", "V1.neg", "VG.neg").gnd("V1.neg").doc;
const ceAmp = () =>
  circuit()
    .add("V1", "vsource", { voltage: 12 }).add("VS", "vsource", { voltage: 0 }).add("CIN", "capacitor", { capacitance: 10e-6 })
    .add("RB1", "resistor", { resistance: 47e3 }).add("RB2", "resistor", { resistance: 10e3 }).add("RC", "resistor", { resistance: 2200 })
    .add("RE", "resistor", { resistance: 470 }).add("CE", "capacitor", { capacitance: 100e-6 }).add("Q1", "npn").add("OUT", "label", { name: "VOUT" })
    .w("V1.pos", "RB1.1", "RC.1").w("RB1.2", "Q1.base", "RB2.1", "CIN.2").w("VS.pos", "CIN.1").w("RC.2", "Q1.collector", "OUT.net")
    .w("Q1.emitter", "RE.1", "CE.1").w("RE.2", "RB2.2", "V1.neg", "VS.neg", "CE.2").gnd("V1.neg").doc;

describe("ngspice-45.2 reference: DC operating point", () => {
  test("voltage divider template: V(VOUT)", (t) => near(t, "VOUT", v(ok(solveDc(templateById("divider")!.build())), "VOUT"), 2.877551020408163, 1e-9));
  test("1N4148, 5 V through 1 kΩ: anode voltage", (t) => near(t, "V_D", v(ok(solveDc(diode("1n4148", 5, 1000))), "N1"), 0.653228243019735, 2e-6));
  test("1N4007, 12 V through 220 Ω: anode voltage", (t) => near(t, "V_D", v(ok(solveDc(diode("1n4007", 12, 220))), "N1"), 0.7406734714899054, 2e-6));
  test("red LED + 330 Ω template: LED anode voltage", (t) => near(t, "V_LED", v(ok(solveDc(templateById("led-resistor")!.build())), "N1"), 1.9076352434533712, 2e-6));
  test("NPN LED switch template (saturated): I_C, I_B, V_CE, V_BE", (t) => {
    const r = ok(solveDc(templateById("npn-led-switch")!.build()));
    const q = op(r, "Q1");
    assert.equal(q.type, "bjt");
    if (q.type !== "bjt") return;
    near(t, "I_C", q.ic, 0.009098862829292368, 2e-6);
    near(t, "I_B", q.ib, 0.0004203110210325099, 2e-6);
    near(t, "V_CE", q.vce, 0.092623126, 2e-6);
    near(t, "V_BE", q.vbe, 0.7244452633406891, 2e-6);
  });
  test("2N3904 common-emitter bias (forward-active): I_C, I_B, V_B, V_E", (t) => {
    const r = ok(solveDc(ceBias()));
    const q = op(r, "Q1");
    if (q.type !== "bjt") return assert.fail("not a BJT");
    assert.equal(q.region, "forward-active");
    near(t, "I_C", q.ic, 0.0027668353398876463, 2e-6);
    near(t, "I_B", q.ib, 1.3139139024827555e-5, 2e-6);
    near(t, "V_B", v(r, "N1"), 1.9969228887426986, 2e-6);
    near(t, "V_E", v(r, "N3"), 1.3065880050880205, 2e-6);
  });
  test("2N7000 level-1 in saturation and in triode: I_D", (t) => {
    const sat = ok(solveDc(nmos(2.6, 330)));
    const tri = ok(solveDc(nmos(5, 1000)));
    const qs = op(sat, "Q1");
    const qt = op(tri, "Q1");
    if (qs.type !== "mosfet" || qt.type !== "mosfet") return assert.fail("not MOSFETs");
    near(t, "I_D sat", qs.id, 0.013205282118273477, 1e-9);
    near(t, "I_D triode", qt.id, 0.009965442375115615, 1e-9);
    near(t, "V_D triode", v(tri, "N1"), 0.034557624884321736, 1e-9);
  });
  test("every compared circuit exports a netlist the validator accepts, with no skipped parts", () => {
    const docs: CircuitDoc[] = [templateById("divider")!.build(), diode("1n4148", 5, 1000), templateById("led-resistor")!.build(), templateById("npn-led-switch")!.build(), ceBias(), nmos(2.6, 330), ceAmp()];
    for (const d of docs) {
      const ex = exportSpice(d);
      assert.deepEqual(ex.skipped, []);
      const c = validateSpice(ex.text);
      assert.equal(c.ok, true, c.errors.join("; "));
    }
  });
});

describe("ngspice-45.2 reference: AC small signal", () => {
  const at = (doc: CircuitDoc, src: string, out: string, f: number) => {
    const r = solveAc(doc, { sweep: { kind: "point", start: f, stop: f, points: 1 }, stimulus: [{ sourceRef: src, magnitude: 1 }] }) as AcOk;
    assert.equal(r.ok, true);
    return transfer(r, out, "0")![0];
  };
  test("RC low-pass template at ngspice's DEC-100 points", (t) => {
    const doc = acTemplateById("ac-rc-lowpass")!.build();
    const src = acTemplateById("ac-rc-lowpass")!.analysis.stimulus[0].sourceRef;
    for (const [f, db, ph] of [
      [10, -0.017111504344580936, -3.5952737798681746],
      [100.00000000000001, -1.445070116205278, -32.14190763534197],
      [158.48931924611142, -2.992136781040526, -44.87993681672672],
      [10000, -35.964697308632786, -89.08818633038616],
    ]) {
      const H = at(doc, src, "VOUT", f);
      near(t, `|H(${f})|`, magnitudeDb(H), db, 1e-9);
      near(t, `∠H(${f})`, phaseDeg(H), ph, 1e-9);
    }
  });
  test("series RLC template near resonance", (t) => {
    const tpl = acTemplateById("ac-series-rlc")!;
    const H = at(tpl.build(), tpl.analysis.stimulus[0].sourceRef, tpl.plot.out, 1584.893192461114);
    near(t, "|H|", magnitudeDb(H), -0.030406233300623843, 1e-9);
    near(t, "∠H", phaseDeg(H), 4.791355264585527, 1e-9);
  });
  test("2N3904 common-emitter amplifier: gain and phase at 1 kHz and 10 kHz", (t) => {
    const doc = ceAmp();
    for (const [f, db, ph] of [
      [1000, 46.65400970015544, -170.42415013284912],
      [10000, 46.77663459454493, -179.0332649513316],
    ]) {
      const H = at(doc, "VS", "VOUT", f);
      near(t, `|A_v(${f})|`, magnitudeDb(H), db, 1e-6);
      assert.ok(Math.abs(phaseDeg(H) - ph) < 1e-4, `phase ${phaseDeg(H)} vs ${ph}`);
    }
  });
});

describe("ngspice-45.2 reference: transient (1 ns source ramp on both sides)", () => {
  const run = (id: string, tStop?: number) => {
    const tpl = tranTemplateById(id)!;
    const cfg = { ...tpl.analysis, ...(tStop ? { tStop } : {}), sources: { V1: { kind: "step" as const, v0: 0, v1: 5, tDelay: 0, tRise: 1e-9 } } };
    const r = solveTransient(tpl.build(), cfg);
    assert.equal(r.complete, true);
    return (s: number) => r.voltages.VC[Math.round(s / cfg.tStep)];
  };
  test("RC charging template: V(VC) at 0.5, 1, 2 and 5 ms", (t) => {
    const vc = run("tran-rc-charge");
    for (const [s, ng] of [
      [0.5e-3, 1.9673450859851676],
      [1e-3, 3.160601890963293],
      [2e-3, 4.323323307945589],
      [5e-3, 4.966310262195785],
    ])
      near(t, `VC(${s})`, vc(s), ng, 1e-6);
  });
  test("series RLC step template: V(VC) through the first ringing cycles", (t) => {
    const vc = run("tran-rlc-step", 3e-3);
    for (const [s, ng] of [
      [0.1e-3, 2.225010553681734],
      [0.315e-3, 9.272265338058975],
      [0.629e-3, 1.3494431473920652],
      [1e-3, 7.6461825438416495],
      [3e-3, 4.925129117144328],
    ]) {
      t.diagnostic(`VC(${s}): NEXUS ${vc(s)} vs ngspice ${ng} (abs ${Math.abs(vc(s) - ng).toExponential(2)} V)`);
      assert.ok(Math.abs(vc(s) - ng) < 5e-4);
    }
  });
});
