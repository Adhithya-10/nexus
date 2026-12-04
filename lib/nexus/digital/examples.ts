// Example logic circuits for the Digital Logic lab. Positions are schematic coordinates on a 10-unit grid (the lab's
// symbols put pins on that grid); wire `via` points are hand-routed corners for clean drawings.

import { LOGIC_SCHEMA, LOGIC_VERSION, type LogicDoc, type LogicElement, type LogicParams, type LogicPoint, type LogicWire } from "./model.ts";

export type DigitalExample = {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  /** combinational: a truth table applies; sequential: has state (flip-flops, a clock or a feedback loop). */
  readonly kind: "combinational" | "sequential";
  readonly doc: LogicDoc;
  /** Input element ids, most significant first (truth table column order). */
  readonly inputs: ReadonlyArray<string>;
  /** Output element ids. */
  readonly outputs: ReadonlyArray<string>;
  /** Net targets (element ids or pin keys) probed in the analyser by default. */
  readonly probes: ReadonlyArray<string>;
  /** A note shown with the example. */
  readonly note: string;
};

const el = (id: string, kind: LogicElement["kind"], ref: string, x: number, y: number, params?: LogicParams): LogicElement => ({ id, kind, ref, pos: { x, y }, ...(params ? { params } : {}) });

const pin = (s: string) => {
  const [el, p] = s.split(".");
  return { el, pin: p };
};

function wires(list: ReadonlyArray<readonly [string, string, ReadonlyArray<readonly [number, number]>?]>): LogicWire[] {
  return list.map(([a, b, via], i) => ({ id: `w${i + 1}`, a: pin(a), b: pin(b), ...(via ? { via: via.map(([x, y]): LogicPoint => ({ x, y })) } : {}) }));
}

const doc = (id: string, name: string, elements: LogicElement[], ws: LogicWire[]): LogicDoc => ({ schema: LOGIC_SCHEMA, version: LOGIC_VERSION, id, name, elements, wires: ws });

const halfAdder = doc(
  "half-adder",
  "Half adder",
  [
    el("a", "input", "A", 40, 40),
    el("b", "input", "B", 40, 170),
    el("u1", "xor", "U1", 220, 40),
    el("u2", "and", "U2", 220, 120),
    el("sum", "output", "SUM", 380, 50),
    el("carry", "output", "CARRY", 380, 130),
  ],
  wires([
    ["a.Y", "u1.A"],
    ["a.Y", "u2.A", [[130, 50], [130, 130]]],
    ["b.Y", "u1.B", [[160, 180], [160, 70]]],
    ["b.Y", "u2.B", [[180, 180], [180, 150]]],
    ["u1.Y", "sum.A"],
    ["u2.Y", "carry.A"],
  ]),
);

const fullAdder = doc(
  "full-adder",
  "Full adder",
  [
    el("a", "input", "A", 40, 40),
    el("b", "input", "B", 40, 100),
    el("cin", "input", "CIN", 40, 240),
    el("x1", "xor", "U1", 200, 40),
    el("a1", "and", "U2", 200, 130),
    el("x2", "xor", "U3", 360, 50),
    el("a2", "and", "U4", 360, 200),
    el("o1", "or", "U5", 480, 160),
    el("s", "output", "SUM", 540, 60),
    el("cout", "output", "COUT", 600, 170),
  ],
  wires([
    ["a.Y", "x1.A"],
    ["b.Y", "x1.B", [[150, 110], [150, 70]]],
    ["a.Y", "a1.A", [[130, 50], [130, 140]]],
    ["b.Y", "a1.B", [[160, 110], [160, 160]]],
    ["x1.Y", "x2.A"],
    ["cin.Y", "x2.B", [[320, 250], [320, 80]]],
    ["x1.Y", "a2.A", [[300, 60], [300, 210]]],
    ["cin.Y", "a2.B", [[320, 250], [320, 230]]],
    ["a1.Y", "o1.A", [[450, 150], [450, 170]]],
    ["a2.Y", "o1.B", [[450, 220], [450, 190]]],
    ["x2.Y", "s.A"],
    ["o1.Y", "cout.A"],
  ]),
);

const mux = doc(
  "mux-2to1",
  "2:1 multiplexer",
  [
    el("a", "input", "D0", 40, 40),
    el("b", "input", "D1", 40, 140),
    el("s", "input", "SEL", 40, 240),
    el("n1", "not", "U1", 160, 230),
    el("g1", "and", "U2", 280, 40),
    el("g2", "and", "U3", 280, 140),
    el("g3", "or", "U4", 420, 90),
    el("y", "output", "Y", 560, 100),
  ],
  wires([
    ["a.Y", "g1.A"],
    ["b.Y", "g2.A"],
    ["s.Y", "n1.A"],
    ["s.Y", "g2.B", [[120, 250], [120, 170]]],
    ["n1.Y", "g1.B", [[240, 250], [240, 70]]],
    ["g1.Y", "g3.A", [[380, 60], [380, 100]]],
    ["g2.Y", "g3.B", [[380, 160], [380, 120]]],
    ["g3.Y", "y.A"],
  ]),
);

const srLatch = doc(
  "sr-latch-nand",
  "SR latch (NAND)",
  [
    el("sn", "input", "S̅", 40, 40, { value: 1 }),
    el("rn", "input", "R̅", 40, 180, { value: 1 }),
    el("u1", "nand", "U1", 200, 40),
    el("u2", "nand", "U2", 200, 160),
    el("q", "output", "Q", 360, 50),
    el("qn", "output", "Q̅", 360, 170),
  ],
  wires([
    ["sn.Y", "u1.A"],
    ["rn.Y", "u2.B"],
    ["u1.Y", "u2.A", [[300, 60], [300, 110], [160, 110], [160, 170]]],
    ["u2.Y", "u1.B", [[310, 180], [310, 130], [150, 130], [150, 70]]],
    ["u1.Y", "q.A"],
    ["u2.Y", "qn.A"],
  ]),
);

const divider = doc(
  "dff-divider",
  "Divide-by-2 (D flip-flop)",
  [
    el("clk", "clock", "CLK", 40, 100, { period: 8, phase: 4, duty: 0.5 }),
    el("ff", "dff", "FF1", 180, 60, { init: 0 }),
    el("q", "output", "Q", 320, 70),
  ],
  wires([
    ["clk.Y", "ff.CLK", [[130, 110], [130, 120]]],
    ["ff.QN", "ff.D", [[260, 120], [260, 170], [140, 170], [140, 80]]],
    ["ff.Q", "q.A"],
  ]),
);

const counter = doc(
  "counter-2bit",
  "2-bit counter",
  [
    el("clk", "clock", "CLK", 20, 140, { period: 8, phase: 4, duty: 0.5 }),
    el("rst", "input", "RST", 20, 330, { value: 0 }),
    el("ff0", "dff", "FF0", 260, 40, { init: 0, clr: true }),
    el("ff1", "dff", "FF1", 260, 200, { init: 0, clr: true }),
    el("x1", "xor", "U1", 360, 120),
    el("q0", "output", "Q0", 420, 50),
    el("q1", "output", "Q1", 420, 210),
  ],
  wires([
    ["clk.Y", "ff0.CLK", [[200, 150], [200, 100]]],
    ["clk.Y", "ff1.CLK", [[200, 150], [200, 260]]],
    ["ff0.QN", "ff0.D", [[350, 100], [350, 20], [220, 20], [220, 60]]],
    ["ff0.Q", "x1.A", [[330, 60], [330, 130]]],
    ["ff1.Q", "x1.B", [[330, 220], [330, 150]]],
    ["x1.Y", "ff1.D", [[460, 140], [460, 180], [220, 180], [220, 220]]],
    ["ff0.Q", "q0.A"],
    ["ff1.Q", "q1.A"],
    ["rst.Y", "ff1.CLR", [[290, 340]]],
    ["rst.Y", "ff0.CLR", [[180, 340], [180, 160], [290, 160]]],
  ]),
);

const parity = doc(
  "parity-3",
  "3-bit parity (XOR)",
  [
    el("a", "input", "A", 40, 40),
    el("b", "input", "B", 40, 100),
    el("c", "input", "C", 40, 160),
    el("u1", "xor", "U1", 200, 40, { inputs: 3 }),
    el("p", "output", "P", 340, 60),
  ],
  wires([
    ["a.Y", "u1.A"],
    ["b.Y", "u1.B", [[140, 110], [140, 70]]],
    ["c.Y", "u1.C", [[160, 170], [160, 90]]],
    ["u1.Y", "p.A"],
  ]),
);

const ring = doc(
  "ring-oscillator",
  "Ring oscillator (gated)",
  [
    el("en", "input", "EN", 40, 40, { value: 0 }),
    el("u1", "nand", "U1", 160, 40),
    el("u2", "not", "U2", 300, 40),
    el("u3", "not", "U3", 420, 40),
    el("y", "output", "OSC", 560, 50),
  ],
  wires([
    ["en.Y", "u1.A"],
    ["u1.Y", "u2.A"],
    ["u2.Y", "u3.A"],
    ["u3.Y", "u1.B", [[500, 60], [500, 120], [130, 120], [130, 70]]],
    ["u3.Y", "y.A"],
  ]),
);

export const DIGITAL_EXAMPLES: ReadonlyArray<DigitalExample> = [
  {
    id: "half-adder",
    name: "Half adder",
    summary: "SUM = A ⊕ B, CARRY = A · B.",
    kind: "combinational",
    doc: halfAdder,
    inputs: ["a", "b"],
    outputs: ["sum", "carry"],
    probes: ["a", "b", "sum", "carry"],
    note: "Adds two bits. The XOR gives the sum bit; the AND gives the carry into the next column.",
  },
  {
    id: "full-adder",
    name: "Full adder",
    summary: "SUM = A ⊕ B ⊕ CIN, COUT = A·B + CIN·(A ⊕ B).",
    kind: "combinational",
    doc: fullAdder,
    inputs: ["a", "b", "cin"],
    outputs: ["s", "cout"],
    probes: ["a", "b", "cin", "s", "cout"],
    note: "Two half adders and an OR. Chain COUT to the next stage's CIN for a ripple-carry adder; each stage adds gate delays.",
  },
  {
    id: "mux-2to1",
    name: "2:1 multiplexer",
    summary: "Y = D0 when SEL = 0, D1 when SEL = 1.",
    kind: "combinational",
    doc: mux,
    inputs: ["s", "b", "a"],
    outputs: ["y"],
    probes: ["s", "a", "b", "y"],
    note: "Y = D0·SEL̅ + D1·SEL. The inverter adds a tick of delay on one path, so switching SEL can briefly glitch Y (watch the analyser).",
  },
  {
    id: "sr-latch-nand",
    name: "SR latch (NAND)",
    summary: "Active-low set and reset; holds its state when both are HIGH.",
    kind: "sequential",
    doc: srLatch,
    inputs: ["sn", "rn"],
    outputs: ["q", "qn"],
    probes: ["sn", "rn", "q", "qn"],
    note: "Cross-coupled NANDs form a feedback loop that stores one bit. Q starts as X (a real latch powers up unknown) until you set (S̅ = 0) or reset (R̅ = 0). S̅ = R̅ = 0 forces Q = Q̅ = 1, the invalid state.",
  },
  {
    id: "dff-divider",
    name: "Divide-by-2",
    summary: "A D flip-flop with Q̅ fed back to D toggles on every rising clock edge.",
    kind: "sequential",
    doc: divider,
    inputs: [],
    outputs: ["q"],
    probes: ["clk", "q"],
    note: "Q toggles on each rising edge, so its frequency is half the clock's. The flip-flop starts at Q = 0 (init), as after a power-on reset.",
  },
  {
    id: "counter-2bit",
    name: "2-bit counter",
    summary: "Synchronous binary counter: Q1Q0 = 0, 1, 2, 3, 0 …",
    kind: "sequential",
    doc: counter,
    inputs: ["rst"],
    outputs: ["q0", "q1"],
    probes: ["clk", "q0", "q1", "rst"],
    note: "FF0 toggles every edge; FF1 toggles when Q0 = 1 (D1 = Q1 ⊕ Q0). RST is an asynchronous, active-HIGH clear on both flip-flops.",
  },
  {
    id: "parity-3",
    name: "3-bit parity",
    summary: "P = A ⊕ B ⊕ C: HIGH when an odd number of inputs are HIGH.",
    kind: "combinational",
    doc: parity,
    inputs: ["a", "b", "c"],
    outputs: ["p"],
    probes: ["a", "b", "c", "p"],
    note: "A 3-input XOR is the odd-parity function. Append P to the data so the total count of 1s is even; a single flipped bit then shows up as a parity error.",
  },
  {
    id: "ring-oscillator",
    name: "Ring oscillator",
    summary: "A NAND and two inverters in a loop: oscillates while EN = 1.",
    kind: "sequential",
    doc: ring,
    inputs: ["en"],
    outputs: ["y"],
    probes: ["en", "y"],
    note: "An odd number of inversions in a loop never settles. With 3 gates of 1 tick each, the output period is 6 ticks. The simulator reports it as an oscillation because it never reaches rest.",
  },
];

export const exampleById = (id: string): DigitalExample | undefined => DIGITAL_EXAMPLES.find((e) => e.id === id);
