// Transistor DC models (Phase 8 M1): BJT transport Ebers–Moll and MOSFET level-1 square law inside the MNA Newton loop.
//
// References and tolerances:
//   BJT bias points        relative 1e-6 against an INDEPENDENT nested-bisection solution of the same Ebers–Moll
//                          equations, written out again below (not calling lib/nexus/sim/devices.ts)
//   MOSFET bias points     relative 1e-6 against the closed-form square-law solution (saturation with λ; triode with
//                          λ = 0, a quadratic)
//   Jacobians              relative 1e-5 against central finite differences of the device currents
//   KCL / power            every node below 1e-9 A; |Σ P| ≤ 1e-9 × Σ |P|
//   Cutoff                 |I_C|, |I_D| below 1e-10 A (leakage is Is-scale plus gmin = 1e-12 S terms)
// ngspice was not installed in the build environment, so no external simulator cross-check was run.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { setParam } from "../circuit/edit.ts";
import { BJT_MODELS, MOS_MODELS, VT_27C, bjtParamsOf, specOf } from "../circuit/parts.ts";
import { TEMPLATES } from "../circuit/templates.ts";
import { pnjlim as pnjlimDc, solveDc, type DcResult, type PartResult } from "../sim/dc.ts";
import { bjtLinearize, bjtRegion, mosLinearize, mosSquareLaw, operatingRegion, pnjlim, type BjtParams, type MosParams } from "../sim/devices.ts";
import { exportSpice, validateSpice } from "../sim/spice.ts";
import { circuit, close } from "./circuit-helpers.ts";

type Ok = Extract<DcResult, { ok: true }>;
const ok = (r: DcResult) => {
  assert.equal(r.ok, true, r.ok ? "" : r.diagnostics.map((d) => d.message).join("; "));
  return r as Ok;
};
const part = (r: Ok, ref: string) => r.parts.find((p) => p.ref === ref)!;
const codes = (r: DcResult) => r.diagnostics.map((d) => d.code);
/** pAbs: absolute power tolerance for circuits that carry only leakage (pW scale, set by vntol rather than reltol). */
const conserves = (r: Ok, pAbs = 1e-18) => {
  assert.ok(r.stats.kclMax <= 1e-9, `KCL residual ${r.stats.kclMax}`);
  assert.ok(Math.abs(r.stats.powerSum) <= 1e-9 * r.stats.powerScale + pAbs, `power sum ${r.stats.powerSum} of ${r.stats.powerScale}`);
};
const bjtOp = (p: PartResult) => {
  assert.equal(p.transistor?.type, "bjt");
  return p.transistor as Extract<NonNullable<PartResult["transistor"]>, { type: "bjt" }>;
};
const mosOp = (p: PartResult) => {
  assert.equal(p.transistor?.type, "mosfet");
  return p.transistor as Extract<NonNullable<PartResult["transistor"]>, { type: "mosfet" }>;
};

// ---------- Independent Ebers–Moll reference ----------

/** N-frame terminal currents written out from the textbook transport model (gmin omitted: < 1e-11 A here). */
function emRef(is: number, bf: number, br: number, vaf: number, vbe: number, vbc: number) {
  const icc = is * Math.expm1(vbe / VT_27C);
  const iec = is * Math.expm1(vbc / VT_27C);
  const ic = (icc - iec) * (1 - vbc / vaf) - iec / br;
  const ib = icc / bf + iec / br;
  return { ic, ib };
}

function bisect(f: (x: number) => number, lo: number, hi: number): number {
  // f decreasing on [lo, hi] with f(lo) > 0 > f(hi)
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Common-emitter bias (N frame, emitter at 0): Vcc → RB → base, Vcc → RC → collector.
 *   (Vcc − vb)/RB = I_B(vb, vc),   (Vcc − vc)/RC = I_C(vb, vc)
 * Inner bisection on vc (the collector KCL residual falls as vc rises), outer bisection on vb.
 */
function ceRef(m: { is: number; bf: number; br: number; vaf: number }, vcc: number, rb: number, rc: number) {
  const vcOf = (vb: number) => bisect((vc) => (vcc - vc) / rc - emRef(m.is, m.bf, m.br, m.vaf, vb, vb - vc).ic, -1, vcc + 1);
  const vb = bisect((vb) => (vcc - vb) / rb - emRef(m.is, m.bf, m.br, m.vaf, vb, vb - vcOf(vb)).ib, 0, 1.2);
  const vc = vcOf(vb);
  return { vb, vc, ...emRef(m.is, m.bf, m.br, m.vaf, vb, vb - vc) };
}

describe("BJT (transport Ebers–Moll)", () => {
  const VCC = 10;
  const RB = 1e6;
  const RC = 4700;

  test("(a) NPN common-emitter bias point matches the independent Ebers–Moll solution (forward-active)", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: VCC })
      .add("RB", "resistor", { resistance: RB })
      .add("RC", "resistor", { resistance: RC })
      .add("Q1", "npn")
      .w("V1.pos", "RB.1", "RC.1")
      .w("RB.2", "Q1.base")
      .w("RC.2", "Q1.collector")
      .w("Q1.emitter", "V1.neg")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    const ref = ceRef(BJT_MODELS["2n3904"], VCC, RB, RC);
    const q = bjtOp(part(r, "Q1"));
    assert.ok(close(q.ic, ref.ic, 1e-6), `Ic ${q.ic} vs ${ref.ic}`);
    assert.ok(close(q.ib, ref.ib, 1e-6), `Ib ${q.ib} vs ${ref.ib}`);
    assert.ok(close(q.vbe, ref.vb, 1e-6), `Vbe ${q.vbe} vs ${ref.vb}`);
    assert.ok(close(q.vce, ref.vc, 1e-6), `Vce ${q.vce} vs ${ref.vc}`);
    assert.equal(q.region, "forward-active");
    assert.equal(part(r, "Q1").state, "forward-active");
    // β = βF·(1 + V_CB/VAF) in forward-active operation (the Early effect), up to Is-scale terms.
    assert.ok(close(q.beta!, 200 * (1 + (ref.vc - ref.vb) / 74.03), 1e-6));
    // Terminal results: KCL at the device and power = Σ V·I.
    const t = part(r, "Q1").terminals;
    assert.ok(Math.abs(t.reduce((s, x) => s + x.i!, 0)) < 1e-15);
    assert.ok(close(part(r, "Q1").p!, q.vce * q.ic + q.vbe * q.ib, 1e-9));
    conserves(r);
  });

  test("(b) saturation in the NPN LED switch template: small V_CE(sat), I_C = (Vcc − V_LED − V_CE)/R", () => {
    const d = TEMPLATES.find((t) => t.id === "npn-led-switch")!.build();
    const r = ok(solveDc(d));
    const q = bjtOp(part(r, "Q1"));
    const led = part(r, "D1");
    assert.equal(q.region, "saturation");
    assert.ok(q.vce > 0.02 && q.vce < 0.2, `V_CE(sat) ${q.vce}`);
    assert.ok(close(q.ic, (5 - led.v! - q.vce) / 330, 1e-6), "collector KVL through R2 and the LED");
    assert.ok(close(q.ic, led.i!, 1e-9), "the LED current is the collector current");
    assert.ok(q.ic > 0.008 && q.ic < 0.01, `I_C ${q.ic}`);
    assert.ok(q.ic < 0.2 * 200 * q.ib, "forced β far below βF: saturated");
    assert.ok(close(q.ib + (part(r, "R3").i ?? 0), part(r, "R1").i!, 1e-9), "base KCL: I_R1 = I_B + I_R3");
    assert.equal(codes(r).filter((x) => x.startsWith("W-Q")).length, 0);
    conserves(r);
  });

  test("(c) cutoff with the base at 0 V: I_C ≈ 0 and the LED is dark", () => {
    const d0 = TEMPLATES.find((t) => t.id === "npn-led-switch")!.build();
    const d = setParam(d0, d0.parts.find((p) => p.ref === "S1")!.id, "closed", false).doc;
    const r = ok(solveDc(d));
    const q = bjtOp(part(r, "Q1"));
    assert.ok(Math.abs(q.vbe) < 1e-6, `V_BE ${q.vbe}`);
    assert.ok(Math.abs(q.ic) < 1e-10, `I_C ${q.ic}`);
    assert.equal(q.region, "cutoff");
    assert.equal(q.beta, null);
    assert.ok(part(r, "D1").brightness! < 1e-6);
    conserves(r, 1e-12);
  });

  test("(d) PNP mirror of (a) matches the same reference with 2N3906 parameters", () => {
    // Emitter at +10 V, RB from base to ground, RC from collector to ground.
    const c = circuit()
      .add("V1", "vsource", { voltage: VCC })
      .add("RB", "resistor", { resistance: RB })
      .add("RC", "resistor", { resistance: RC })
      .add("Q1", "pnp")
      .w("V1.pos", "Q1.emitter")
      .w("Q1.base", "RB.1")
      .w("Q1.collector", "RC.1")
      .w("RB.2", "RC.2", "V1.neg")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    const ref = ceRef(BJT_MODELS["2n3906"], VCC, RB, RC);
    const q = bjtOp(part(r, "Q1"));
    assert.equal(q.polarity, "pnp");
    assert.ok(close(q.ic, -ref.ic, 1e-6), `Ic ${q.ic} vs ${-ref.ic}`);
    assert.ok(close(q.ib, -ref.ib, 1e-6));
    assert.ok(close(q.vbe, -ref.vb, 1e-6));
    assert.ok(close(q.vce, -ref.vc, 1e-6));
    assert.ok(q.ic < 0 && q.ib < 0 && q.ie > 0, "PNP: current flows in at the emitter, out at base and collector");
    assert.equal(q.region, "forward-active");
    conserves(r);
  });

  test("region classification covers all four regions; pnjlim is still exported from dc.ts", () => {
    const m = bjtParamsOf(circuit().add("Q1", "npn").doc.parts[0])!;
    assert.equal(bjtRegion(m, 0.7, -3), "forward-active");
    assert.equal(bjtRegion(m, 0.75, 0.65), "saturation");
    assert.equal(bjtRegion(m, 0, -5), "cutoff");
    assert.equal(bjtRegion(m, -3, 0.7), "reverse-active");
    assert.equal(operatingRegion({ type: "bjt", m, vc: 5, vb: 0.7, ve: 0 }), "forward-active");
    assert.equal(pnjlimDc, pnjlim);
  });
});

// ---------- MOSFET ----------

describe("MOSFET (level-1 square law)", () => {
  const n7000 = MOS_MODELS["2n7000"];
  const nmos = (vgs: number, rd: number, vdd: number, params: Record<string, number> = {}) =>
    circuit()
      .add("V1", "vsource", { voltage: vdd })
      .add("VG", "vsource", { voltage: vgs })
      .add("RD", "resistor", { resistance: rd })
      .add("Q1", "nmos", params)
      .w("V1.pos", "RD.1")
      .w("RD.2", "Q1.drain")
      .w("VG.pos", "Q1.gate")
      .w("Q1.source", "V1.neg", "VG.neg")
      .gnd("V1.neg");

  test("(e) NMOS saturation: I_D = β/2·(V_GS − V_th)²·(1 + λ·V_DS) in closed form", () => {
    const [vgs, rd, vdd] = [2.6, 330, 10];
    const r = ok(solveDc(nmos(vgs, rd, vdd).doc));
    const k = (n7000.kp / 2) * (vgs - n7000.vto) ** 2;
    // I = k(1 + λ(Vdd − RD·I))  ⇒  I = k(1 + λ·Vdd)/(1 + k·λ·RD)
    const id = (k * (1 + n7000.lambda * vdd)) / (1 + k * n7000.lambda * rd);
    const q = mosOp(part(r, "Q1"));
    assert.ok(close(q.id, id, 1e-6), `I_D ${q.id} vs ${id}`);
    assert.ok(close(q.vds, vdd - rd * id, 1e-6));
    assert.equal(q.region, "saturation");
    assert.ok(close(q.vgs, vgs, 1e-12));
    assert.equal(part(r, "Q1").terminals.find((t) => t.pin === "gate")!.i, 0, "the gate draws no DC current");
    conserves(r);
  });

  test("(e) NMOS triode (λ = 0) matches the quadratic's closed form; cutoff carries only gmin current", () => {
    const [vgs, rd, vdd] = [4, 100, 5];
    const r = ok(solveDc(nmos(vgs, rd, vdd, { lambda: 0 }).doc));
    const b = n7000.kp;
    const vov = vgs - n7000.vto;
    // β(Vov·x − x²/2) = (Vdd − x)/RD  ⇒  (β/2)x² − (β·Vov + 1/RD)x + Vdd/RD = 0, smaller root
    const B = b * vov + 1 / rd;
    const vds = (B - Math.sqrt(B * B - (2 * b * vdd) / rd)) / b;
    const q = mosOp(part(r, "Q1"));
    assert.ok(close(q.vds, vds, 1e-6), `V_DS ${q.vds} vs ${vds}`);
    assert.ok(close(q.id, (vdd - vds) / rd, 1e-6));
    assert.equal(q.region, "triode");
    conserves(r);

    const off = ok(solveDc(nmos(1, 1000, 10).doc));
    const qo = mosOp(part(off, "Q1"));
    assert.equal(qo.region, "cutoff");
    assert.ok(Math.abs(qo.id) < 1e-10, `I_D ${qo.id}`);
    assert.ok(close(qo.vds, 10, 1e-6));
  });

  test("(f) PMOS mirror: source at +V_DD, gate pulled below it", () => {
    const pm = MOS_MODELS["pmos-generic"];
    const [vdd, vg, rd] = [10, 7.5, 330];
    const c = circuit()
      .add("V1", "vsource", { voltage: vdd })
      .add("VG", "vsource", { voltage: vg })
      .add("RD", "resistor", { resistance: rd })
      .add("Q1", "pmos")
      .w("V1.pos", "Q1.source")
      .w("VG.pos", "Q1.gate")
      .w("Q1.drain", "RD.1")
      .w("RD.2", "V1.neg", "VG.neg")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    const k = (pm.kp / 2) * (vdd - vg + pm.vto) ** 2; // V_SG − |V_th| = 2.5 − 2
    const isd = (k * (1 + pm.lambda * vdd)) / (1 + k * pm.lambda * rd);
    const q = mosOp(part(r, "Q1"));
    assert.equal(q.polarity, "pmos");
    assert.ok(close(q.id, -isd, 1e-6), `I_D ${q.id} vs ${-isd}`);
    assert.ok(close(q.vds, -(vdd - rd * isd), 1e-6));
    assert.equal(q.region, "saturation");
    conserves(r);
  });

  test("drain and source swap when V_DS < 0 (symmetric channel)", () => {
    const m: MosParams = { polarity: 1, vto: 2, kp: 0.1, lambda: 0.02 };
    const fwd = mosLinearize(m, 5, 1);
    // Mirror: gate 5 V above the (new) source means V_GD = 5 V when V_DS = −1 V with V_GS = 4 V.
    const rev = mosLinearize(m, 4, -1);
    assert.ok(close(rev.i[0], -fwd.i[0], 1e-12));
    assert.equal(operatingRegion({ type: "mos", m, vd: 0, vg: 5, vs: 1 }), "triode");
  });

  test("square law is continuous (value and slope) at the triode/saturation boundary", () => {
    const m: MosParams = { polarity: 1, vto: 2.1, kp: 0.1, lambda: 0.01 };
    const vgs = 3.4;
    const vov = vgs - m.vto;
    const a = mosSquareLaw(m, vgs, vov - 1e-9);
    const b = mosSquareLaw(m, vgs, vov);
    assert.equal(a.region, "triode");
    assert.equal(b.region, "saturation");
    assert.ok(close(a.id, b.id, 1e-7));
    assert.ok(close(a.gm, b.gm, 1e-7));
    assert.ok(close(a.gds, b.gds, 1e-6));
  });
});

// ---------- Jacobians ----------

describe("device Jacobians against finite differences", () => {
  const fd = (f: (v: number[]) => ReadonlyArray<number>, v: number[], h = 1e-6) =>
    v.map((_, l) => {
      const up = [...v];
      const dn = [...v];
      up[l] += h;
      dn[l] -= h;
      const a = f(up);
      const b = f(dn);
      return a.map((x, k) => (x - b[k]) / (2 * h));
    });
  const check = (g: ReadonlyArray<ReadonlyArray<number>>, num: number[][], what: string) => {
    for (let k = 0; k < 3; k++)
      for (let l = 0; l < 3; l++) assert.ok(close(g[k][l], num[l][k], 1e-5, 1e-12), `${what} g[${k}][${l}] ${g[k][l]} vs ${num[l][k]}`);
  };

  test("BJT (NPN and PNP, several regions)", () => {
    for (const pol of [1, -1] as const) {
      const m: BjtParams = { polarity: pol, is: 6.734e-15, bf: 200, br: 0.7371, vaf: 74.03, vt: VT_27C };
      for (const [vc, vb, ve] of [
        [5, 0.68, 0],
        [0.1, 0.72, 0],
        [0, 0.65, 3],
        [2, 0.3, 0],
      ]) {
        const [c, b, e] = [vc, vb, ve].map((x) => pol * x);
        const cur = (v: number[]) => bjtLinearize(m, pol * (v[1] - v[2]), pol * (v[1] - v[0]), 1e-12).i;
        const lin = bjtLinearize(m, pol * (b - e), pol * (b - c), 1e-12);
        check(lin.g, fd(cur, [c, b, e]), `pol ${pol} at ${vc},${vb},${ve}`);
      }
    }
  });

  test("MOSFET (NMOS and PMOS, cutoff, triode, saturation, reversed)", () => {
    for (const pol of [1, -1] as const) {
      const m: MosParams = { polarity: pol, vto: pol * 2, kp: 0.1, lambda: 0.02 };
      for (const [vd, vg, vs] of [
        [5, 3, 0],
        [0.3, 5, 0],
        [0, 5, 0.4],
        [0, 6, 3],
        [3, 1, 0],
      ]) {
        const [d, g, s] = [vd, vg, vs].map((x) => pol * x);
        const cur = (v: number[]) => mosLinearize(m, pol * (v[1] - v[2]), pol * (v[0] - v[2]), 1e-12).i;
        const lin = mosLinearize(m, pol * (g - s), pol * (d - s), 1e-12);
        check(lin.g, fd(cur, [d, g, s]), `pol ${pol} at ${vd},${vg},${vs}`);
      }
    }
  });
});

// ---------- Diagnostics ----------

describe("transistor diagnostics", () => {
  test("(g) invalid parameters and non-convergence report a diagnostic and no values", () => {
    const bad = circuit().add("V1", "vsource").add("R1", "resistor").add("Q1", "npn", { bf: 0 }).w("V1.pos", "R1.1").w("R1.2", "Q1.collector", "Q1.base").w("Q1.emitter", "V1.neg").gnd("V1.neg");
    const rb = solveDc(bad.doc);
    assert.equal(rb.ok, false);
    assert.ok(codes(rb).includes("E-PARAM"));
    assert.ok(!("parts" in rb));
    const neg = circuit().add("V1", "vsource").add("R1", "resistor").add("Q1", "nmos", { kp: -1 }).w("V1.pos", "R1.1").w("R1.2", "Q1.drain", "Q1.gate").w("Q1.source", "V1.neg").gnd("V1.neg");
    assert.ok(codes(solveDc(neg.doc)).includes("E-PARAM"));

    const d = TEMPLATES.find((t) => t.id === "npn-led-switch")!.build();
    const nc = solveDc(d, { maxIter: 2 });
    assert.equal(nc.ok, false);
    assert.ok(codes(nc).includes("E-NOCONV"));
    assert.ok(!("parts" in nc) && !("nodes" in nc), "no unconverged values are returned");
  });

  test("a bare junction across a voltage source is reported as non-convergence with a hint, no values", () => {
    const c = circuit().add("V1", "vsource", { voltage: 10 }).add("Q1", "pnp").add("RC", "resistor").w("V1.pos", "Q1.emitter").w("Q1.base", "V1.neg").w("Q1.collector", "RC.1").w("RC.2", "V1.neg").gnd("V1.neg");
    const r = solveDc(c.doc);
    assert.equal(r.ok, false);
    assert.deepEqual(codes(r), ["E-NOCONV"]);
    assert.match(r.diagnostics[0].message, /junction connected straight across a voltage source/);
  });

  test("a floating MOSFET gate is an error, not a guess", () => {
    const c = circuit().add("V1", "vsource").add("R1", "resistor").add("Q1", "nmos").w("V1.pos", "R1.1").w("R1.2", "Q1.drain").w("Q1.source", "V1.neg").gnd("V1.neg");
    const r = solveDc(c.doc);
    assert.equal(r.ok, false);
    assert.deepEqual(codes(r), ["E-GATEFLOAT"]);
  });

  test("over-rating warnings: collector current and gate voltage", () => {
    const q = circuit().add("V1", "vsource", { voltage: 5 }).add("RB", "resistor", { resistance: 470 }).add("RC", "resistor", { resistance: 10 }).add("Q1", "npn").w("V1.pos", "RB.1", "RC.1").w("RB.2", "Q1.base").w("RC.2", "Q1.collector").w("Q1.emitter", "V1.neg").gnd("V1.neg");
    const rq = ok(solveDc(q.doc));
    assert.ok(codes(rq).includes("W-QIMAX"), codes(rq).join());
    const m = circuit().add("V1", "vsource", { voltage: 25 }).add("RD", "resistor", { resistance: 1e4 }).add("Q1", "nmos").w("V1.pos", "RD.1", "Q1.gate").w("RD.2", "Q1.drain").w("Q1.source", "V1.neg").gnd("V1.neg");
    assert.ok(codes(ok(solveDc(m.doc))).includes("W-QVGS"));
  });

  test("transistor kinds are simulation-supported; 555, 74HC00, Uno and ESP32 stay design-only", () => {
    for (const k of ["npn", "pnp", "nmos", "pmos"]) assert.equal(specOf(k)?.sim, "supported", k);
    for (const k of ["ne555", "74hc00", "arduino-uno", "esp32"]) assert.equal(specOf(k)?.sim, "design-only", k);
    const c = circuit().add("V1", "vsource").add("R1", "resistor").add("U1", "ne555").w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
    assert.ok(codes(solveDc(c.doc)).includes("E-UNSUPPORTED"));
  });
});

// ---------- SPICE ----------

describe("SPICE export of transistors", () => {
  test("(h) Q and M cards with matching .model cards, accepted by the validator", () => {
    const d = TEMPLATES.find((t) => t.id === "npn-led-switch")!.build();
    const s = exportSpice(d, "npn switch");
    const q = /^Q1 (\w+) (\w+) 0 Q_2N3904$/m.exec(s.text);
    assert.ok(q, s.text);
    assert.match(s.text, new RegExp(`^D1 \\w+ ${q![1]} D_LED_RED$`, "m"), "collector node is the LED cathode node");
    assert.match(s.text, new RegExp(`^R1 \\w+ ${q![2]} 10000$`, "m"), "base node is R1's far end");
    assert.match(s.text, /^\.model Q_2N3904 NPN\(IS=6\.734e-15 BF=200 BR=0\.7371 VAF=74\.03\)$/m);
    assert.deepEqual(s.skipped, []);
    assert.ok(validateSpice(s.text).ok, validateSpice(s.text).errors.join("; "));

    // N-MOSFETs Q1 ∥ Q4 sink RD; PNP Q2 biased through RB into RC; P-MOSFET Q3 drives RL.
    const c = circuit()
      .add("V1", "vsource", { voltage: 10 })
      .add("RD", "resistor", { resistance: 330 })
      .add("RB", "resistor", { resistance: 100000 })
      .add("RC", "resistor", { resistance: 1000 })
      .add("RL", "resistor", { resistance: 1000 })
      .add("Q1", "nmos")
      .add("Q2", "pnp", { vaf: 0 })
      .add("Q3", "pmos")
      .add("Q4", "nmos", { kp: 0.2 })
      .w("V1.pos", "RD.1", "Q1.gate", "Q2.emitter", "Q3.source", "Q4.gate")
      .w("RD.2", "Q1.drain", "Q4.drain")
      .w("Q2.base", "RB.1")
      .w("Q2.collector", "RC.1")
      .w("Q3.drain", "RL.1")
      .w("Q1.source", "Q3.gate", "Q4.source", "RB.2", "RC.2", "RL.2", "V1.neg")
      .gnd("V1.neg");
    const t = exportSpice(c.doc, "mix").text;
    assert.match(t, /^M_Q1 (\w+) N\w+ 0 0 M_2N7000 L=0\.0001 W=0\.0001$/m);
    assert.match(t, /^\.model M_2N7000 NMOS\(LEVEL=1 VTO=2\.1 KP=0\.1 LAMBDA=0\.01\)$/m);
    assert.match(t, /^M_Q4 \w+ \w+ 0 0 M_2N7000_2 L=0\.0001 W=0\.0001$/m, "an edited part gets its own model card");
    assert.match(t, /^\.model M_2N7000_2 NMOS\(LEVEL=1 VTO=2\.1 KP=0\.2 LAMBDA=0\.01\)$/m);
    assert.match(t, /^\.model Q_2N3906 PNP\(IS=1\.41e-15 BF=180\.7 BR=4\.977\)$/m, "VAF = 0 (no Early effect) is omitted");
    assert.match(t, /^\.model M_PMOS_GENERIC PMOS\(LEVEL=1 VTO=-2 KP=0\.05 LAMBDA=0\.01\)$/m);
    const v = validateSpice(t);
    assert.ok(v.ok, v.errors.join("; ") + "\n" + t);
    // And the solver agrees this circuit has a solution.
    ok(solveDc(c.doc));
  });

  test("the validator checks transistor cards and model types", () => {
    assert.equal(validateSpice("* t\nQ1 c b 0 QX\nR1 c 0 1\n.op\n.end\n").ok, false, "undefined model");
    assert.equal(validateSpice("* t\nQ1 c b 0 DX\nR1 c 0 1\n.model DX D(IS=1e-14)\n.op\n.end\n").ok, false, "a Q element needs an NPN/PNP model");
    assert.equal(validateSpice("* t\nM1 d g 0 0 MX\nR1 d 0 1\n.model MX NMOS(LEVEL=1 VTO=1 BF=2)\n.op\n.end\n").ok, false, "BF is not a MOSFET parameter");
    assert.equal(validateSpice("* t\nQ1 c b 0\nR1 c 0 1\n.op\n.end\n").ok, false, "missing model name");
    assert.equal(validateSpice("* t\nQ1 c b 0 QX\nR1 c 0 1\nR2 b 0 1\n.model QX NPN(IS=1e-15 BF=100)\n.op\n.end\n").ok, true);
  });
});
