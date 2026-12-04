// Four editable example boards, each built FROM a circuit template (the same circuit the Build editor opens), synced
// through sync.ts, then placed and routed with the user's own edit commands. Tests check that every example has zero
// DRC errors and every net fully routed; nothing here is asserted by hand.
//
// The bench supply (vsource) becomes the board's power input (a 5.08 mm screw terminal: + on 1, − on 2). Ground
// symbols and net labels place nothing; their nets (GND, VOUT, VIN) are routed between the real pads.

import type { CircuitDoc, Rot } from "../circuit/model.ts";
import { templateById } from "../circuit/templates.ts";
import { acTemplateById } from "../circuit/templates-ac.ts";
import { addHole, addTracePath, moveFootprint, rotateFootprint, setOutline } from "./edit.ts";
import { emptyPcb, type CopperLayer, type PcbDoc, type Vec } from "./model.ts";
import { syncPcb } from "./sync.ts";

export type PcbExample = {
  readonly id: string;
  readonly name: string;
  /** Circuit template id (circuit/templates.ts or templates-ac.ts). */
  readonly template: string;
  readonly blurb: string;
  readonly build: () => { readonly circuit: CircuitDoc; readonly pcb: PcbDoc };
};

const EXAMPLE_DATE = new Date("2026-01-01T00:00:00.000Z");

class Board {
  doc: PcbDoc;
  constructor(circuit: CircuitDoc, name: string, w: number, h: number, assignments: Record<string, string> = {}) {
    const s = syncPcb(emptyPcb(name, EXAMPLE_DATE), circuit, assignments, EXAMPLE_DATE);
    this.doc = s.doc;
    this.check(setOutline(this.doc, { kind: "rect", x: 0, y: 0, w, h }), "outline");
  }
  private check(r: { ok: boolean; doc: PcbDoc; message?: string }, what: string) {
    if (!r.ok) throw new Error(`PCB example ${this.doc.meta.name}: ${what}: ${r.message}`);
    this.doc = r.doc;
    return this;
  }
  place(ref: string, x: number, y: number, rot: Rot = 0) {
    const fp = this.doc.footprints.find((f) => f.ref === ref);
    if (!fp) throw new Error(`PCB example: no footprint ${ref}`);
    this.check(moveFootprint(this.doc, fp.id, x, y), `move ${ref}`);
    return this.check(rotateFootprint(this.doc, fp.id, rot), `rotate ${ref}`);
  }
  /** A routed path; its net is taken from the copper under its first point. */
  route(layer: CopperLayer, ...points: Vec[]) {
    return this.check(addTracePath(this.doc, { layer, points }), `route ${JSON.stringify(points)}`);
  }
  hole(x: number, y: number, drill = 3.2) {
    return this.check(addHole(this.doc, { x, y, drill }), "hole");
  }
}

function circuitOf(id: string): CircuitDoc {
  const t = templateById(id) ?? acTemplateById(id);
  if (!t) throw new Error(`PCB example: no circuit template "${id}"`);
  return t.build();
}

export const PCB_EXAMPLES: ReadonlyArray<PcbExample> = [
  {
    id: "pcb-led-resistor",
    name: "LED with series resistor",
    template: "led-resistor",
    blurb: "Screw terminal for 5 V, a 330 Ω axial resistor and a 5 mm red LED. Ground returns on the bottom layer. Two M3 mounting holes.",
    build: () => {
      const circuit = circuitOf("led-resistor");
      const b = new Board(circuit, "LED with series resistor", 45, 24);
      b.place("V1", 6, 14).place("R1", 18, 8).place("D1", 37.54, 8, 180);
      b.route("F.Cu", [6, 14], [6, 8], [18, 8]);
      b.route("F.Cu", [28.16, 8], [35, 8]);
      b.route("B.Cu", [37.54, 8], [37.54, 18], [11.08, 18], [11.08, 14]);
      b.hole(3, 3).hole(41, 20);
      return { circuit, pcb: b.doc };
    },
  },
  {
    id: "pcb-divider",
    name: "Voltage divider",
    template: "divider",
    blurb: "10 kΩ over 4.7 kΩ from a 9 V screw terminal. VOUT is the net between R1 and R2 (the circuit has no output connector, so neither does the board).",
    build: () => {
      const circuit = circuitOf("divider");
      const b = new Board(circuit, "Voltage divider", 45, 22);
      b.place("V1", 6, 14).place("R1", 18, 8).place("R2", 38.16, 14, 180);
      b.route("F.Cu", [6, 14], [6, 8], [18, 8]);
      b.route("F.Cu", [28.16, 8], [38.16, 8], [38.16, 14]);
      b.route("F.Cu", [28, 14], [11.08, 14]);
      return { circuit, pcb: b.doc };
    },
  },
  {
    id: "pcb-rc-lowpass",
    name: "RC low-pass filter",
    template: "ac-rc-lowpass",
    blurb: "1 kΩ into a 1 µF ceramic capacitor (5 mm lead spacing). The input terminal carries VIN and GND.",
    build: () => {
      const circuit = circuitOf("ac-rc-lowpass");
      const b = new Board(circuit, "RC low-pass filter", 45, 22);
      b.place("V1", 6, 14).place("R1", 18, 8).place("C1", 38, 14, 180);
      b.route("F.Cu", [6, 14], [6, 8], [18, 8]);
      b.route("F.Cu", [28.16, 8], [38, 8], [38, 14]);
      b.route("F.Cu", [33, 14], [11.08, 14]);
      return { circuit, pcb: b.doc };
    },
  },
  {
    id: "pcb-npn-led-switch",
    name: "NPN transistor LED switch",
    template: "npn-led-switch",
    blurb: "A 2N3904 (TO-92, E-B-C) switches the LED. S1 is an off-board switch on a 2-pin header. +5 V reaches R2 on the bottom layer; ground is a top-layer bus.",
    build: () => {
      const circuit = circuitOf("npn-led-switch");
      const b = new Board(circuit, "NPN transistor LED switch", 58, 38);
      b.place("V1", 6, 30).place("S1", 14, 8, 270).place("R1", 22, 8).place("Q1", 38, 9.27, 270);
      b.place("R3", 34, 12, 90).place("R2", 50, 20, 270).place("D1", 44, 6.73);
      b.route("F.Cu", [6, 30], [6, 8], [14, 8]); // +5 V to S1
      b.route("B.Cu", [6, 30], [6, 35], [50, 35], [50, 20]); // +5 V to R2, underneath
      b.route("F.Cu", [16.54, 8], [22, 8]); // S1 → R1
      b.route("F.Cu", [32.16, 8], [38, 8]); // R1 → base
      b.route("F.Cu", [34, 12], [34, 8]); // R3 pull-down joins the base trace
      b.route("F.Cu", [11.08, 30], [11.08, 26], [38, 26]); // ground bus
      b.route("F.Cu", [38, 9.27], [38, 26]); // emitter → ground
      b.route("F.Cu", [34, 22.16], [34, 26]); // R3 → ground
      b.route("F.Cu", [38, 6.73], [44, 6.73]); // collector → LED cathode
      b.route("F.Cu", [50, 9.84], [50, 6.73], [46.54, 6.73]); // R2 → LED anode
      return { circuit, pcb: b.doc };
    },
  },
];

export const pcbExampleById = (id: string) => PCB_EXAMPLES.find((e) => e.id === id);
