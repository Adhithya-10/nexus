// DC solver validation against analytical reference solutions.
//
// Tolerances (documented in NEXUS.md):
//   linear circuits      relative 1e-9 (absolute 1e-12) against the closed-form answer
//   diode / LED circuits relative 1e-6 against an independent bisection solution of the same model equations
//   KCL                  every node's current sum below 1e-12 A (linear) / 1e-9 A (nonlinear)
//   power                |Σ absorbed power| ≤ 1e-9 × Σ |power|

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { moveSch, setParam } from "../circuit/edit.ts";
import { LED_MODELS, DIODE_MODELS, VT_27C, type DiodeModel } from "../circuit/parts.ts";
import { electricalKey, probeVoltage, solveDc, type DcResult } from "../sim/dc.ts";
import { solveDense } from "../sim/linalg.ts";
import { circuit, close } from "./circuit-helpers.ts";

const ok = (r: DcResult) => {
  assert.equal(r.ok, true, r.ok ? "" : r.diagnostics.map((d) => d.message).join("; "));
  return r as Extract<DcResult, { ok: true }>;
};
const part = (r: Extract<DcResult, { ok: true }>, ref: string) => r.parts.find((p) => p.ref === ref)!;
const node = (r: Extract<DcResult, { ok: true }>, net: string) => r.nodes.find((n) => n.net === net)!.v!;
const codes = (r: DcResult) => r.diagnostics.map((d) => d.code);

function conserves(r: Extract<DcResult, { ok: true }>, kcl = 1e-12) {
  assert.ok(r.stats.kclMax <= kcl, `KCL residual ${r.stats.kclMax}`);
  assert.ok(Math.abs(r.stats.powerSum) <= 1e-9 * r.stats.powerScale + 1e-18, `power sum ${r.stats.powerSum} of ${r.stats.powerScale}`);
}

describe("linear DC circuits", () => {
  test("single resistor: I = V/R, P = V²/R", () => {
    const c = circuit().add("V1", "vsource", { voltage: 12 }).add("R1", "resistor", { resistance: 470 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    assert.ok(close(part(r, "R1").i!, 12 / 470));
    assert.ok(close(part(r, "R1").p!, 144 / 470));
    assert.ok(close(part(r, "V1").p!, -144 / 470), "source delivers the same power");
    assert.ok(close(part(r, "V1").i!, -12 / 470), "source branch current is negative when it delivers");
    conserves(r);
  });

  test("series resistors share one current; drops follow KVL", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 9 })
      .add("R1", "resistor", { resistance: 1000 })
      .add("R2", "resistor", { resistance: 2200 })
      .add("R3", "resistor", { resistance: 3300 })
      .w("V1.pos", "R1.1")
      .w("R1.2", "R2.1")
      .w("R2.2", "R3.1")
      .w("R3.2", "V1.neg")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    const I = 9 / 6500;
    for (const [ref, R] of [
      ["R1", 1000],
      ["R2", 2200],
      ["R3", 3300],
    ] as const) {
      assert.ok(close(part(r, ref).i!, I));
      assert.ok(close(part(r, ref).v!, I * R));
    }
    // KVL around the loop: source rise equals the sum of drops.
    const sum = ["R1", "R2", "R3"].reduce((s, ref) => s + part(r, ref).v!, 0);
    assert.ok(close(sum, 9));
    conserves(r);
  });

  test("parallel resistors: one voltage, currents add (KCL)", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 12 })
      .add("R1", "resistor", { resistance: 1000 })
      .add("R2", "resistor", { resistance: 2000 })
      .add("R3", "resistor", { resistance: 3000 })
      .w("V1.pos", "R1.1", "R2.1", "R3.1")
      .w("V1.neg", "R1.2", "R2.2", "R3.2")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    assert.ok(close(part(r, "R1").i!, 0.012));
    assert.ok(close(part(r, "R2").i!, 0.006));
    assert.ok(close(part(r, "R3").i!, 0.004));
    assert.ok(close(-part(r, "V1").i!, 0.022));
    assert.ok(close(12 / -part(r, "V1").i!, 1 / (1 / 1000 + 1 / 2000 + 1 / 3000)), "equivalent resistance");
    conserves(r);
  });

  test("voltage divider: Vout = Vin·R2/(R1+R2)", () => {
    const c = circuit()
      .add("V1", "vsource", { voltage: 9 })
      .add("R1", "resistor", { resistance: 10000 })
      .add("R2", "resistor", { resistance: 4700 })
      .add("L1", "label", { name: "VOUT" })
      .w("V1.pos", "R1.1")
      .w("R1.2", "R2.1", "L1.net")
      .w("R2.2", "V1.neg")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    assert.ok(close(node(r, "VOUT"), (9 * 4700) / 14700));
    assert.ok(close(probeVoltage(r, "VOUT", "0")!, (9 * 4700) / 14700));
    conserves(r);
  });

  test("current source alone: V = I·R; and a current divider", () => {
    const a = circuit().add("I1", "isource", { current: 0.001 }).add("R1", "resistor", { resistance: 1000 }).w("I1.out", "R1.1").w("R1.2", "I1.in").gnd("I1.in");
    const ra = ok(solveDc(a.doc));
    assert.ok(close(part(ra, "R1").v!, 1));
    assert.ok(close(part(ra, "I1").p!, -0.001), "current source delivers I²R");
    conserves(ra);

    const b = circuit()
      .add("I1", "isource", { current: 0.01 })
      .add("R1", "resistor", { resistance: 100 })
      .add("R2", "resistor", { resistance: 300 })
      .w("I1.out", "R1.1", "R2.1")
      .w("I1.in", "R1.2", "R2.2")
      .gnd("I1.in");
    const rb = ok(solveDc(b.doc));
    assert.ok(close(part(rb, "R1").i!, (0.01 * 300) / 400), "I1 = I·R2/(R1+R2)");
    assert.ok(close(part(rb, "R2").i!, (0.01 * 100) / 400));
    conserves(rb);
  });

  test("two voltage sources (superposition reference)", () => {
    // V1=10 V via R1=1k and V2=5 V via R2=2k into node X, R3=3k to ground.
    const c = circuit()
      .add("V1", "vsource", { voltage: 10 })
      .add("V2", "vsource", { voltage: 5 })
      .add("R1", "resistor", { resistance: 1000 })
      .add("R2", "resistor", { resistance: 2000 })
      .add("R3", "resistor", { resistance: 3000 })
      .add("X", "label", { name: "X" })
      .w("V1.pos", "R1.1")
      .w("V2.pos", "R2.1")
      .w("R1.2", "R2.2", "R3.1", "X.net")
      .w("V1.neg", "V2.neg", "R3.2")
      .gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    const vx = (10 / 1000 + 5 / 2000) / (1 / 1000 + 1 / 2000 + 1 / 3000);
    assert.ok(close(node(r, "X"), vx));
    assert.ok(close(part(r, "R2").i!, (5 - vx) / 2000));
    conserves(r);
  });

  test("Wheatstone bridge: balanced and unbalanced", () => {
    const build = (r4: number) =>
      circuit()
        .add("V1", "vsource", { voltage: 10 })
        .add("R1", "resistor", { resistance: 1000 })
        .add("R2", "resistor", { resistance: 1000 })
        .add("R3", "resistor", { resistance: 1000 })
        .add("R4", "resistor", { resistance: r4 })
        .add("RG", "resistor", { resistance: 100 })
        .add("A", "label", { name: "A" })
        .add("B", "label", { name: "B" })
        .w("V1.pos", "R1.1", "R3.1")
        .w("R1.2", "R2.1", "A.net", "RG.1")
        .w("R3.2", "R4.1", "B.net", "RG.2")
        .w("V1.neg", "R2.2", "R4.2")
        .gnd("V1.neg");
    const bal = ok(solveDc(build(1000).doc));
    assert.ok(Math.abs(part(bal, "RG").i!) < 1e-15, "no detector current when balanced");
    const un = ok(solveDc(build(1200).doc));
    // Thevenin reference: Vth = 10·(1/2 − 1.2/2.2), Rth = 1k||1k + 1k||1.2k
    const vth = 10 * (0.5 - 1.2 / 2.2);
    const rth = 500 + (1000 * 1200) / 2200;
    assert.ok(close(part(un, "RG").i!, vth / (rth + 100)));
    conserves(un);
  });

  test("ideal switch: open breaks the loop, closed is a 0 V branch that reports its current", () => {
    const build = (closed: boolean) =>
      circuit().add("V1", "vsource", { voltage: 5 }).add("S1", "switch", { closed }).add("R1", "resistor", { resistance: 1000 }).w("V1.pos", "S1.1").w("S1.2", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
    const open = ok(solveDc(build(false).doc));
    assert.equal(part(open, "R1").i, 0);
    assert.ok(close(part(open, "S1").v!, 5), "full supply across the open switch");
    assert.ok(!codes(open).includes("W-FLOAT"), "an open switch with a resistor to ground is an open circuit, not floating");
    const closed = ok(solveDc(build(true).doc));
    assert.ok(close(part(closed, "S1").i!, 0.005));
    assert.equal(part(closed, "S1").v, 0);
    conserves(closed);
  });

  test("potentiometer as divider, including the end stops", () => {
    for (const pos of [0, 0.25, 1]) {
      const c = circuit()
        .add("V1", "vsource", { voltage: 10 })
        .add("RV1", "pot", { resistance: 10000, position: pos })
        .add("W", "label", { name: "W" })
        .add("RL", "resistor", { resistance: 1e12 })
        .w("V1.pos", "RV1.1")
        .w("RV1.3", "V1.neg")
        .w("RV1.w", "W.net", "RL.1")
        .w("RL.2", "V1.neg")
        .gnd("V1.neg");
      const r = ok(solveDc(c.doc));
      assert.ok(close(node(r, "W"), 10 * (1 - pos), 1e-6, 1e-9), `position ${pos}`);
    }
  });

  test("capacitor at DC: open circuit; full voltage across it", () => {
    const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 1000 }).add("C1", "capacitor").w("V1.pos", "R1.1").w("R1.2", "C1.1").w("C1.2", "V1.neg").gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    assert.equal(part(r, "C1").i, 0);
    assert.ok(close(part(r, "C1").v!, 5));
    assert.equal(part(r, "R1").v, 0);
  });

  test("inductor at DC: short circuit with V = 0 and I = V/R", () => {
    const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 250 }).add("L1", "inductor").w("V1.pos", "R1.1").w("R1.2", "L1.1").w("L1.2", "V1.neg").gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    assert.equal(part(r, "L1").v, 0);
    assert.ok(close(part(r, "L1").i!, 0.02));
    conserves(r);
  });
});

// ---------- Nonlinear ----------

/** Independent reference: series V–R–(Rs + Shockley junction) solved by bisection on the junction voltage. */
function seriesDiodeRef(V: number, R: number, m: DiodeModel): { i: number; vd: number } {
  const nvt = m.n * VT_27C;
  const f = (vj: number) => {
    const i = m.is * Math.expm1(vj / nvt);
    return vj + i * (R + m.rs) - V;
  };
  let lo = -1;
  let hi = Math.min(V, 5);
  for (let k = 0; k < 300; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  const vj = (lo + hi) / 2;
  const i = m.is * Math.expm1(vj / nvt);
  return { i, vd: vj + i * m.rs };
}

describe("diode and LED models", () => {
  const ledCircuit = (V: number, R: number, colour: string) =>
    circuit().add("V1", "vsource", { voltage: V }).add("R1", "resistor", { resistance: R }).add("D1", "led", { colour }).w("V1.pos", "R1.1").w("R1.2", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg");

  test("LED fit passes exactly through its documented datasheet point (V_F at 20 mA)", () => {
    for (const m of Object.values(LED_MODELS)) {
      const i = m.is * Math.expm1((m.vf - 0.02 * m.rs) / (m.n * VT_27C));
      assert.ok(close(i, 0.02, 1e-12), `${m.id}`);
    }
  });

  test("series R + LED matches the bisection reference for every colour and several currents", () => {
    for (const colour of Object.keys(LED_MODELS))
      for (const [V, R] of [
        [5, 330],
        [9, 1000],
        [3.3, 68],
        [12, 4700],
      ] as const) {
        const r = ok(solveDc(ledCircuit(V, R, colour).doc));
        const ref = seriesDiodeRef(V, R, LED_MODELS[colour]);
        assert.ok(close(part(r, "D1").i!, ref.i, 1e-6, 1e-12), `${colour} ${V} V ${R} Ω: ${part(r, "D1").i} vs ${ref.i}`);
        assert.ok(close(part(r, "D1").v!, ref.vd, 1e-6, 1e-9));
        conserves(r, 1e-9);
      }
  });

  test("LED forward voltage is not forced to the fitted V_F", () => {
    const at20 = ok(solveDc(ledCircuit(5, (5 - 2) / 0.02, "red").doc));
    const at5 = ok(solveDc(ledCircuit(5, (5 - 1.9) / 0.005, "red").doc));
    assert.ok(Math.abs(part(at20, "D1").v! - 2.0) < 0.01, "near the fit point at ~20 mA");
    assert.ok(part(at5, "D1").v! < part(at20, "D1").v! - 0.05, "lower V_F at lower current");
    assert.ok(part(at5, "D1").brightness! < part(at20, "D1").brightness!);
  });

  test("1N4148 and 1N4007 models against the reference; reverse bias carries only −Is", () => {
    for (const id of Object.keys(DIODE_MODELS)) {
      const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 1000 }).add("D1", "diode", { model: id }).w("V1.pos", "R1.1").w("R1.2", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg");
      const r = ok(solveDc(c.doc));
      const ref = seriesDiodeRef(5, 1000, DIODE_MODELS[id]);
      assert.ok(close(part(r, "D1").i!, ref.i, 1e-6));
      const rev = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 1000 }).add("D1", "diode", { model: id }).w("V1.pos", "R1.1").w("R1.2", "D1.cathode").w("D1.anode", "V1.neg").gnd("V1.neg");
      const rr = ok(solveDc(rev.doc));
      assert.ok(Math.abs(part(rr, "D1").i! + DIODE_MODELS[id].is) < 1e-11, "reverse current ≈ −Is (plus gmin)");
      assert.equal(part(rr, "D1").state, "reverse-biased");
    }
  });

  test("LED straight across a supply converges (with limiting) and warns about current", () => {
    const c = circuit().add("V1", "vsource", { voltage: 5 }).add("D1", "led", { colour: "red" }).w("V1.pos", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg");
    const r = ok(solveDc(c.doc));
    assert.ok(part(r, "D1").i! > 0.03);
    assert.ok(codes(r).includes("W-DMAX"));
    conserves(r, 1e-9);
  });

  test("convergence failure is reported, never a partial result", () => {
    const c = ledCircuit(5, 330, "red");
    const r = solveDc(c.doc, { maxIter: 1 });
    assert.equal(r.ok, false);
    assert.ok(codes(r).includes("E-NOCONV"));
    assert.ok(!("parts" in r));
  });
});

describe("diagnostics", () => {
  test("no ground reference is an error with no values", () => {
    const c = circuit().add("V1", "vsource").add("R1", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg");
    const r = solveDc(c.doc);
    assert.equal(r.ok, false);
    assert.deepEqual(codes(r), ["E-NOGND"]);
  });

  test("floating island vs open end", () => {
    // R2 dangles from the divider node: an open end, determinate (no current, same voltage).
    const open = circuit().add("V1", "vsource", { voltage: 6 }).add("R1", "resistor").add("R2", "resistor").w("V1.pos", "R1.1").w("R1.2", "R2.1").gnd("V1.neg").w("R2.2", "V1.neg");
    open.add("R3", "resistor").w("R1.2", "R3.1");
    const ro = ok(solveDc(open.doc));
    assert.ok(!codes(ro).includes("W-FLOAT"));
    assert.ok(close(part(ro, "R3").terminals[1].v!, 3), "open end sits at its other side's voltage");
    assert.equal(part(ro, "R3").i, 0);

    // A node reached only through a capacitor has no DC path: floating, value indeterminate, rest still solved.
    const fl = circuit().add("V1", "vsource", { voltage: 6 }).add("C1", "capacitor").add("R1", "resistor").add("R2", "resistor").w("V1.pos", "C1.1").w("C1.2", "R1.1").w("V1.pos", "R2.1").w("R2.2", "V1.neg").gnd("V1.neg");
    const rf = ok(solveDc(fl.doc));
    assert.ok(codes(rf).includes("W-FLOAT"));
    assert.equal(part(rf, "R1").v, null);
    assert.ok(close(part(rf, "R2").i!, 0.006));
  });

  test("current source into an open circuit has no DC solution", () => {
    const c = circuit().add("I1", "isource", { current: 0.001 }).add("C1", "capacitor").w("I1.out", "C1.1").w("C1.2", "I1.in").gnd("I1.in");
    const r = solveDc(c.doc);
    assert.equal(r.ok, false);
    assert.ok(codes(r).includes("E-ICUT"));
  });

  test("contradictory and redundant ideal voltage loops", () => {
    const par = (v2: number) => circuit().add("V1", "vsource", { voltage: 5 }).add("V2", "vsource", { voltage: v2 }).add("R1", "resistor").w("V1.pos", "V2.pos", "R1.1").w("V1.neg", "V2.neg", "R1.2").gnd("V1.neg");
    assert.ok(codes(solveDc(par(3).doc)).includes("E-VCONFLICT"));
    assert.ok(codes(solveDc(par(5).doc)).includes("E-VLOOP"));
    const sw = circuit().add("V1", "vsource", { voltage: 5 }).add("S1", "switch", { closed: true }).w("V1.pos", "S1.1").w("S1.2", "V1.neg").gnd("V1.neg");
    assert.ok(codes(solveDc(sw.doc)).includes("E-VCONFLICT"), "closed switch across a source is a short");
    const ind = circuit().add("V1", "vsource", { voltage: 5 }).add("L1", "inductor").w("V1.pos", "L1.1").w("L1.2", "V1.neg").gnd("V1.neg");
    assert.ok(codes(solveDc(ind.doc)).includes("E-VCONFLICT"), "ideal inductor across a source at DC");
    const wire = circuit().add("V1", "vsource", { voltage: 5 }).w("V1.pos", "V1.neg").gnd("V1.neg");
    assert.ok(codes(solveDc(wire.doc)).includes("E-VSHORT"));
  });

  test("unsupported parts block simulation explicitly", () => {
    const c = circuit().add("V1", "vsource").add("R1", "resistor").add("Q1", "npn").w("V1.pos", "R1.1").w("R1.2", "Q1.collector").w("Q1.emitter", "V1.neg").gnd("V1.neg");
    const r = solveDc(c.doc);
    assert.equal(r.ok, false);
    assert.ok(codes(r).includes("E-UNSUPPORTED"));
    assert.match(r.diagnostics[0].message, /Q1/);
  });

  test("invalid parameters are rejected", () => {
    const c = circuit().add("V1", "vsource").add("R1", "resistor", { resistance: -5 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
    assert.ok(codes(solveDc(c.doc)).includes("E-PARAM"));
  });

  test("singular matrices are detected by the LU factorisation", () => {
    const A = [Float64Array.from([1, 2]), Float64Array.from([2, 4])];
    assert.equal(solveDense(A, Float64Array.from([1, 2])).ok, false);
    const B = [Float64Array.from([1e-20, 1]), Float64Array.from([1, 1])];
    const s = solveDense(B, Float64Array.from([1, 2]));
    assert.ok(s.ok && close(s.x[0], 1, 1e-12) && close(s.x[1], 1, 1e-12), "partial pivoting handles a tiny leading pivot");
  });

  test("resistor over its power rating warns", () => {
    const c = circuit().add("V1", "vsource", { voltage: 12 }).add("R1", "resistor", { resistance: 100 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
    assert.ok(codes(ok(solveDc(c.doc))).includes("W-RPOWER"));
  });

  test("nothing to simulate", () => {
    assert.ok(codes(solveDc(circuit().doc)).includes("E-EMPTY"));
  });
});

describe("result invalidation key", () => {
  test("moving a part keeps the key; a value or wiring change alters it", () => {
    const c = circuit().add("V1", "vsource").add("R1", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
    const k0 = electricalKey(c.doc);
    assert.equal(electricalKey(moveSch(c.doc, [c.id("R1")], 5, 3)), k0);
    assert.notEqual(electricalKey(setParam(c.doc, c.id("R1"), "resistance", 2200).doc), k0);
    assert.equal(electricalKey(setParam(c.doc, c.id("R1"), "power", 0.5).doc), k0, "a power rating is not electrical");
    const before = c.doc;
    c.add("R2", "resistor").w("R1.1", "R2.1");
    assert.notEqual(electricalKey(c.doc), electricalKey(before));
  });
});
