// Transistors in AC analysis: small-signal linearisation at the DC operating point.
//
// References and tolerances:
//   MOSFET common-source   closed-form square law, written out here: gain = −g_m/(1/R_D + g_ds), relative 1e-6
//   finite differences     the AC gain (no reactive parts) equals the slope dV_out/dV_in of two DC solves at ±1 mV,
//                          an independent route through the large-signal Newton solver: relative 2e-3 (DC tolerance
//                          reltol 1e-6 on each solve divided by a 2 mV step)
//   BJT hybrid-π           g_m = I_C/V_t, g_π = I_B/V_t, g_o = I_C/(V_AF + V_CB), gain from the textbook formula:
//                          relative 1e-2 (the hybrid-π expressions drop the Early factor in g_m and the I_S terms)
//   PNP                    the 2N3906 stage on −V_CC is checked against its own DC finite-difference slope
//   coupling capacitor     a 10 µF input cap into the 2N7000 gate (with 100 kΩ to the bias) puts a −3 dB corner at
//                          1/(2π·100 kΩ·10 µF) = 0.159 Hz; at 1.59 kHz the gain is the mid-band value within 1e-6

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { setParam } from "../circuit/edit.ts";
import type { CircuitDoc } from "../circuit/model.ts";
import { BJT_MODELS, MOS_MODELS, VT_27C } from "../circuit/parts.ts";
import { findCrossing, magnitudeDb, solveAc, transfer, type AcOk, type AcResult } from "../sim/ac.ts";
import { solveDc, type DcResult } from "../sim/dc.ts";
import { circuit } from "./circuit-helpers.ts";

const ok = (r: AcResult): AcOk => {
  assert.equal(r.ok, true, r.ok ? "" : r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("; "));
  return r as AcOk;
};
const close = (a: number, b: number, rel: number) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b));
const at = (f: number) => ({ sweep: { kind: "point" as const, start: f, stop: f, points: 1 }, stimulus: [{ sourceRef: "VS", magnitude: 1 }] });
const gainAt = (doc: CircuitDoc, f: number, out = "OUT") => transfer(ok(solveAc(doc, at(f))), out, "0", "VS")![0];

/** NMOS common source: VDD → RD → drain (OUT); gate = VG + VS (series sources), source grounded. */
function commonSource(vg = 2.5, rd = 1000, vdd = 10) {
  return circuit()
    .add("VDD", "vsource", { voltage: vdd })
    .add("RD", "resistor", { resistance: rd })
    .add("M1", "nmos")
    .add("VG", "vsource", { voltage: vg })
    .add("VS", "vsource", { voltage: 0 })
    .add("NL", "label", { name: "OUT" })
    .w("VDD.pos", "RD.1")
    .w("RD.2", "M1.drain")
    .w("M1.drain", "NL.net")
    .w("VS.pos", "M1.gate")
    .w("VS.neg", "VG.pos")
    .gnd("VDD.neg")
    .gnd("VG.neg")
    .gnd("M1.source");
}

/** BJT common emitter: VBB (2 V) in series with VS → RS (100 kΩ) → base; VCC → RC (2 kΩ) → collector (OUT). PNP: mirrored. */
function commonEmitter(kind: "npn" | "pnp" = "npn") {
  const s = kind === "npn" ? 1 : -1;
  return circuit()
    .add("VCC", "vsource", { voltage: 10 * s })
    .add("VBB", "vsource", { voltage: 2 * s })
    .add("RC", "resistor", { resistance: 2000 })
    .add("RS", "resistor", { resistance: 100e3 })
    .add("Q1", kind)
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

/** dV(OUT)/dV(VS) from two DC solves at VS = ±h. */
function dcSlope(doc: CircuitDoc, h = 1e-3, out = "OUT") {
  const vs = doc.parts.find((p) => p.ref === "VS")!;
  const v = (x: number) => {
    const r = setParam(doc, vs.id, "voltage", x);
    assert.ok(r.ok);
    const d = solveDc(r.doc) as Extract<DcResult, { ok: true }>;
    assert.equal(d.ok, true);
    return d.nodes.find((n) => n.net === out)!.v!;
  };
  return (v(h) - v(-h)) / (2 * h);
}

describe("AC: transistors linearised at the DC operating point", () => {
  test("NMOS common source: gain = −g_m/(1/R_D + g_ds) from the closed-form square law (1e-6)", () => {
    const m = MOS_MODELS["2n7000"];
    const vg = 2.5;
    const rd = 1000;
    const vdd = 10;
    const vov = vg - m.vto;
    // Saturation: I_D = (kp/2)·Vov²·(1 + λ·V_DS), V_DS = VDD − R_D·I_D  →  linear in V_DS.
    const k = (m.kp / 2) * vov * vov;
    const vds = (vdd - rd * k) / (1 + rd * k * m.lambda);
    assert.ok(vds > vov, "saturation");
    const gm = m.kp * vov * (1 + m.lambda * vds);
    const gds = k * m.lambda;
    const expected = -gm / (1 / rd + gds + 1e-12); // + gmin (drain–source), as the DC solver uses
    const doc = commonSource(vg, rd, vdd).doc;
    const r = ok(solveAc(doc, at(1e3)));
    const H = transfer(r, "OUT", "0", "VS")![0];
    assert.ok(close(H.re, expected, 1e-6), `${H.re} vs ${expected}`);
    assert.ok(Math.abs(H.im) < 1e-12, "no reactive parts: a real gain");
    const q = r.transistors.find((t) => t.ref === "M1")!;
    assert.equal(q.region, "saturation");
    assert.ok(close(q.gm, gm, 1e-6), `gm ${q.gm} vs ${gm}`);
    assert.ok(close(q.gout, gds + 1e-12, 1e-5), `gds ${q.gout} vs ${gds}`);
    assert.equal(q.gin, 0, "a MOSFET gate draws no current");
  });

  test("NMOS common source: AC gain equals the DC finite-difference slope (2e-3)", () => {
    const doc = commonSource().doc;
    assert.ok(close(gainAt(doc, 100).re, dcSlope(doc), 2e-3));
  });

  test("NPN common emitter: AC gain equals the DC finite-difference slope (2e-3) and the hybrid-π formula (1e-2)", () => {
    const doc = commonEmitter().doc;
    const H = gainAt(doc, 1e3);
    assert.ok(close(H.re, dcSlope(doc), 2e-3), `${H.re} vs ${dcSlope(doc)}`);
    const op = solveDc(doc) as Extract<DcResult, { ok: true }>;
    const t = op.parts.find((p) => p.ref === "Q1")!.transistor as { ic: number; ib: number; vbc: number; region: string };
    assert.equal(t.region, "forward-active");
    const gm = t.ic / VT_27C;
    const gpi = t.ib / VT_27C;
    const go = t.ic / (BJT_MODELS["2n3904"].vaf + -t.vbc);
    const vbOverVs = 1 / 100e3 / (1 / 100e3 + gpi);
    const hybrid = (-gm * vbOverVs) / (1 / 2000 + go);
    assert.ok(close(H.re, hybrid, 1e-2), `${H.re} vs hybrid-π ${hybrid}`);
    const q = ok(solveAc(doc, at(1e3))).transistors[0];
    assert.ok(close(q.gm, gm, 1e-2) && close(q.gin, gpi, 2e-2), `gm ${q.gm} / ${gm}, gπ ${q.gin} / ${gpi}`);
  });

  test("PNP (2N3906) stage on −VCC: inverting, and its AC gain equals its DC finite-difference slope (2e-3)", () => {
    const doc = commonEmitter("pnp").doc;
    const p = gainAt(doc, 1e3).re;
    assert.ok(close(p, dcSlope(doc), 2e-3), `${p} vs ${dcSlope(doc)}`);
    assert.ok(p < -1, "an inverting stage with gain");
    assert.equal(ok(solveAc(doc, at(1e3))).transistors[0].region, "forward-active");
  });

  test("no device capacitance: the response is flat from 1 Hz to 100 MHz", () => {
    const doc = commonSource().doc;
    const r = ok(solveAc(doc, { sweep: { kind: "log", start: 1, stop: 1e8, points: 2 }, stimulus: [{ sourceRef: "VS", magnitude: 1 }] }));
    const H = transfer(r, "OUT", "0", "VS")!;
    for (const h of H) assert.ok(close(h.re, H[0].re, 1e-9) && Math.abs(h.im) < 1e-9);
  });

  test("an input coupling capacitor gives the expected high-pass corner (1/(2π·RC)) with the transistor gain mid-band", () => {
    const doc = circuit()
      .add("VDD", "vsource", { voltage: 10 })
      .add("RD", "resistor", { resistance: 1000 })
      .add("M1", "nmos")
      .add("VG", "vsource", { voltage: 2.5 })
      .add("RG", "resistor", { resistance: 100e3 })
      .add("CC", "capacitor", { capacitance: 10e-6 })
      .add("VS", "vsource", { voltage: 0 })
      .add("NL", "label", { name: "OUT" })
      .w("VDD.pos", "RD.1")
      .w("RD.2", "M1.drain")
      .w("M1.drain", "NL.net")
      .w("VG.pos", "RG.1")
      .w("RG.2", "M1.gate")
      .w("VS.pos", "CC.1")
      .w("CC.2", "M1.gate")
      .gnd("VDD.neg")
      .gnd("VG.neg")
      .gnd("VS.neg")
      .gnd("M1.source").doc;
    const mid = gainAt(commonSource().doc, 1e3).re;
    const r = ok(solveAc(doc, { sweep: { kind: "log", start: 0.001, stop: 1e4, points: 200 }, stimulus: [{ sourceRef: "VS", magnitude: 1 }] }));
    const H = transfer(r, "OUT", "0", "VS")!;
    const db = H.map(magnitudeDb);
    const fc = findCrossing(r.frequencies, db, 20 * Math.log10(Math.abs(mid)) - 10 * Math.log10(2))!;
    assert.ok(close(fc, 1 / (2 * Math.PI * 100e3 * 10e-6), 1e-3), `fc ${fc}`);
    assert.ok(close(Math.hypot(H.at(-1)!.re, H.at(-1)!.im), Math.abs(mid), 1e-6));
  });

  test("a transistor in cutoff passes (almost) nothing; regions are reported", () => {
    const doc = commonSource(1.0).doc; // V_GS = 1 V < VTO = 2.1 V
    const r = ok(solveAc(doc, at(1e3)));
    assert.equal(r.transistors[0].region, "cutoff");
    assert.ok(Math.abs(transfer(r, "OUT", "0", "VS")![0].re) < 1e-6);
  });

  test("an AC analysis whose DC operating point fails reports E-AC-OP with no values", () => {
    // The gate is connected to nothing, so the DC operating point is undefined.
    const doc = circuit().add("VDD", "vsource", { voltage: 10 }).add("RD", "resistor", { resistance: 1000 }).add("M1", "nmos").add("VS", "vsource", { voltage: 0 }).add("R1", "resistor", { resistance: 1000 })
      .w("VDD.pos", "RD.1").w("RD.2", "M1.drain").w("VS.pos", "R1.1").gnd("R1.2").gnd("VDD.neg").gnd("VS.neg").gnd("M1.source").doc;
    const r = solveAc(doc, at(1e3));
    assert.equal(r.ok, false);
    assert.equal("points" in r, false, "no values");
    assert.ok(r.diagnostics.some((d) => d.code === "E-AC-OP"), r.diagnostics.map((d) => d.code).join());
  });
});
