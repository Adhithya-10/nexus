// Transient-analysis example circuits. Same shape as templates.ts (built with the user's own editing commands, wired on
// BOTH the breadboard and the schematic so neither view shows ratsnest), plus the analysis settings that go with each
// and the traces worth plotting. Nets that are plotted carry net labels (VIN, VC, VL, VOUT), so their names are stable.

import { railX } from "./board.ts";
import { addPart, addWire, tapWire } from "./edit.ts";
import { emptyDoc, type CircuitDoc, type End, type ParamValue, type Rot } from "./model.ts";
import type { Template } from "./templates.ts";
import type { TranConfig } from "../sim/transient.ts";

export type TranTemplate = Template & {
  /** One paragraph: what the circuit shows and the closed-form answer to compare with. */
  readonly description: string;
  /** Default transient settings. */
  readonly analysis: TranConfig;
  /** Net names to plot (labelled nets). */
  readonly plot: ReadonlyArray<string>;
  /** Part references whose current is worth plotting. */
  readonly plotCurrents?: ReadonlyArray<string>;
};

const RED = "#e5484d";
const BLACK = "#1f2937";

/** The same construction helper as templates.ts (not exported there), plus net labels on a tapped wire. */
class Builder {
  doc: CircuitDoc = emptyDoc();
  private ids = new Map<string, string>();
  part(ref: string, kind: string, params: Record<string, ParamValue>, sch: [number, number, Rot?], bb?: [number, number, Rot?]) {
    const r = addPart(this.doc, kind, { ref, params, sch: { x: sch[0], y: sch[1], rot: sch[2] ?? 0 }, bb: bb ? { x: bb[0], y: bb[1], rot: bb[2] ?? 0 } : undefined });
    if (!r.ok || !r.id) throw new Error(`template: ${ref}: ${r.message}`);
    if (r.message && bb && kind !== "vsource" && kind !== "isource" && kind !== "ground") throw new Error(`template: ${ref}: ${r.message}`);
    this.doc = r.doc;
    this.ids.set(ref, r.id);
    return this;
  }
  private end(s: string): End {
    if (s.startsWith("@")) return { t: "node", node: s.slice(1) };
    const dot = s.indexOf(".");
    if (dot > 0) return { t: "pin", part: this.ids.get(s.slice(0, dot))!, pin: s.slice(dot + 1) };
    return { t: "hole", hole: s };
  }
  bb(a: string, b: string, colour = "#f5c542") {
    const r = addWire(this.doc, this.end(a), this.end(b), { bb: { colour } });
    if (!r.ok) throw new Error(`template wire ${a}–${b}: ${r.message}`);
    this.doc = r.doc;
    return this;
  }
  sch(a: string, b: string, points: Array<[number, number]> = []) {
    const r = addWire(this.doc, this.end(a), this.end(b), { sch: { points } });
    if (!r.ok) throw new Error(`template wire ${a}–${b}: ${r.message}`);
    this.doc = r.doc;
    return r.id!;
  }
  /** Taps schematic wire `wire` at (x, y) and runs a short wire up to a new net label `name` at (x, y − 3). */
  label(ref: string, name: string, wire: string, x: number, y: number) {
    this.part(ref, "label", { name }, [x, y - 3]);
    const r = tapWire(this.doc, wire, x, y);
    if (!r.ok) throw new Error(`template tap: ${r.message}`);
    this.doc = r.doc;
    this.sch(`@${r.id}`, `${ref}.net`);
    return this;
  }
  /** Bench supply and ground beside the board, wired to the top rails (as in templates.ts). */
  bench(volts: number) {
    this.part("V1", "vsource", { voltage: volts }, [6, 14], [-10, -3]);
    this.part("GND1", "ground", {}, [6, 21], [-5, -3]);
    this.bb("V1.pos", "tp1", RED).bb("V1.neg", "tn1", BLACK).bb("GND1.gnd", "tn2", BLACK);
    this.sch("V1.neg", "GND1.gnd");
    return this;
  }
}

const rail = (row: "tp" | "tn", col: number) => {
  let best = 1;
  for (let k = 1; k <= 50; k++) if (Math.abs(railX(k) - col) < Math.abs(railX(best) - col)) best = k;
  return `${row}${best}`;
};

/**
 * Source → R1 → node VC → C1 → ground. R1 c10–c14, C1 d14–d16, column 16 returns to the blue rail.
 * Schematic: V1 at the left, R1 across the top, C1 standing at x = 24.
 */
function rcCircuit(volts: number, r: number, c: number, outName: string): CircuitDoc {
  const b = new Builder().bench(volts);
  b.part("R1", "resistor", { resistance: r }, [16, 8], [10, 5]);
  b.part("C1", "capacitor", { capacitance: c }, [24, 12, 90], [14, 6]);
  b.part("GND2", "ground", {}, [24, 18]);
  b.bb(rail("tp", 10), "a10", RED).bb("a16", rail("tn", 16), BLACK);
  const wIn = b.sch("V1.pos", "R1.1", [[6, 8]]);
  const wOut = b.sch("R1.2", "C1.1", [[24, 8]]);
  b.sch("C1.2", "GND2.gnd");
  b.label("NL1", "VIN", wIn, 9, 8);
  b.label("NL2", outName, wOut, 22, 8);
  return b.doc;
}

export const TRAN_TEMPLATES: ReadonlyArray<TranTemplate> = [
  {
    id: "tran-rc-charge",
    name: "RC charging",
    blurb: "A 5 V step charges 1 µF through 1 kΩ: τ = RC = 1 ms.",
    description:
      "V1 steps from 0 V to 5 V at t = 0 (the operating point is taken just before the step, so C1 starts empty). The capacitor voltage follows VC = 5·(1 − e^(−t/τ)) with τ = R·C = 1 ms: 3.161 V after one time constant, 4.966 V after five. The current starts at 5 mA and decays with the same τ.",
    level: "Beginner",
    expect: "VC(1 ms) = 3.1606 V (63.2 %), VC(5 ms) = 4.9663 V (99.3 %). The current starts at 5 V / 1 kΩ = 5 mA.",
    steps: [
      "V1 is a step source: 0 V before t = 0 and 5 V after.",
      "Run the transient and read VC at 1 ms: it has reached 63.2 % of 5 V.",
      "Double R1 or C1 and the curve stretches: τ = R·C.",
    ],
    build: () => rcCircuit(5, 1000, 1e-6, "VC"),
    analysis: { tStop: 5e-3, tStep: 1e-6, method: "trap", initial: "op", sources: { V1: { kind: "step", v0: 0, v1: 5, tDelay: 0 } } },
    plot: ["VIN", "VC"],
    plotCurrents: ["C1"],
  },
  {
    id: "tran-rc-discharge",
    name: "RC discharging",
    blurb: "C1 starts at 5 V and empties through 1 kΩ into a 0 V source.",
    description:
      "The source is held at 0 V, so it is effectively a wire to ground; C1 starts charged to 5 V (a user initial condition). It discharges through R1 as VC = 5·e^(−t/τ), τ = 1 ms: 1.839 V after one time constant, 33.7 mV after five. The current flows backwards (out of C1) and decays with the same τ.",
    level: "Beginner",
    expect: "VC(1 ms) = 1.8394 V (36.8 % of 5 V), VC(5 ms) = 33.69 mV.",
    steps: [
      "The initial condition C1 = 5 V says the capacitor was charged before t = 0.",
      "Run the transient: VC falls to 36.8 % of 5 V after τ = 1 ms.",
      "The energy ½·C·V² = 12.5 µJ ends up as heat in R1.",
    ],
    build: () => rcCircuit(0, 1000, 1e-6, "VC"),
    analysis: { tStop: 5e-3, tStep: 1e-6, method: "trap", initial: "uic", ic: { C1: 5 } },
    plot: ["VC"],
    plotCurrents: ["C1"],
  },
  {
    id: "tran-rl-rise",
    name: "RL current rise",
    blurb: "A 5 V step into 100 Ω and 10 mH: the current rises with τ = L/R = 100 µs.",
    description:
      "V1 steps from 0 V to 5 V at t = 0. The inductor resists the change in current, so i = (V/R)·(1 − e^(−t·R/L)) rises towards 50 mA with τ = L/R = 100 µs, while the inductor voltage VL starts at 5 V and decays to 0.",
    level: "Intermediate",
    expect: "I(100 µs) = 31.61 mA, I(500 µs) = 49.66 mA. VL(0⁺) = 5 V, falling to 1.839 V at 100 µs.",
    steps: [
      "Run and plot the current in L1: it starts at 0, not at V/R.",
      "Read VL: the whole 5 V appears across the inductor at first.",
      "Raise R1 and the current settles faster but lower: τ = L/R, I∞ = V/R.",
    ],
    build: () => {
      const b = new Builder().bench(5);
      b.part("R1", "resistor", { resistance: 100 }, [16, 8], [10, 5]);
      b.part("L1", "inductor", { inductance: 0.01 }, [24, 12, 90], [14, 6]);
      b.part("GND2", "ground", {}, [24, 19]);
      b.bb(rail("tp", 10), "a10", RED).bb("a18", rail("tn", 18), BLACK);
      const wIn = b.sch("V1.pos", "R1.1", [[6, 8]]);
      const wOut = b.sch("R1.2", "L1.1", [[24, 8]]);
      b.sch("L1.2", "GND2.gnd");
      b.label("NL1", "VIN", wIn, 9, 8);
      b.label("NL2", "VL", wOut, 22, 8);
      return b.doc;
    },
    analysis: { tStop: 5e-4, tStep: 1e-7, method: "trap", initial: "op", sources: { V1: { kind: "step", v0: 0, v1: 5, tDelay: 0 } } },
    plot: ["VIN", "VL"],
    plotCurrents: ["L1"],
  },
  {
    id: "tran-rlc-step",
    name: "Series RLC step response",
    blurb: "10 Ω, 10 mH and 1 µF: an underdamped ring at about 1.59 kHz.",
    description:
      "A 5 V step drives a series RLC. With α = R/2L = 500 s⁻¹ below ω0 = 1/√(LC) = 10 000 rad/s the circuit is underdamped: VC overshoots and rings at ωd = √(ω0² − α²) = 9987.5 rad/s (1.5896 kHz, period 0.629 ms) inside an envelope that decays as e^(−αt) (time constant 2 ms).",
    level: "Intermediate",
    expect: "First peak 5·(1 + e^(−απ/ωd)) = 9.27 V at t = π/ωd = 0.315 ms (85.4 % overshoot); ringing period 0.629 ms; settles to 5 V.",
    steps: [
      "Run the transient and plot VC: it overshoots well above 5 V.",
      "Measure the time between two peaks: 2π/ωd ≈ 0.629 ms.",
      "Raise R1 to 200 Ω (critical damping) and the ringing disappears.",
    ],
    build: () => {
      const b = new Builder().bench(5);
      b.part("R1", "resistor", { resistance: 10 }, [16, 8], [10, 5]);
      b.part("L1", "inductor", { inductance: 0.01 }, [27, 8], [14, 6]);
      b.part("C1", "capacitor", { capacitance: 1e-6 }, [34, 12, 90], [18, 5]);
      b.part("GND2", "ground", {}, [34, 18]);
      b.bb(rail("tp", 10), "a10", RED).bb("a20", rail("tn", 20), BLACK);
      const wIn = b.sch("V1.pos", "R1.1", [[6, 8]]);
      b.sch("R1.2", "L1.1");
      const wOut = b.sch("L1.2", "C1.1", [[34, 8]]);
      b.sch("C1.2", "GND2.gnd");
      b.label("NL1", "VIN", wIn, 9, 8);
      b.label("NL2", "VC", wOut, 32, 8);
      return b.doc;
    },
    analysis: { tStop: 1e-2, tStep: 1e-6, method: "trap", initial: "op", sources: { V1: { kind: "step", v0: 0, v1: 5, tDelay: 0 } } },
    plot: ["VIN", "VC"],
    plotCurrents: ["L1"],
  },
  {
    id: "tran-rc-square",
    name: "Square wave into an RC low-pass",
    blurb: "A 1 kHz, 0–5 V square wave through 1 kΩ into 100 nF (τ = 100 µs).",
    description:
      "V1 is a pulse source (0 V to 5 V, 1 µs edges, 1 ms period, 50 % duty). The RC low-pass rounds each edge into an exponential with τ = 100 µs; with half a period equal to 5τ the output almost reaches each level before the next edge. Lower R1 or C1 and the corners sharpen; raise them and the output becomes a small triangle around 2.5 V.",
    level: "Intermediate",
    expect: "Within each half period VOUT approaches the input level as e^(−t/100 µs): 99.3 % of the way after 500 µs.",
    steps: [
      "Plot VIN and VOUT together: every edge of the square wave becomes an exponential.",
      "Change C1 to 1 µF (τ = 1 ms): the output becomes a triangle with a ripple of about 1.2 V around 2.5 V.",
    ],
    build: () => rcCircuit(5, 1000, 1e-7, "VOUT"),
    analysis: {
      tStop: 3e-3,
      tStep: 1e-6,
      method: "trap",
      initial: "op",
      sources: { V1: { kind: "pulse", v1: 0, v2: 5, td: 0, tr: 1e-6, tf: 1e-6, pw: 499e-6, per: 1e-3 } },
    },
    plot: ["VIN", "VOUT"],
  },
];

export const tranTemplateById = (id: string) => TRAN_TEMPLATES.find((t) => t.id === id);
