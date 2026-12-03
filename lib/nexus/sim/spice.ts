// SPICE netlist export for the DC-supported subset, and a validator for the subset of SPICE3 syntax it emits.
//
// Emitted syntax (SPICE3 / ngspice element cards):
//   title line (first line, free text)
//   * comment
//   Rname n+ n- value              resistor
//   Cname n+ n- value              capacitor
//   Lname n+ n- value              inductor
//   Vname n+ n- DC value           independent voltage source
//   Iname n+ n- DC value           independent current source: current flows from n+ THROUGH the source to n-
//   Dname anode cathode model      diode
//   .model name D(IS=… N=… RS=…)
//   .op
//   .end
// Ground is node 0. Node names are [A-Za-z0-9_]. Values are plain decimal/exponent numbers (no unit suffixes) so
// there is no ambiguity between "m" (milli) and "meg".
// Compatibility with a particular simulator (ngspice, LTspice, KiCad) has NOT been tested in this environment; the
// validator below checks the documented grammar only.

import type { CircuitDoc, Part } from "../circuit/model.ts";
import { buildNetlist } from "../circuit/nets.ts";
import { diodeModelOf, numParam, paramOf, specOf } from "../circuit/parts.ts";
import { SHORT_OHMS } from "./dc.ts";

export type SpiceExport = { readonly text: string; readonly skipped: ReadonlyArray<string>; readonly nodes: ReadonlyArray<string> };

const num = (v: number) => {
  if (v === 0) return "0";
  const s = Number(v.toPrecision(10)).toString();
  return s.replace("e+", "e");
};

const sanitize = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_");

/** Element name: must start with the element letter. "R1" stays; a resistor called "LOAD" becomes "R_LOAD". */
const elName = (letter: string, ref: string) => (ref.toUpperCase().startsWith(letter) ? sanitize(ref) : `${letter}_${sanitize(ref)}`);

export function exportSpice(doc: CircuitDoc, title = "NEXUS circuit"): SpiceExport {
  const nl = buildNetlist(doc);
  const used = new Set<string>(["0"]);
  const nodeName = new Map<string, string>();
  for (const n of nl.nets) {
    if (n.ground) {
      nodeName.set(n.key, "0");
      continue;
    }
    let base = sanitize(n.name);
    if (base === "0" || /^\d+$/.test(base)) base = `N_${base}`;
    let name = base;
    for (let i = 2; used.has(name.toUpperCase()); i++) name = `${base}_${i}`;
    used.add(name.toUpperCase());
    nodeName.set(n.key, name);
  }
  const node = (p: Part, pin: string) => nodeName.get(nl.ofPin.get(`p:${p.id}.${pin}`)!.key)!;
  const lines: string[] = [`* ${title.replace(/[\r\n]/g, " ")}`, "* Exported by NEXUS Build: DC operating point. Values in SI units; ground is node 0."];
  const models = new Map<string, string>();
  const skipped: string[] = [];
  for (const p of [...doc.parts].sort((a, b) => a.ref.localeCompare(b.ref, "en", { numeric: true }))) {
    const spec = specOf(p.kind);
    if (!spec) continue;
    switch (p.kind) {
      case "resistor":
        lines.push(`${elName("R", p.ref)} ${node(p, "1")} ${node(p, "2")} ${num(numParam(p, "resistance"))}`);
        break;
      case "capacitor":
        lines.push(`${elName("C", p.ref)} ${node(p, "1")} ${node(p, "2")} ${num(numParam(p, "capacitance"))}`);
        break;
      case "inductor":
        lines.push(`${elName("L", p.ref)} ${node(p, "1")} ${node(p, "2")} ${num(numParam(p, "inductance"))}`);
        break;
      case "pot": {
        const R = numParam(p, "resistance");
        const a = numParam(p, "position");
        lines.push(`* ${p.ref}: potentiometer ${num(R)} ohm, wiper at ${num(a)} (two sections)`);
        for (const [suffix, n1, n2, r] of [
          ["A", node(p, "1"), node(p, "w"), a * R],
          ["B", node(p, "w"), node(p, "3"), (1 - a) * R],
        ] as const)
          lines.push(r < SHORT_OHMS ? `${elName("V", p.ref)}_${suffix} ${n1} ${n2} DC 0` : `${elName("R", p.ref)}_${suffix} ${n1} ${n2} ${num(r)}`);
        break;
      }
      case "vsource":
        lines.push(`${elName("V", p.ref)} ${node(p, "pos")} ${node(p, "neg")} DC ${num(numParam(p, "voltage"))}`);
        break;
      case "isource":
        // NEXUS: current leaves the "out" terminal into the circuit. SPICE: current flows n+ → source → n-.
        lines.push(`${elName("I", p.ref)} ${node(p, "in")} ${node(p, "out")} DC ${num(numParam(p, "current"))}`);
        break;
      case "switch":
        if (paramOf(p, "closed") === true) {
          lines.push(`* ${p.ref}: closed switch (ideal 0 ohm), written as a 0 V source`);
          lines.push(`${elName("V", p.ref)} ${node(p, "1")} ${node(p, "2")} DC 0`);
        } else lines.push(`* ${p.ref}: open switch, no connection (omitted)`);
        break;
      case "led":
      case "diode": {
        const m = diodeModelOf(p)!;
        const mname = `D_${p.kind === "led" ? `LED_${sanitize(String(paramOf(p, "colour"))).toUpperCase()}` : sanitize(m.id).toUpperCase()}`;
        models.set(mname, `.model ${mname} D(IS=${num(m.is)} N=${num(m.n)} RS=${num(m.rs)})`);
        lines.push(`${elName("D", p.ref)} ${node(p, "anode")} ${node(p, "cathode")} ${mname}`);
        break;
      }
      case "ground":
      case "label":
        break;
      default:
        skipped.push(p.ref);
        lines.push(`* ${p.ref}: ${spec.name} is design-only in NEXUS (no model); not exported`);
    }
  }
  lines.push(...models.values(), ".op", ".end");
  return { text: lines.join("\n") + "\n", skipped, nodes: [...new Set(nodeName.values())] };
}

// ---------- Validator for the emitted subset ----------

const NODE = "[A-Za-z0-9_]+";
const NUMBER = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?";
const CARD: ReadonlyArray<[RegExp, string]> = [
  [new RegExp(`^R\\w* (${NODE}) (${NODE}) (${NUMBER})$`, "i"), "R"],
  [new RegExp(`^C\\w* (${NODE}) (${NODE}) (${NUMBER})$`, "i"), "C"],
  [new RegExp(`^L\\w* (${NODE}) (${NODE}) (${NUMBER})$`, "i"), "L"],
  [new RegExp(`^V\\w* (${NODE}) (${NODE}) DC (${NUMBER})$`, "i"), "V"],
  [new RegExp(`^I\\w* (${NODE}) (${NODE}) DC (${NUMBER})$`, "i"), "I"],
  [new RegExp(`^D\\w* (${NODE}) (${NODE}) (\\w+)$`, "i"), "D"],
];
const MODEL = new RegExp(`^\\.model (\\w+) D\\((?:(?:IS|N|RS)=${NUMBER} ?)+\\)$`, "i");

export type SpiceCheck = { readonly ok: boolean; readonly errors: ReadonlyArray<string>; readonly warnings: ReadonlyArray<string>; readonly elements: number; readonly nodes: ReadonlyArray<string> };

/** Checks a netlist against the grammar above, plus: unique element names, defined models, positive R/C/L and a ground. A node with a single connection (an open end, e.g. after an open switch) is a warning: SPICE solves it, but some simulators print a warning. */
export function validateSpice(text: string): SpiceCheck {
  const errors: string[] = [];
  const lines = text.split("\n").map((l) => l.trimEnd());
  if (lines[lines.length - 1] === "") lines.pop();
  if (!lines.length) return { ok: false, errors: ["empty"], warnings: [], elements: 0, nodes: [] };
  const names = new Set<string>();
  const models = new Set<string>();
  const needModels: string[] = [];
  const degree = new Map<string, number>();
  let elements = 0;
  let sawOp = false;
  lines.slice(1).forEach((l, i) => {
    const at = `line ${i + 2}`;
    if (l === "" || l.startsWith("*")) return;
    if (l === ".op") return void (sawOp = true);
    if (l === ".end") {
      if (i + 2 !== lines.length) errors.push(`${at}: .end must be the last line`);
      return;
    }
    const mm = MODEL.exec(l);
    if (mm) return void models.add(mm[1].toUpperCase());
    const card = CARD.find(([re]) => re.test(l));
    if (!card) return void errors.push(`${at}: not a valid card: ${l}`);
    const m = card[0].exec(l)!;
    const name = l.split(" ")[0].toUpperCase();
    if (names.has(name)) errors.push(`${at}: duplicate element ${name}`);
    names.add(name);
    elements++;
    for (const n of [m[1], m[2]]) degree.set(n, (degree.get(n) ?? 0) + 1);
    if (card[1] === "D") needModels.push(m[3].toUpperCase());
    else if ("RCL".includes(card[1]) && !(Number(m[3]) > 0)) errors.push(`${at}: ${card[1]} value must be positive`);
  });
  if (lines[lines.length - 1] !== ".end") errors.push("missing .end");
  if (!sawOp) errors.push("missing .op");
  for (const m of needModels) if (!models.has(m)) errors.push(`model ${m} is used but not defined`);
  if (elements && !degree.has("0")) errors.push("no ground (node 0)");
  const warnings: string[] = [];
  for (const [n, d] of degree) if (d < 2) warnings.push(`node ${n} has only one connection`);
  return { ok: errors.length === 0, errors, warnings, elements, nodes: [...degree.keys()] };
}
