import { test } from "node:test";
import assert from "node:assert/strict";

import { evalGate, LOGIC_VALUES, type GateKind, type Logic } from "../digital/logic.ts";
import { LOGIC_SCHEMA, LOGIC_VERSION, parseLogic, serializeLogic, type LogicDoc, type LogicElement, type LogicParams, type LogicWire } from "../digital/model.ts";
import { validateLogic } from "../digital/netlist.ts";
import { clockLevel, createSim, DigitalError, truthTable, valueAt } from "../digital/sim.ts";
import { DIGITAL_EXAMPLES, exampleById } from "../digital/examples.ts";

// ---------- helpers ----------

const E = (id: string, kind: string, params?: LogicParams): LogicElement => ({ id, kind, ref: id.toUpperCase(), pos: { x: 0, y: 0 }, ...(params ? { params } : {}) });
let wn = 0;
const W = (a: string, b: string): LogicWire => {
  const [ae, ap] = a.split(".");
  const [be, bp] = b.split(".");
  return { id: `w${++wn}`, a: { el: ae, pin: ap }, b: { el: be, pin: bp } };
};
const D = (elements: LogicElement[], wires: LogicWire[]): LogicDoc => ({ schema: LOGIC_SCHEMA, version: LOGIC_VERSION, id: "t", name: "test", elements, wires });

const PINS = ["A", "B", "C", "D"];
/** A single gate with n inputs driven by input elements i0..i(n-1), output to element "y". */
function gateDoc(kind: GateKind, n: number): LogicDoc {
  const ins = Array.from({ length: n }, (_, i) => E(`i${i}`, "input"));
  const params = n > 2 ? { inputs: n } : undefined;
  return D([...ins, E("g", kind, params), E("y", "output")], [...ins.map((_, i) => W(`i${i}.Y`, `g.${PINS[i]}`)), W("g.Y", "y.A")]);
}
const bits = (rows: ReadonlyArray<{ out: ReadonlyArray<Logic> }>, col = 0) => rows.map((r) => String(r.out[col])).join("");

// ---------- four-valued gate rules ----------

test("every 2-input gate: full 0/1 truth table through the simulator", () => {
  const expected: Record<string, string> = { and: "0001", or: "0111", nand: "1110", nor: "1000", xor: "0110", xnor: "1001" };
  for (const [k, col] of Object.entries(expected)) {
    const tt = truthTable(gateDoc(k as GateKind, 2), ["i0", "i1"], ["y"]);
    assert.deepEqual(tt.rows.map((r) => r.in.join("")), ["00", "01", "10", "11"]);
    assert.equal(bits(tt.rows), col, k);
  }
  assert.equal(bits(truthTable(gateDoc("not", 1), ["i0"], ["y"]).rows), "10");
  assert.equal(bits(truthTable(gateDoc("buffer", 1), ["i0"], ["y"]).rows), "01");
});

test("X/Z propagation rules over all 16 input pairs", () => {
  const exp = (k: GateKind, a: Logic, b: Logic): Logic => {
    const ra = a === "Z" ? "X" : a;
    const rb = b === "Z" ? "X" : b;
    const and = ra === 0 || rb === 0 ? 0 : ra === 1 && rb === 1 ? 1 : "X";
    const or = ra === 1 || rb === 1 ? 1 : ra === 0 && rb === 0 ? 0 : "X";
    const xor = ra === "X" || rb === "X" ? "X" : ((ra ^ rb) as 0 | 1);
    const inv = (v: Logic): Logic => (v === "X" ? "X" : v === 1 ? 0 : 1);
    return ({ and, or, xor, nand: inv(and), nor: inv(or), xnor: inv(xor) } as Record<string, Logic>)[k];
  };
  for (const k of ["and", "or", "nand", "nor", "xor", "xnor"] as GateKind[])
    for (const a of LOGIC_VALUES) for (const b of LOGIC_VALUES) assert.equal(evalGate(k, [a, b]), exp(k, a, b), `${k}(${a},${b})`);
  // controlling values decide despite unknowns
  assert.equal(evalGate("and", [0, "X"]), 0);
  assert.equal(evalGate("nand", ["Z", 0]), 1);
  assert.equal(evalGate("or", ["X", 1]), 1);
  assert.equal(evalGate("nor", [1, "Z"]), 0);
  assert.equal(evalGate("xor", [1, "X"]), "X");
  for (const v of LOGIC_VALUES) {
    assert.equal(evalGate("not", [v]), v === 0 ? 1 : v === 1 ? 0 : "X");
    assert.equal(evalGate("buffer", [v]), v === "Z" ? "X" : v);
  }
  // gates never output Z
  for (const k of ["and", "or", "nand", "nor", "xor", "xnor", "not", "buffer"] as GateKind[]) assert.notEqual(evalGate(k, ["Z", "Z"]), "Z");
});

test("X propagates through the simulator: an input set to X", () => {
  const sim = createSim(gateDoc("and", 2));
  sim.setInput("i0", "X");
  sim.setInput("i1", 1);
  sim.settle();
  assert.equal(sim.probe("y"), "X");
  sim.setInput("i1", 0);
  sim.settle();
  assert.equal(sim.probe("y"), 0, "AND with a 0 is 0 whatever the other input");
});

test("3- and 4-input gates", () => {
  const cases: Record<string, (b: number[]) => number> = {
    and: (b) => (b.every((x) => x) ? 1 : 0),
    or: (b) => (b.some((x) => x) ? 1 : 0),
    nand: (b) => (b.every((x) => x) ? 0 : 1),
    nor: (b) => (b.some((x) => x) ? 0 : 1),
    xor: (b) => b.reduce((p, x) => p ^ x, 0),
    xnor: (b) => 1 - b.reduce((p, x) => p ^ x, 0),
  };
  for (const n of [3, 4])
    for (const [k, f] of Object.entries(cases)) {
      const ids = Array.from({ length: n }, (_, i) => `i${i}`);
      const tt = truthTable(gateDoc(k as GateKind, n), ids, ["y"]);
      assert.equal(tt.rows.length, 1 << n);
      for (const r of tt.rows) assert.equal(r.out[0], f([...r.in]), `${k}${n}(${r.in.join("")})`);
    }
  assert.equal(evalGate("and", [1, 1, "X", 0]), 0);
  assert.equal(evalGate("or", [0, 0, "Z"]), "X");
});

// ---------- examples ----------

test("half adder truth table", () => {
  const ex = exampleById("half-adder")!;
  const tt = truthTable(ex.doc, ["a", "b"], ["sum", "carry"]);
  assert.equal(bits(tt.rows, 0), "0110");
  assert.equal(bits(tt.rows, 1), "0001");
});

test("full adder truth table: SUM + 2·COUT = A + B + CIN", () => {
  const ex = exampleById("full-adder")!;
  const tt = truthTable(ex.doc, ["a", "b", "cin"], ["s", "cout"]);
  assert.equal(tt.rows.length, 8);
  for (const r of tt.rows) {
    const total = r.in[0] + r.in[1] + r.in[2];
    assert.equal((r.out[0] as number) + 2 * (r.out[1] as number), total, r.in.join(""));
  }
  assert.equal(bits(tt.rows, 0), "01101001");
  assert.equal(bits(tt.rows, 1), "00010111");
});

test("2:1 multiplexer selects D0 or D1", () => {
  const ex = exampleById("mux-2to1")!;
  const tt = truthTable(ex.doc, ["s", "b", "a"], ["y"]); // SEL, D1, D0
  for (const r of tt.rows) assert.equal(r.out[0], r.in[0] ? r.in[1] : r.in[2], r.in.join(""));
});

test("3-bit parity example", () => {
  const tt = truthTable(exampleById("parity-3")!.doc, ["a", "b", "c"], ["p"]);
  assert.equal(bits(tt.rows), "01101001");
});

test("SR latch (NAND): starts X, then set, hold, reset, hold, invalid", () => {
  const ex = exampleById("sr-latch-nand")!;
  const v = validateLogic(ex.doc);
  assert.ok(v.ok);
  assert.ok(v.diagnostics.some((d) => d.code === "feedback-loop"), "the loop is reported as information");
  assert.ok(v.netlist.sequential);
  const sim = createSim(ex.doc);
  assert.ok(sim.settle().settled);
  assert.equal(sim.probe("q"), "X", "power-up state is unknown, not invented");
  const apply = (sn: 0 | 1, rn: 0 | 1) => {
    sim.setInput("sn", sn);
    sim.setInput("rn", rn);
    const r = sim.settle();
    assert.ok(r.settled);
    return [sim.probe("q"), sim.probe("qn")];
  };
  assert.deepEqual(apply(0, 1), [1, 0], "set");
  assert.deepEqual(apply(1, 1), [1, 0], "hold after set");
  assert.deepEqual(apply(1, 0), [0, 1], "reset");
  assert.deepEqual(apply(1, 1), [0, 1], "hold after reset");
  assert.deepEqual(apply(0, 0), [1, 1], "S̅ = R̅ = 0: both outputs HIGH (invalid)");
  assert.throws(() => truthTable(ex.doc, ["sn", "rn"], ["q"]), DigitalError, "no truth table for a latch");
});

// ---------- flip-flops and clocks ----------

test("clock levels: period, phase and duty", () => {
  const p = { period: 8, phase: 4, duty: 0.5 };
  assert.deepEqual(Array.from({ length: 16 }, (_, t) => clockLevel(p, t)).join(""), "0000111100001111");
  assert.equal(Array.from({ length: 10 }, (_, t) => clockLevel({ period: 10, duty: 0.3 }, t)).join(""), "1110000000");
});

test("DFF captures D on the rising edge only, using the pre-edge value", () => {
  const doc = D(
    [E("d", "input"), E("c", "input"), E("ff", "dff", { init: 0 }), E("q", "output")],
    [W("d.Y", "ff.D"), W("c.Y", "ff.CLK"), W("ff.Q", "q.A")],
  );
  const sim = createSim(doc);
  sim.settle();
  assert.equal(sim.probe("q"), 0);
  sim.setInput("d", 1);
  sim.settle();
  assert.equal(sim.probe("q"), 0, "D alone does nothing");
  sim.setInput("c", 1);
  sim.settle();
  assert.equal(sim.probe("q"), 1, "rising edge captures D = 1");
  sim.setInput("d", 0);
  sim.settle();
  assert.equal(sim.probe("q"), 1, "D changes while CLK is high: held");
  sim.setInput("c", 0);
  sim.settle();
  assert.equal(sim.probe("q"), 1, "falling edge: held");
  // D and CLK change on the same tick: the pre-edge D (0) is sampled
  sim.setInput("d", 1);
  sim.setInput("c", 1);
  sim.settle();
  assert.equal(sim.probe("q"), 0, "simultaneous D change is not captured");
  assert.equal(sim.state("ff"), 0);
});

test("DFF: uninitialised powers up X; asynchronous CLR and PRE", () => {
  const doc = D(
    [E("c", "input"), E("clr", "input"), E("pre", "input"), E("one", "const1"), E("ff", "dff", { clr: true, pre: true })],
    [W("one.Y", "ff.D"), W("c.Y", "ff.CLK"), W("clr.Y", "ff.CLR"), W("pre.Y", "ff.PRE")],
  );
  const sim = createSim(doc);
  sim.settle();
  assert.equal(sim.probe("ff.Q"), "X");
  assert.equal(sim.probe("ff.QN"), "X");
  sim.setInput("clr", 1);
  sim.settle();
  assert.deepEqual([sim.probe("ff.Q"), sim.probe("ff.QN")], [0, 1]);
  sim.setInput("c", 1);
  sim.settle();
  assert.equal(sim.probe("ff.Q"), 0, "CLR overrides the clock");
  sim.setInput("clr", 0);
  sim.setInput("pre", 1);
  sim.settle();
  assert.equal(sim.probe("ff.Q"), 1);
});

test("divide-by-2: Q toggles at half the clock frequency over 20 cycles", () => {
  const ex = exampleById("dff-divider")!;
  const sim = createSim(ex.doc);
  const period = 8;
  sim.run(4 + 20 * period + 1); // edges at 4, 12, … 164; +1 tick for the last clock-to-Q delay
  const risingEdges = (ch: ReadonlyArray<{ v: Logic }>) => ch.reduce((n, c, i) => n + (i > 0 && c.v === 1 && ch[i - 1].v === 0 ? 1 : 0), 0);
  const clk = sim.trace("clk");
  const q = sim.trace("q");
  assert.equal(risingEdges(clk), 21);
  assert.equal(risingEdges(q), 11); // Q rises on every other clock edge (from 0 at power-up)
  // Q changes exactly 1 tick (the clock-to-Q delay) after each clock rising edge
  const qTimes = q.slice(1).map((c) => c.t);
  assert.deepEqual(qTimes.slice(0, 4), [5, 13, 21, 29]);
  // Q period = 2 × clock period
  const qRise = q.filter((c, i) => i > 0 && c.v === 1).map((c) => c.t);
  assert.ok(qRise.slice(1).every((t, i) => t - qRise[i] === 2 * period));
});

test("2-bit counter counts 0, 1, 2, 3, 0 and clears asynchronously", () => {
  const ex = exampleById("counter-2bit")!;
  const sim = createSim(ex.doc);
  const count = () => (sim.probe("q1") as number) * 2 + (sim.probe("q0") as number);
  const seq: number[] = [count()];
  for (let k = 0; k < 5; k++) {
    sim.run(4 + k * 8 + 3); // 3 ticks after each rising edge (edges at 4, 12, 20, …)
    seq.push(count());
  }
  assert.deepEqual(seq, [0, 1, 2, 3, 0, 1]);
  sim.setInput("rst", 1);
  sim.step(2);
  assert.equal(count(), 0, "RST clears both flip-flops");
});

// ---------- loops, diagnostics, determinism ----------

test("ring of 3 NOTs oscillates: diagnosed within the event cap", () => {
  const doc = D([E("n1", "not", { init: 0 }), E("n2", "not"), E("n3", "not")], [W("n1.Y", "n2.A"), W("n2.Y", "n3.A"), W("n3.Y", "n1.A")]);
  const v = validateLogic(doc);
  assert.equal(v.netlist.loops.length, 1);
  assert.deepEqual([...v.netlist.loops[0]], ["n1", "n2", "n3"]);
  const sim = createSim(doc, { maxEvents: 500 });
  const r = sim.settle();
  assert.equal(r.settled, false);
  assert.ok(r.events <= 502, `stopped at the cap (${r.events})`);
  const osc = sim.diagnostics().find((d) => d.code === "oscillation");
  assert.ok(osc, "oscillation diagnostic");
  assert.equal(osc.severity, "error");
  assert.equal(osc.nets?.length, 3);
  // the period of a 3-stage ring with unit delays is 6 ticks
  const t = sim.trace("n1").slice(-3).map((c) => c.t);
  assert.equal(t[2] - t[0], 6);
});

test("gated ring oscillator example: quiet while EN = 0, oscillates when EN = 1", () => {
  const ex = exampleById("ring-oscillator")!;
  const sim = createSim(ex.doc, { maxEvents: 300 });
  assert.ok(sim.settle().settled);
  assert.equal(sim.probe("y"), 1);
  sim.setInput("en", 1);
  assert.equal(sim.settle().settled, false);
  assert.ok(sim.diagnostics().some((d) => d.code === "oscillation"));
  sim.setInput("en", 0);
  assert.ok(sim.settle().settled, "disabling stops it");
  assert.ok(!sim.diagnostics().some((d) => d.code === "oscillation"), "the diagnostic clears once it settles");
});

test("floating input reads X and is reported as an unresolved input", () => {
  const doc = D([E("a", "input", { value: 1 }), E("g", "and"), E("y", "output")], [W("a.Y", "g.A"), W("g.Y", "y.A")]);
  const v = validateLogic(doc);
  assert.ok(v.ok, "a warning, not an error");
  const w = v.diagnostics.find((d) => d.code === "unresolved-input");
  assert.ok(w);
  assert.equal(w.severity, "warning");
  assert.match(w.message, /Unresolved input: G\.B/);
  const sim = createSim(doc);
  sim.settle();
  assert.equal(sim.probe("g.B"), "Z", "the undriven net is Z");
  assert.equal(sim.probe("y"), "X", "and reads as X");
  sim.setInput("a", 0);
  sim.settle();
  assert.equal(sim.probe("y"), 0);
});

test("multiple drivers on a net is an error and the simulator refuses", () => {
  const doc = D([E("a", "input"), E("b", "input"), E("y", "output")], [W("a.Y", "y.A"), W("b.Y", "y.A")]);
  const v = validateLogic(doc);
  assert.equal(v.ok, false);
  assert.ok(v.diagnostics.some((d) => d.code === "multiple-drivers" && d.severity === "error"));
  assert.throws(() => createSim(doc), (e: unknown) => e instanceof DigitalError && e.diagnostics.some((d) => d.code === "multiple-drivers"));
});

test("unsupported kinds, bad pins and bad parameters are errors", () => {
  const v1 = validateLogic(D([E("u", "opamp")], []));
  assert.ok(v1.diagnostics.some((d) => d.code === "unsupported"));
  const v2 = validateLogic(D([E("a", "input"), E("g", "not")], [W("a.Y", "g.Q")]));
  assert.ok(v2.diagnostics.some((d) => d.code === "bad-wire"));
  const v3 = validateLogic(D([E("g", "and", { inputs: 5 }), E("c", "clock", { period: 1 })], []));
  assert.equal(v3.diagnostics.filter((d) => d.code === "invalid-param").length, 2);
  assert.throws(() => createSim(D([E("u", "opamp")], [])), DigitalError);
});

test("truth tables refuse sequential circuits and more than 10 inputs", () => {
  assert.throws(() => truthTable(exampleById("dff-divider")!.doc, [], ["q"]), /combinational/);
  const ids = Array.from({ length: 11 }, (_, i) => `i${i}`);
  const big = D([...ids.map((id) => E(id, "input")), E("y", "output")], [W("i0.Y", "y.A")]);
  assert.throws(() => truthTable(big, ids, ["y"]), /At most 10/);
});

test("deterministic: the same input sequence gives an identical history", () => {
  const runOnce = () => {
    const sim = createSim(exampleById("counter-2bit")!.doc);
    sim.run(30);
    sim.setInput("rst", 1);
    sim.step(5);
    sim.setInput("rst", 0);
    sim.run(90);
    const m = createSim(exampleById("mux-2to1")!.doc);
    for (const [s, a, b] of [[0, 1, 0], [1, 1, 0], [1, 0, 1], [0, 0, 1]] as const) {
      m.setInput("s", s);
      m.setInput("a", a);
      m.setInput("b", b);
      m.settle();
      m.step(3);
    }
    return JSON.stringify([sim.history(), m.history()]);
  };
  assert.equal(runOnce(), runOnce());
});

test("mux glitch: unequal path delays produce a visible hazard in the history", () => {
  const m = createSim(exampleById("mux-2to1")!.doc);
  m.setInput("a", 1);
  m.setInput("b", 1);
  m.setInput("s", 1);
  m.settle();
  m.step(2);
  const before = m.trace("y").length;
  m.setInput("s", 0); // D0 path goes through the extra inverter
  m.settle();
  const after = m.trace("y").slice(before);
  assert.deepEqual(after.map((c) => c.v), [0, 1], "a 1-tick static-1 hazard");
  assert.equal(m.probe("y"), 1);
});

test("history and valueAt", () => {
  const sim = createSim(exampleById("dff-divider")!.doc);
  sim.run(30);
  const h = sim.history();
  const q = h["ff.Q"];
  assert.ok(q && q[0].t === 0);
  assert.equal(valueAt(q, 4), 0);
  assert.equal(valueAt(q, 5), 1);
  assert.equal(valueAt(q, 12), 1);
  assert.equal(valueAt(q, 13), 0);
  assert.throws(() => sim.run(10), RangeError);
});

test("serialization round trip, and malformed or future documents", () => {
  for (const ex of DIGITAL_EXAMPLES) {
    const text = serializeLogic(ex.doc);
    const back = parseLogic(text);
    assert.ok(back.ok, ex.id);
    assert.deepEqual(back.doc, ex.doc);
    assert.ok(validateLogic(back.doc).ok, `${ex.id} validates`);
  }
  assert.equal(parseLogic("{").ok, false);
  assert.equal(parseLogic({ schema: "nexus.circuit", version: 1 }).ok, false);
  const future = parseLogic({ ...DIGITAL_EXAMPLES[0].doc, version: 2 });
  assert.ok(!future.ok && /newer/.test(future.error));
});

test("every example: kind matches the netlist, inputs and probes resolve, and it simulates", () => {
  for (const ex of DIGITAL_EXAMPLES) {
    const v = validateLogic(ex.doc);
    assert.ok(v.ok, ex.id);
    assert.ok(!v.diagnostics.some((d) => d.code === "unresolved-input"), `${ex.id}: no floating inputs`);
    assert.equal(v.netlist.sequential, ex.kind === "sequential", ex.id);
    const sim = createSim(ex.doc);
    for (const p of [...ex.probes, ...ex.outputs]) assert.ok(sim.netOf(p), `${ex.id}: ${p}`);
    for (const i of ex.inputs) assert.ok(sim.inputValue(i) !== undefined, `${ex.id}: ${i}`);
    sim.run(40);
  }
});
