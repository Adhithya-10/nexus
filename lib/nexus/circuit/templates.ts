// The example circuits (six linear/diode circuits and an NPN transistor switch). Each is built with the same editing commands the user has, wired on BOTH the breadboard
// (seated parts and jumpers) and the schematic (routed wires), so the two views agree and neither shows ratsnest.

import { addPart, addWire, tapWire } from "./edit.ts";
import { emptyDoc, type CircuitDoc, type End, type ParamValue, type Rot } from "./model.ts";
import { holeAt, railX } from "./board.ts";

export type Template = {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  readonly level: "Beginner" | "Intermediate";
  readonly steps: ReadonlyArray<string>;
  /** What the analytical answer is, for the learner to check against the solver. */
  readonly expect: string;
  readonly build: () => CircuitDoc;
};

const RED = "#e5484d";
const BLACK = "#1f2937";
const YELLOW = "#f5c542";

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
  bb(a: string, b: string, colour = YELLOW) {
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
  /** Taps a schematic wire at (x, y) and wires the new junction to `to`. */
  tap(wire: string, x: number, y: number, to: string, points: Array<[number, number]> = []) {
    const r = tapWire(this.doc, wire, x, y);
    if (!r.ok) throw new Error(`template tap: ${r.message}`);
    this.doc = r.doc;
    this.sch(`@${r.id}`, to, points);
    return this;
  }
  /** Bench supply and ground beside the board, wired to the top rails. */
  bench(volts: number) {
    this.part("V1", "vsource", { voltage: volts }, [6, 14], [-10, -3]);
    this.part("GND1", "ground", {}, [6, 21], [-5, -3]);
    this.bb("V1.pos", "tp1", RED).bb("V1.neg", "tn1", BLACK).bb("GND1.gnd", "tn2", BLACK);
    this.sch("V1.neg", "GND1.gnd");
    return this;
  }
}

/** The top-rail hole nearest a column (rails have a gap every five holes). */
const rail = (row: "tp" | "tn", col: number) => {
  let best = 1;
  for (let k = 1; k <= 50; k++) if (Math.abs(railX(k) - col) < Math.abs(railX(best) - col)) best = k;
  return `${row}${best}`;
};

export const TEMPLATES: ReadonlyArray<Template> = [
  {
    id: "led-resistor",
    name: "LED with series resistor",
    blurb: "A red LED and 330 Ω across 5 V: the first circuit everyone builds.",
    level: "Beginner",
    expect: "About 9 mA through the LED. The LED drops a little under 2 V, the resistor the rest (the model is a diode equation, not a fixed 2 V).",
    steps: [
      "The bench supply's + goes to the red top rail, − to the blue rail; the ground symbol marks the blue rail as 0 V.",
      "A jumper takes + from the rail to column 10. R1 bridges column 10 to column 14.",
      "The LED's long lead (anode) sits in column 14, its cathode in column 15, which returns to the blue rail.",
      "Press Run (or turn on Auto) and hover the LED: compare its current with (5 V − V_LED) / 330 Ω.",
      "Try 1 kΩ and then 100 Ω in the properties panel and watch the brightness and the warnings.",
    ],
    build: () => {
      const b = new Builder().bench(5);
      b.part("R1", "resistor", { resistance: 330 }, [16, 8], [10, 5]);
      b.part("D1", "led", { colour: "red" }, [28, 8], [14, 7]);
      b.part("GND2", "ground", {}, [34, 12]);
      b.bb(rail("tp", 10), "a10", RED).bb("a15", rail("tn", 15), BLACK);
      b.sch("V1.pos", "R1.1", [[6, 8]]);
      b.sch("R1.2", "D1.anode");
      b.sch("D1.cathode", "GND2.gnd", [[34, 8]]);
      return b.doc;
    },
  },
  {
    id: "series",
    name: "Series resistor network",
    blurb: "1 k, 2.2 k and 3.3 k in series on 9 V: one current, three drops.",
    level: "Beginner",
    expect: "I = 9 V / 6.5 kΩ = 1.385 mA. Drops: 1.385 V, 3.046 V and 4.569 V, which add up to 9 V (KVL).",
    steps: [
      "Follow the current from the red rail through R1, R2 and R3 back to the blue rail: there is only one path.",
      "Run the simulation and select each resistor: the current is the same in all three.",
      "Add the three voltage drops: they sum to the supply voltage (Kirchhoff's voltage law).",
    ],
    build: () => {
      const b = new Builder().bench(9);
      b.part("R1", "resistor", { resistance: 1000 }, [16, 8], [10, 5]);
      b.part("R2", "resistor", { resistance: 2200 }, [28, 8], [14, 4]);
      b.part("R3", "resistor", { resistance: 3300 }, [36, 13, 90], [18, 5]);
      b.part("GND2", "ground", {}, [36, 21]);
      b.bb(rail("tp", 10), "a10", RED).bb("a22", rail("tn", 22), BLACK);
      b.sch("V1.pos", "R1.1", [[6, 8]]);
      b.sch("R1.2", "R2.1");
      b.sch("R2.2", "R3.1", [[36, 8]]);
      b.sch("R3.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "parallel",
    name: "Parallel resistor network",
    blurb: "1 k, 2 k and 3 k in parallel on 12 V: one voltage, three currents.",
    level: "Beginner",
    expect: "Req = 545.45 Ω, total 22 mA, split 12 mA / 6 mA / 4 mA (KCL: they add up).",
    steps: [
      "All three resistors bridge the same two strips (columns 10 and 14), so they share both nodes.",
      "Run and compare each resistor's current with 12 V / R.",
      "Check the supply current equals the sum of the three (Kirchhoff's current law).",
    ],
    build: () => {
      const b = new Builder().bench(12);
      b.part("R1", "resistor", { resistance: 1000 }, [20, 8, 90], [10, 5]);
      b.part("R2", "resistor", { resistance: 2000 }, [28, 8, 90], [10, 6]);
      b.part("R3", "resistor", { resistance: 3000 }, [36, 8, 90], [10, 7]);
      b.part("GND2", "ground", {}, [20, 16]);
      b.bb(rail("tp", 10), "a10", RED).bb("a14", rail("tn", 14), BLACK);
      b.sch("V1.pos", "R1.1", [[6, 5]]);
      b.sch("R1.1", "R2.1");
      b.sch("R2.1", "R3.1");
      b.sch("R1.2", "R2.2");
      b.sch("R2.2", "R3.2");
      b.sch("R1.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "divider",
    name: "Voltage divider",
    blurb: "10 k over 4.7 k from 9 V. The output is labelled VOUT.",
    level: "Beginner",
    expect: "VOUT = 9 V × 4.7 k / 14.7 k = 2.878 V.",
    steps: [
      "R1 and R2 are in series; the output is the node between them (column 14), labelled VOUT.",
      "Run and read VOUT. Compare it with Vin × R2 / (R1 + R2).",
      "Use the multimeter in V mode between VOUT and 0, then switch to the 10 MΩ meter model and see how little it loads the divider.",
      "Change R2 in the schematic view: the breadboard and the result update together.",
    ],
    build: () => {
      const b = new Builder().bench(9);
      b.part("R1", "resistor", { resistance: 10000 }, [20, 10, 90], [10, 5]);
      b.part("R2", "resistor", { resistance: 4700 }, [20, 20, 90], [14, 4]);
      b.part("GND2", "ground", {}, [20, 27]);
      b.part("NL1", "label", { name: "VOUT" }, [26, 15]);
      b.bb(rail("tp", 10), "a10", RED).bb("a18", rail("tn", 18), BLACK);
      b.sch("V1.pos", "R1.1", [[6, 7]]);
      const mid = b.sch("R1.2", "R2.1");
      b.tap(mid, 20, 15, "NL1.net");
      b.sch("R2.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "switch-led",
    name: "Switch-controlled LED",
    blurb: "A switch in series with a resistor and LED. Click the switch to close it.",
    level: "Beginner",
    expect: "Open: no current anywhere. Closed: about 9 mA, the same as the LED circuit.",
    steps: [
      "The switch S1 sits between the + rail and the resistor.",
      "Run with S1 open: every current is zero and the LED is dark.",
      "Click S1 (or press Space with it selected) to close it, and run again.",
    ],
    build: () => {
      const b = new Builder().bench(5);
      b.part("S1", "switch", { closed: false }, [14, 8], [6, 5]);
      b.part("R1", "resistor", { resistance: 330 }, [24, 8], [8, 6]);
      b.part("D1", "led", { colour: "green" }, [34, 8], [12, 7]);
      b.part("GND2", "ground", {}, [40, 12]);
      b.bb(rail("tp", 6), "a6", RED).bb("a13", rail("tn", 13), BLACK);
      b.sch("V1.pos", "S1.1", [[6, 8]]);
      b.sch("S1.2", "R1.1");
      b.sch("R1.2", "D1.anode");
      b.sch("D1.cathode", "GND2.gnd", [[40, 8]]);
      return b.doc;
    },
  },
  {
    id: "wheatstone",
    name: "Wheatstone bridge",
    blurb: "Two dividers side by side. The bridge voltage A−B shows the imbalance.",
    level: "Intermediate",
    expect: "VA = 5 V, VB = 10 × 1.2 / 2.2 = 5.455 V, so VA − VB = −0.455 V. Set R4 to 1 kΩ to balance it (0 V).",
    steps: [
      "Left arm R1/R2 makes node A; right arm R3/R4 makes node B.",
      "Run and measure between A and B with the multimeter.",
      "Change R4 until A − B reads 0 V: the bridge is balanced when R1/R2 = R3/R4.",
    ],
    build: () => {
      const b = new Builder().bench(10);
      b.part("R1", "resistor", { resistance: 1000 }, [20, 9, 90], [10, 5]);
      b.part("R2", "resistor", { resistance: 1000 }, [20, 19, 90], [14, 4]);
      b.part("R3", "resistor", { resistance: 1000 }, [36, 9, 90], [30, 5]);
      b.part("R4", "resistor", { resistance: 1200 }, [36, 19, 90], [34, 4]);
      b.part("GND2", "ground", {}, [20, 26]);
      b.part("GND3", "ground", {}, [36, 26]);
      b.part("NL1", "label", { name: "A" }, [23, 14]);
      b.part("NL2", "label", { name: "B" }, [39, 14]);
      b.bb(rail("tp", 10), "a10", RED).bb("a18", rail("tn", 18), BLACK);
      b.bb(rail("tp", 30), "a30", RED).bb("a38", rail("tn", 38), BLACK);
      b.sch("V1.pos", "R1.1", [[6, 6]]);
      b.sch("R1.1", "R3.1");
      const a = b.sch("R1.2", "R2.1");
      const c = b.sch("R3.2", "R4.1");
      b.tap(a, 20, 14, "NL1.net");
      b.tap(c, 36, 14, "NL2.net");
      b.sch("R2.2", "GND2.gnd");
      b.sch("R4.2", "GND3.gnd");
      return b.doc;
    },
  },
  {
    id: "npn-led-switch",
    name: "NPN transistor LED switch",
    blurb: "A 2N3904 switches a red LED: a small base current through 10 kΩ controls the LED current in the collector.",
    level: "Intermediate",
    expect:
      "S1 closed: I_B ≈ (5 V − 0.7 V) / 10 kΩ ≈ 0.43 mA, enough to saturate Q1 (V_CE ≈ 0.1 V), so I_C ≈ (5 V − V_LED − V_CE) / 330 Ω ≈ 9 mA and the LED lights. S1 open: R3 pulls the base to 0 V, Q1 is cut off and I_C ≈ 0.",
    steps: [
      "The bench supply feeds the red rail. S1 connects + to the 10 kΩ base resistor R1; R3 (100 kΩ) holds the base at 0 V when S1 is open.",
      "Q1's leads are E-B-C from the left (flat side facing you): the emitter goes to the blue rail, the base to R1, the collector to the LED's cathode through the yellow jumper.",
      "R2 (330 Ω) and the LED sit between the red rail and the collector: this is the load the transistor switches.",
      "Run: Q1 shows saturation, V_CE about 0.1 V, and the LED current is (5 − V_LED − V_CE) / 330 Ω. Compare I_C with β·I_B: it is far smaller, which is what saturation means.",
      "Open S1 and run again: Q1 is in cutoff and the LED is dark. Try R1 = 1 MΩ to see the transistor leave saturation (forward-active, I_C ≈ β·I_B).",
    ],
    build: () => {
      const b = new Builder().bench(5);
      b.part("S1", "switch", { closed: true }, [14, 16], [5, 5]);
      b.part("R1", "resistor", { resistance: 10000 }, [22, 16], [7, 6]);
      b.part("Q1", "npn", {}, [30, 16], [10, 4]);
      b.part("R3", "resistor", { resistance: 100000 }, [26, 22, 90], [11, 7]);
      b.part("R2", "resistor", { resistance: 330 }, [24, 5], [25, 7, 180]);
      b.part("D1", "led", { colour: "red" }, [32, 9, 90], [21, 5, 180]);
      b.part("GND2", "ground", {}, [26, 28]);
      b.part("GND3", "ground", {}, [32, 23]);
      // Breadboard: + rail → S1 (column 5); emitter (10) and pull-down (15) → − rail; collector (12) → LED cathode (20);
      // R2 from the + rail (column 25) to the LED anode (21).
      b.bb(rail("tp", 5), "a5", RED).bb("a10", rail("tn", 10), BLACK).bb("a15", rail("tn", 15), BLACK);
      b.bb("a12", "a20", YELLOW).bb(rail("tp", 25), "a25", RED);
      // Schematic.
      const supply = b.sch("V1.pos", "R2.1", [[6, 5]]);
      b.tap(supply, 6, 8, "S1.1", [[11, 8]]);
      b.sch("S1.2", "R1.1");
      const base = b.sch("R1.2", "Q1.base");
      b.tap(base, 26, 16, "R3.1");
      b.sch("R3.2", "GND2.gnd");
      b.sch("Q1.emitter", "GND3.gnd");
      b.sch("R2.2", "D1.anode", [[32, 5]]);
      b.sch("D1.cathode", "Q1.collector");
      return b.doc;
    },
  },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
export { holeAt };
