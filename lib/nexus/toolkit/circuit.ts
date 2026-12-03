// Toolkit: DC circuit calculators (Circuit group). Values from lib/nexus/circuit.ts and colour-code.ts.

import {
  parallelCapacitance,
  parallelResistance,
  seriesAtOrAbove,
  seriesCapacitance,
  seriesResistance,
  solveOhm,
  voltageDivider,
  type OhmKnown,
} from "../circuit.ts";
import { COLOURS, decodeBands, encodeResistance, TEMPCO_COLOURS, TOLERANCE_COLOURS, type BandColour, type BandCount } from "../colour-code.ts";
import { bands, choice, define, err, list, num, sub, type Ctx } from "./framework.ts";
import type { CalculatorDef, Output } from "./types.ts";

const out = (key: string, label: string, value: number, unit: string, extra: Partial<Output> = {}): Output => ({ key, label, value, unit, ...extra });

// ---------- Ohm's law ----------

const OHM_MODES: ReadonlyArray<readonly [OhmKnown, string]> = [
  ["VR", "V, R → I"],
  ["VI", "V, I → R"],
  ["IR", "I, R → V"],
  ["PV", "P, V → I"],
  ["PI", "P, I → V"],
  ["PR", "P, R → I"],
];
const has = (q: string) => (c: Readonly<Record<string, string>>) => c.mode.includes(q);

export const ohmsLaw: CalculatorDef = define({
  id: "ohms-law",
  title: "Ohm's law",
  group: "circuit",
  summary: "Solve voltage, current, resistance and power from any two of them.",
  formula: ["V = I · R", "P = V · I = I²R = V²/R"],
  formulaFor: (c) =>
    ({
      VR: ["I = V / R", "P = V · I"],
      VI: ["R = V / I", "P = V · I"],
      IR: ["V = I · R", "P = V · I"],
      PV: ["I = P / V", "R = V / I"],
      PI: ["V = P / I", "R = P / I²"],
      PR: ["I = √(P / R)", "V = I · R"],
    })[c.mode] ?? ["V = I · R"],
  inputs: [
    choice("mode", "Known values", OHM_MODES, "VR"),
    num("v", "Voltage", "V", "voltage", "12 V", { allowNegative: true, allowZero: true, when: has("V") }),
    num("i", "Current", "I", "current", "25 mA", { allowNegative: true, allowZero: true, when: has("I") }),
    num("r", "Resistance", "R", "resistance", "470 Ω", { allowZero: true, when: has("R") }),
    num("p", "Power", "P", "power", "250 mW", { zeroMessage: "P = 0 W means no current flows (an open circuit), so V, I and R can't all be found", when: has("P") }),
  ],
  examples: [
    { label: "12 V across 470 Ω", values: { mode: "VR", v: "12 V", r: "470 Ω" } },
    { label: "5 V at 20 mA", values: { mode: "VI", v: "5 V", i: "20 mA" } },
    { label: "1/4 W limit on 1 kΩ", values: { mode: "PR", p: "250 mW", r: "1 kΩ" } },
    { label: "60 W at 230 V", values: { mode: "PV", p: "60 W", v: "230 V" } },
  ],
  assumptions: ["DC, or AC with RMS values and a purely resistive load.", "The resistor is linear (R does not change with temperature or current).", "Passive sign convention: a resistor absorbs power, so V and I have the same sign."],
  solve: (c) => {
    const mode = c.choice("mode") as OhmKnown;
    const V = "V", A = "A", O = "Ω", W = "W";
    if (mode.includes("R") && c.n("r") === 0) {
      return err("r", mode === "VR"
        ? "R = 0 Ω is a short circuit: I = V / R divides by zero, so the current is undefined (a real source is limited only by its internal resistance)."
        : "R = 0 Ω is a short circuit: there is no voltage across it and no power in it, so it can't be solved as a load.");
    }
    if (mode === "VI" && c.n("i") === 0) return err("i", "I = 0 A means an open circuit: R = V / I divides by zero (R is infinite).");
    if (mode === "PV" && c.n("v") === 0) return err("v", "V = 0 V with power flowing is impossible: I = P / V divides by zero.");
    if (mode === "PI" && c.n("i") === 0) return err("i", "I = 0 A with power flowing is impossible: V = P / I divides by zero.");
    if (mode === "VI" && c.n("v") * c.n("i") < 0) return err("i", "V and I must have the same sign for a resistor (it absorbs power); opposite signs give a negative resistance.");
    const [a, b] = ({ VR: [c.n("v"), c.n("r")], VI: [c.n("v"), c.n("i")], IR: [c.n("i"), c.n("r")], PV: [c.n("p"), c.n("v")], PI: [c.n("p"), c.n("i")], PR: [c.n("p"), c.n("r")] } as const)[mode];
    const s = solveOhm(mode, a, b);
    const { q } = c;
    switch (mode) {
      case "VR":
        c.step("Current from Ohm's law", `I = V / R = ${q(s.v, V)} / ${q(s.r, O)}`, q(s.i, A));
        c.step("Power in the resistor", `P = V · I = ${q(s.v, V)} × ${q(s.i, A)}`, q(s.p, W));
        break;
      case "VI":
        c.step("Resistance from Ohm's law", `R = V / I = ${q(s.v, V)} / ${q(s.i, A)}`, q(s.r, O));
        c.step("Power in the resistor", `P = V · I = ${q(s.v, V)} × ${q(s.i, A)}`, q(s.p, W));
        break;
      case "IR":
        c.step("Voltage from Ohm's law", `V = I · R = ${q(s.i, A)} × ${q(s.r, O)}`, q(s.v, V));
        c.step("Power in the resistor", `P = V · I = ${q(s.v, V)} × ${q(s.i, A)}`, q(s.p, W));
        break;
      case "PV":
        c.step("Current from P = V · I", `I = P / V = ${q(a, W)} / ${q(s.v, V)}`, q(s.i, A));
        c.step("Resistance from Ohm's law", `R = V / I = ${q(s.v, V)} / ${q(s.i, A)}`, q(s.r, O));
        break;
      case "PI":
        c.step("Voltage from P = V · I", `V = P / I = ${q(a, W)} / ${q(s.i, A)}`, q(s.v, V));
        c.step("Resistance from P = I²R", `R = P / I² = ${q(a, W)} / (${q(s.i, A)})²`, q(s.r, O));
        break;
      case "PR":
        c.step("Current from P = I²R", `I = √(P / R) = √(${q(a, W)} / ${q(s.r, O)})`, q(s.i, A));
        c.step("Voltage from Ohm's law", `V = I · R = ${q(s.i, A)} × ${q(s.r, O)}`, q(s.v, V));
        break;
    }
    if (s.r === 0) c.note("R = 0 Ω: that is a short circuit, not a resistor.", "warn");
    const primary = ({ VR: "i", VI: "r", IR: "v", PV: "i", PI: "v", PR: "i" } as const)[mode];
    const outputs: Output[] = [
      out("v", "Voltage", s.v, V),
      out("i", "Current", s.i, A),
      out("r", "Resistance", s.r, O),
      out("p", "Power", s.p, W),
    ].map((o) => (o.key === primary ? { ...o, primary: true } : o));
    outputs.sort((x, y) => Number(!!y.primary) - Number(!!x.primary));
    return { outputs };
  },
});

// ---------- Power ----------

export const power: CalculatorDef = define({
  id: "power",
  title: "Electrical power",
  group: "circuit",
  summary: "Power dissipated by a resistive load, from V and I, I and R, or V and R.",
  formula: ["P = V · I", "P = I² · R", "P = V² / R"],
  formulaFor: (c) => ({ VI: ["P = V · I", "R = V / I"], IR: ["P = I² · R", "V = I · R"], VR: ["P = V² / R", "I = V / R"] })[c.mode] ?? ["P = V · I"],
  inputs: [
    choice("mode", "Known values", [["VI", "V and I"], ["IR", "I and R"], ["VR", "V and R"]], "VI"),
    num("v", "Voltage", "V", "voltage", "12 V", { allowZero: true, when: (c) => c.mode !== "IR" }),
    num("i", "Current", "I", "current", "2 A", { allowZero: true, when: (c) => c.mode !== "VR" }),
    num("r", "Resistance", "R", "resistance", "6 Ω", {
      zeroMessage: "R = 0 Ω is a short circuit: V²/R divides by zero and I²R gives no power, so it is not a resistive load",
      when: (c) => c.mode !== "VI",
    }),
  ],
  examples: [
    { label: "12 V × 2 A", values: { mode: "VI", v: "12 V", i: "2 A" } },
    { label: "20 mA in 150 Ω", values: { mode: "IR", i: "20 mA", r: "150 Ω" } },
    { label: "5 V across 1 kΩ", values: { mode: "VR", v: "5 V", r: "1 kΩ" } },
  ],
  assumptions: ["DC, or AC RMS values with a purely resistive load (power factor 1).", "Magnitudes only: the load absorbs power."],
  solve: (c) => {
    const mode = c.choice("mode");
    const { q } = c;
    if (mode === "VI") {
      const v = c.n("v"), i = c.n("i");
      const p = v * i;
      c.step("Power", `P = V · I = ${q(v, "V")} × ${q(i, "A")}`, q(p, "W"));
      const outputs = [out("p", "Power", p, "W", { primary: true })];
      if (i > 0) {
        c.step("Load resistance", `R = V / I = ${q(v, "V")} / ${q(i, "A")}`, q(v / i, "Ω"));
        outputs.push(out("r", "Load resistance", v / i, "Ω"));
      } else c.note("I = 0 A: no current flows, so the load resistance is undefined (open circuit).");
      return { outputs };
    }
    if (mode === "IR") {
      const i = c.n("i"), r = c.n("r");
      const p = i * i * r;
      c.step("Power", `P = I² · R = (${q(i, "A")})² × ${q(r, "Ω")}`, q(p, "W"));
      c.step("Voltage across the load", `V = I · R = ${q(i, "A")} × ${q(r, "Ω")}`, q(i * r, "V"));
      return { outputs: [out("p", "Power", p, "W", { primary: true }), out("v", "Voltage", i * r, "V")] };
    }
    const v = c.n("v"), r = c.n("r");
    const p = (v * v) / r;
    c.step("Power", `P = V² / R = (${q(v, "V")})² / ${q(r, "Ω")}`, q(p, "W"));
    c.step("Current through the load", `I = V / R = ${q(v, "V")} / ${q(r, "Ω")}`, q(v / r, "A"));
    return { outputs: [out("p", "Power", p, "W", { primary: true }), out("i", "Current", v / r, "A")] };
  },
});

// ---------- Combinations ----------

const names = (sym: string, n: number) => Array.from({ length: n }, (_, k) => `${sym}${sub(k + 1)}`);

export const seriesResistanceCalc: CalculatorDef = define({
  id: "series-resistance",
  title: "Series resistance",
  group: "circuit",
  summary: "Total resistance of resistors in a chain.",
  formula: ["Rs = R₁ + R₂ + … + Rₙ"],
  inputs: [list("rs", "Resistors", "R", "resistance", ["100 Ω", "220 Ω", "330 Ω"], { minItems: 1, maxItems: 12, allowZero: true })],
  examples: [
    { label: "100 + 220 + 330 Ω", values: { rs: ["100 Ω", "220 Ω", "330 Ω"] } },
    { label: "Two 4.7 kΩ", values: { rs: ["4.7 kΩ", "4.7 kΩ"] } },
    { label: "1 MΩ + 10 kΩ", values: { rs: ["1 MΩ", "10 kΩ"] } },
  ],
  assumptions: ["Ideal resistors and connecting wire (0 Ω).", "The same current flows through every resistor."],
  solve: (c) => {
    const rs = c.list("rs");
    const total = seriesResistance(rs);
    c.step("Add every resistance", `Rs = ${rs.map((r) => c.q(r, "Ω")).join(" + ")}`, c.q(total, "Ω"));
    const big = Math.max(...rs);
    if (rs.length > 1) c.note(`The largest resistor (${c.q(big, "Ω")}) is ${c.q((big / total) * 100, "%")} of the total.`);
    return { outputs: [out("rs", "Total resistance", total, "Ω", { primary: true }), out("n", "Resistors", rs.length, "", { text: String(rs.length) })] };
  },
});

export const parallelResistanceCalc: CalculatorDef = define({
  id: "parallel-resistance",
  title: "Parallel resistance",
  group: "circuit",
  summary: "Equivalent resistance of resistors connected across the same two nodes.",
  formula: ["1/Rp = 1/R₁ + 1/R₂ + … + 1/Rₙ", "Two resistors: Rp = R₁R₂ / (R₁ + R₂)"],
  inputs: [list("rs", "Resistors", "R", "resistance", ["1 kΩ", "2 kΩ", "2 kΩ"], { minItems: 1, maxItems: 12, zeroMessage: "a 0 Ω branch shorts the whole combination (1/0 is undefined in the reciprocal sum)" })],
  examples: [
    { label: "1 kΩ ‖ 1 kΩ", values: { rs: ["1 kΩ", "1 kΩ"] } },
    { label: "1 kΩ ‖ 2 kΩ ‖ 2 kΩ", values: { rs: ["1 kΩ", "2 kΩ", "2 kΩ"] } },
    { label: "10 kΩ ‖ 4.7 kΩ", values: { rs: ["10 kΩ", "4.7 kΩ"] } },
  ],
  assumptions: ["Ideal resistors; every branch sees the same voltage.", "No branch is 0 Ω (that would short the others)."],
  solve: (c) => {
    const rs = c.list("rs");
    const g = rs.reduce((s, r) => s + 1 / r, 0);
    const rp = parallelResistance(rs);
    c.step("Add the conductances", `1/Rp = ${rs.map((r) => `1/${c.q(r, "Ω")}`).join(" + ")}`, c.q(g, "S"));
    c.step("Invert", `Rp = 1 / ${c.q(g, "S")}`, c.q(rp, "Ω"));
    if (rs.length === 2) c.step("Check: product over sum", `Rp = ${c.q(rs[0], "Ω")} × ${c.q(rs[1], "Ω")} / (${c.q(rs[0], "Ω")} + ${c.q(rs[1], "Ω")})`, c.q((rs[0] * rs[1]) / (rs[0] + rs[1]), "Ω"));
    c.note(`Rp is always below the smallest branch (${c.q(Math.min(...rs), "Ω")}).`);
    return { outputs: [out("rp", "Equivalent resistance", rp, "Ω", { primary: true }), out("g", "Total conductance", g, "S")] };
  },
});

export const seriesCapacitanceCalc: CalculatorDef = define({
  id: "series-capacitance",
  title: "Series capacitance",
  group: "circuit",
  summary: "Capacitors in a chain: they combine like resistors in parallel.",
  formula: ["1/Cs = 1/C₁ + 1/C₂ + … + 1/Cₙ"],
  inputs: [list("cs", "Capacitors", "C", "capacitance", ["10 µF", "10 µF"], { minItems: 1, maxItems: 12, zeroMessage: "a 0 F capacitor is an open gap; 1/C divides by zero" })],
  examples: [
    { label: "10 µF + 10 µF", values: { cs: ["10 µF", "10 µF"] } },
    { label: "100 nF + 220 nF", values: { cs: ["100 nF", "220 nF"] } },
    { label: "Three 1 µF", values: { cs: ["1 µF", "1 µF", "1 µF"] } },
  ],
  assumptions: ["Ideal capacitors (no leakage, no ESR), initially uncharged.", "Each capacitor carries the same charge; voltages divide in inverse proportion to C."],
  solve: (c) => {
    const cs = c.list("cs");
    const inv = cs.reduce((s, x) => s + 1 / x, 0);
    const total = seriesCapacitance(cs);
    c.step("Add the reciprocals", `1/Cs = ${cs.map((x) => `1/${c.q(x, "F")}`).join(" + ")}`, `${c.x(inv)} F⁻¹`);
    c.step("Invert", `Cs = 1 / ${c.x(inv)} F⁻¹`, c.q(total, "F"));
    c.note(`Cs is always below the smallest capacitor (${c.q(Math.min(...cs), "F")}).`);
    return { outputs: [out("cs", "Total capacitance", total, "F", { primary: true })] };
  },
});

export const parallelCapacitanceCalc: CalculatorDef = define({
  id: "parallel-capacitance",
  title: "Parallel capacitance",
  group: "circuit",
  summary: "Capacitors side by side: plate areas add, so capacitances add.",
  formula: ["Cp = C₁ + C₂ + … + Cₙ"],
  inputs: [list("cs", "Capacitors", "C", "capacitance", ["100 nF", "10 µF", "1 µF"], { minItems: 1, maxItems: 12, allowZero: true })],
  examples: [
    { label: "100 nF + 10 µF + 1 µF", values: { cs: ["100 nF", "10 µF", "1 µF"] } },
    { label: "Two 22 pF", values: { cs: ["22 pF", "22 pF"] } },
    { label: "470 µF + 470 µF", values: { cs: ["470 µF", "470 µF"] } },
  ],
  assumptions: ["Ideal capacitors; every one sees the same voltage.", "The working voltage of the bank is that of the lowest-rated capacitor."],
  solve: (c) => {
    const cs = c.list("cs");
    const total = parallelCapacitance(cs);
    c.step("Add every capacitance", `Cp = ${cs.map((x) => c.q(x, "F")).join(" + ")}`, c.q(total, "F"));
    if (total === 0) c.note("All capacitors are 0 F, so the total is 0 F.", "warn");
    return { outputs: [out("cp", "Total capacitance", total, "F", { primary: true })] };
  },
});

// ---------- Dividers ----------

export const voltageDividerCalc: CalculatorDef = define({
  id: "voltage-divider",
  title: "Voltage divider",
  group: "circuit",
  summary: "Output of a two-resistor divider, with an optional load on the output.",
  formula: ["Vout = Vin · R₂ / (R₁ + R₂)", "Loaded: R₂′ = R₂ ‖ RL"],
  inputs: [
    num("vin", "Input voltage", "Vin", "voltage", "12 V", { allowNegative: true, allowZero: true }),
    num("r1", "Top resistor R₁", "R₁", "resistance", "10 kΩ"),
    num("r2", "Bottom resistor R₂", "R₂", "resistance", "4.7 kΩ"),
    num("rl", "Load RL (optional)", "RL", "resistance", "", { optional: true, hint: "blank = no load", zeroMessage: "RL = 0 Ω shorts the output to ground (Vout = 0); leave it blank for no load" }),
  ],
  examples: [
    { label: "12 V, 10k / 4.7k", values: { vin: "12 V", r1: "10 kΩ", r2: "4.7 kΩ", rl: "" } },
    { label: "Same, 10 kΩ load", values: { vin: "12 V", r1: "10 kΩ", r2: "4.7 kΩ", rl: "10 kΩ" } },
    { label: "5 V → 3.3 V logic", values: { vin: "5 V", r1: "1.8 kΩ", r2: "3.3 kΩ", rl: "" } },
  ],
  assumptions: ["Ideal source (0 Ω output impedance) and ideal resistors.", "DC or resistive AC; no load unless RL is given.", "Current is the source current through R₁."],
  solve: (c) => {
    const vin = c.n("vin"), r1 = c.n("r1"), r2 = c.n("r2"), rl = c.opt("rl");
    const { q } = c;
    const d = voltageDivider(vin, r1, r2, rl);
    let r2eff = r2;
    if (rl !== undefined) {
      r2eff = d.r2eff;
      c.step("Load in parallel with R₂", `R₂′ = R₂ ‖ RL = ${q(r2, "Ω")} × ${q(rl, "Ω")} / (${q(r2, "Ω")} + ${q(rl, "Ω")})`, q(r2eff, "Ω"));
    }
    const r2n = rl !== undefined ? "R₂′" : "R₂";
    c.step("Division ratio", `${r2n} / (R₁ + ${r2n}) = ${q(r2eff, "Ω")} / (${q(r1, "Ω")} + ${q(r2eff, "Ω")})`, c.x(d.ratio));
    c.step("Output voltage", `Vout = Vin × ratio = ${q(vin, "V")} × ${c.x(d.ratio)}`, q(d.vout, "V"));
    c.step("Source current", `I = Vin / (R₁ + ${r2n}) = ${q(vin, "V")} / ${q(r1 + r2eff, "Ω")}`, q(d.i, "A"));
    const outputs: Output[] = [out("vout", "Output voltage", d.vout, "V", { primary: true }), out("ratio", "Ratio Vout/Vin", d.ratio, ""), out("i", "Divider current", d.i, "A"), out("p", "Power drawn", Math.abs(d.p), "W")];
    if (rl !== undefined) {
      const un = voltageDivider(vin, r1, r2);
      const drop = un.vout === 0 ? 0 : ((un.vout - d.vout) / un.vout) * 100;
      c.step("Unloaded output, for comparison", `Vout₀ = ${q(vin, "V")} × ${q(r2, "Ω")} / ${q(r1 + r2, "Ω")}`, q(un.vout, "V"));
      outputs.push(out("vout0", "Unloaded output", un.vout, "V"), out("drop", "Loading error", drop, "%"));
      if (drop > 5) c.note(`The load pulls the output down ${q(drop, "%")}. Make RL ≥ 10 × R₂ or buffer the output.`, "warn");
    }
    return { outputs };
  },
});

export const currentDividerCalc: CalculatorDef = define({
  id: "current-divider",
  title: "Current divider",
  group: "circuit",
  summary: "How a total current splits between parallel branches.",
  formula: ["Iₖ = It · Rp / Rₖ", "1/Rp = Σ 1/Rₖ"],
  inputs: [
    num("it", "Total current", "It", "current", "10 mA", { allowZero: true }),
    list("rs", "Branch resistors", "R", "resistance", ["1 kΩ", "2 kΩ"], { minItems: 2, maxItems: 8, zeroMessage: "a 0 Ω branch takes all the current (the others get none) and Rp/0 is undefined" }),
  ],
  examples: [
    { label: "10 mA into 1k ‖ 2k", values: { it: "10 mA", rs: ["1 kΩ", "2 kΩ"] } },
    { label: "1 A into 3 branches", values: { it: "1 A", rs: ["10 Ω", "20 Ω", "20 Ω"] } },
    { label: "Ammeter shunt", values: { it: "1 A", rs: ["100 Ω", "0.1 Ω"] } },
  ],
  assumptions: ["Ideal current source feeding ideal resistors in parallel.", "Every branch sees the same voltage V = It · Rp."],
  solve: (c) => {
    const it = c.n("it"), rs = c.list("rs");
    const { q } = c;
    const rp = parallelResistance(rs);
    const v = it * rp;
    const ns = names("R", rs.length);
    c.step("Parallel resistance", `1/Rp = ${rs.map((r) => `1/${q(r, "Ω")}`).join(" + ")}`, q(rp, "Ω"));
    c.step("Voltage across the branches", `V = It · Rp = ${q(it, "A")} × ${q(rp, "Ω")}`, q(v, "V"));
    const outputs: Output[] = [];
    rs.forEach((r, k) => {
      const ik = v / r;
      c.step(`Branch ${k + 1}`, `I${sub(k + 1)} = V / ${ns[k]} = ${q(v, "V")} / ${q(r, "Ω")}`, q(ik, "A"));
      outputs.push(out(`i${k + 1}`, `I${sub(k + 1)} through ${ns[k]}`, ik, "A", { primary: k === 0 }));
    });
    outputs.push(out("rp", "Parallel resistance", rp, "Ω"), out("v", "Branch voltage", v, "V"));
    c.note("The smallest resistance carries the largest share of the current.");
    return { outputs };
  },
});

// ---------- LED ----------

const RATINGS: ReadonlyArray<readonly [number, string]> = [[0.125, "1/8 W"], [0.25, "1/4 W"], [0.5, "1/2 W"], [1, "1 W"], [2, "2 W"], [3, "3 W"], [5, "5 W"], [10, "10 W"]];

/** The smallest standard resistor power rating at or above 2 × the dissipation. */
export function suggestedRating(p: number): { watts: number; label: string } | null {
  const r = RATINGS.find(([w]) => w >= 2 * p * (1 - 1e-12));
  return r ? { watts: r[0], label: r[1] } : null;
}

export const ledResistor: CalculatorDef = define({
  id: "led-resistor",
  title: "LED series resistor",
  group: "circuit",
  summary: "The resistor that sets an LED's current, rounded up to E12, with its real current and power.",
  formula: ["R = (Vs − Vf) / If", "I = (Vs − Vf) / R_E12", "P_R = I² · R_E12"],
  inputs: [
    num("vs", "Supply voltage", "Vs", "voltage", "5 V"),
    num("vf", "LED forward voltage", "Vf", "voltage", "2 V", { hint: "red ≈ 2.0, blue ≈ 3.0" }),
    num("if", "LED current", "If", "current", "20 mA", { hint: "indicator: 2–20 mA" }),
  ],
  examples: [
    { label: "Red, 5 V, 20 mA", values: { vs: "5 V", vf: "2 V", if: "20 mA" } },
    { label: "Blue, 3.3 V, 10 mA", values: { vs: "3.3 V", vf: "3 V", if: "10 mA" } },
    { label: "Green, 12 V, 15 mA", values: { vs: "12 V", vf: "2.2 V", if: "15 mA" } },
    { label: "White, 9 V, 20 mA", values: { vs: "9 V", vf: "3.1 V", if: "20 mA" } },
  ],
  assumptions: ["Vf is constant at the chosen current (check the datasheet; it varies with current and temperature).", "The E12 value is rounded up, so the real current is at or below If.", "The suggested rating keeps the resistor at ≤ 50 % of its rating (2× margin)."],
  solve: (c) => {
    const vs = c.n("vs"), vf = c.n("vf"), iF = c.n("if");
    const { q } = c;
    if (vs <= vf) return err("vs", `Supply (${q(vs, "V")}) must be above the LED's forward voltage (${q(vf, "V")}): there is nothing left for a resistor, and the LED won't reach its current.`);
    const vr = vs - vf;
    const r = vr / iF;
    const e12 = seriesAtOrAbove(r);
    const i = vr / e12;
    const pr = i * i * e12;
    const pled = vf * i;
    const rating = suggestedRating(pr);
    c.step("Voltage left for the resistor", `V_R = Vs − Vf = ${q(vs, "V")} − ${q(vf, "V")}`, q(vr, "V"));
    c.step("Exact resistance", `R = V_R / If = ${q(vr, "V")} / ${q(iF, "A")}`, q(r, "Ω"));
    c.step("Next E12 value at or above", `E12 ≥ ${q(r, "Ω")}`, q(e12, "Ω"));
    c.step("Actual current", `I = V_R / R = ${q(vr, "V")} / ${q(e12, "Ω")}`, q(i, "A"));
    c.step("Resistor dissipation", `P_R = I² · R = (${q(i, "A")})² × ${q(e12, "Ω")}`, q(pr, "W"));
    c.step("Rating with 2× margin", `2 × P_R = ${q(2 * pr, "W")}`, rating ? rating.label : "over 10 W");
    if (iF > 0.05) c.note("Over 50 mA: most 5 mm indicator LEDs are rated for 20–30 mA. Check the datasheet.", "warn");
    if (!rating) c.note("The resistor would dissipate more than 5 W. Use a higher supply-to-LED ratio, a constant-current driver or a switching regulator.", "warn");
    return {
      outputs: [
        out("r", "E12 resistor", e12, "Ω", { primary: true }),
        out("rexact", "Exact resistance", r, "Ω"),
        out("i", "Actual current", i, "A"),
        out("pr", "Resistor power", pr, "W"),
        out("rating", "Suggested rating", rating ? rating.watts : Number.NaN, "W", { text: rating ? `${rating.label} or larger` : "over 10 W" }),
        out("pled", "LED power", pled, "W"),
      ],
    };
  },
});

// ---------- Colour code ----------

const ALL_COLOURS = Object.keys(COLOURS) as BandColour[];

export const colourCodeDecoder: CalculatorDef = define({
  id: "colour-code-decoder",
  title: "Resistor colour code decoder",
  group: "circuit",
  summary: "Read a 4-, 5- or 6-band resistor: value, tolerance and range.",
  formula: ["4-band: (d₁d₂) × 10^m ± tol", "5/6-band: (d₁d₂d₃) × 10^m ± tol (6th band: tempco)"],
  inputs: [bands("bands", "Bands", ["yellow", "violet", "red", "gold"])],
  examples: [
    { label: "4.7 kΩ ±5 %", values: { bands: "yellow,violet,red,gold" } },
    { label: "10 kΩ ±1 % (5-band)", values: { bands: "brown,black,black,red,brown" } },
    { label: "220 Ω ±2 %", values: { bands: "red,red,brown,red" } },
    { label: "6-band 100 ppm", values: { bands: "orange,orange,black,brown,brown,brown" } },
  ],
  assumptions: ["IEC 60062 colour code, read from the end away from the tolerance band.", "Gold and silver as multipliers mean ×0.1 and ×0.01."],
  solve: (c) => {
    const bs = c.choice("bands").split(",").map((s) => s.trim()) as BandColour[];
    const unknown = bs.find((b) => !ALL_COLOURS.includes(b));
    if (unknown) return err("bands", `"${unknown}" is not a colour-code colour.`);
    const d = decodeBands(bs);
    if (!d.ok) return err("bands", d.error);
    const nd = bs.length === 4 ? 2 : 3;
    const digits = bs.slice(0, nd).map((b) => COLOURS[b].digit as number);
    const exp = COLOURS[bs[nd]].multiplierExp as number;
    const { q } = c;
    c.step("Read the digit bands", digits.map((x, k) => `${COLOURS[bs[k]].name} = ${x}`).join(", "), digits.join(""));
    c.step("Apply the multiplier", `${digits.join("")} × 10^${exp} Ω (${COLOURS[bs[nd]].name})`, q(d.value.ohms, "Ω"));
    c.step("Tolerance range", `${q(d.value.ohms, "Ω")} × (1 ± ${c.x(d.value.tolerance)})`, `${q(d.value.min, "Ω")} … ${q(d.value.max, "Ω")}`);
    const outputs: Output[] = [
      out("r", "Resistance", d.value.ohms, "Ω", { primary: true }),
      out("tol", "Tolerance", d.value.tolerance * 100, "%", { text: `±${c.x(d.value.tolerance * 100)} %` }),
      out("min", "Minimum", d.value.min, "Ω"),
      out("max", "Maximum", d.value.max, "Ω"),
    ];
    if (d.value.tempco !== undefined) outputs.push(out("tc", "Temperature coefficient", d.value.tempco, "ppm/K"));
    if (digits[0] === 0) c.note("The first band is black (0): this may be read backwards.", "warn");
    return { outputs, bands: bs };
  },
});

export const colourCodeEncoder: CalculatorDef = define({
  id: "colour-code-encoder",
  title: "Resistor colour code encoder",
  group: "circuit",
  summary: "The colour bands for a resistance, rounded to the code's significant digits.",
  formula: ["R = (digits) × 10^m", "4-band: 2 digits · 5/6-band: 3 digits"],
  inputs: [
    num("r", "Resistance", "R", "resistance", "4.7 kΩ", { zeroMessage: "A 0 Ω link is marked with a single black band, not a value code" }),
    choice("count", "Bands", [["4", "4-band"], ["5", "5-band"], ["6", "6-band"]], "4"),
    choice("tol", "Tolerance", TOLERANCE_COLOURS.map((t) => [t, `${COLOURS[t].name} ±${+((COLOURS[t].tolerance as number) * 100).toPrecision(3)} %`] as const), "gold"),
    choice("tc", "Temperature coefficient", TEMPCO_COLOURS.map((t) => [t, `${COLOURS[t].name} ${COLOURS[t].tempco} ppm/K`] as const), "brown"),
  ],
  examples: [
    { label: "4.7 kΩ, 4-band", values: { r: "4.7 kΩ", count: "4", tol: "gold" } },
    { label: "10 kΩ ±1 %, 5-band", values: { r: "10 kΩ", count: "5", tol: "brown" } },
    { label: "1 Ω", values: { r: "1 Ω", count: "4", tol: "gold" } },
    { label: "0.47 Ω", values: { r: "470 mΩ", count: "4", tol: "gold" } },
  ],
  assumptions: ["IEC 60062 colour code; 4-band keeps 2 significant digits, 5- and 6-band keep 3.", "Values that need more digits are rounded to the nearest code (flagged).", "Range: 0.10 Ω (silver multiplier) to 999 GΩ (white multiplier)."],
  solve: (c) => {
    const r = c.n("r");
    const count = Number(c.choice("count")) as BandCount;
    const e = encodeResistance(r, count, c.choice("tol") as BandColour, c.choice("tc") as BandColour);
    if (!e.ok) return err("r", `${e.error}: ${count}-band codes cover ${count === 4 ? "0.10 Ω" : "1.00 Ω"} to ${count === 4 ? "99 GΩ" : "999 GΩ"}.`);
    const nd = count === 4 ? 2 : 3;
    const { q } = c;
    const exp = COLOURS[e.bands[nd]].multiplierExp as number;
    const digits = Math.round(e.encoded / 10 ** exp);
    c.step(`Keep ${nd} significant digits`, `${q(r, "Ω")} = ${String(digits).padStart(nd, "0")} × 10^${exp} Ω`, q(e.encoded, "Ω"));
    c.step("Digits to colours", String(digits).padStart(nd, "0").split("").map((d, k) => `${d} → ${COLOURS[e.bands[k]].name}`).join(", "), e.bands.slice(0, nd).map((b) => COLOURS[b].name).join(" · "));
    c.step("Multiplier", `10^${exp} → ${COLOURS[e.bands[nd]].name}`, COLOURS[e.bands[nd]].name);
    const devPct = ((e.encoded - r) / r) * 100;
    if (!e.exact) {
      c.note(`${q(r, "Ω")} needs more than ${nd} significant digits: rounded to ${q(e.encoded, "Ω")} (${devPct >= 0 ? "+" : ""}${c.x(devPct)} %).${count === 4 ? " A 5-band code keeps 3 digits." : ""}`, "warn");
    }
    const outputs: Output[] = [
      out("encoded", "Encoded value", e.encoded, "Ω", { primary: true }),
      out("bands", "Bands", e.bands.length, "", { text: e.bands.map((b) => COLOURS[b].name).join(" · ") }),
      out("exact", "Exact", e.exact ? 1 : 0, "", { text: e.exact ? "Yes" : `No, ${devPct >= 0 ? "+" : ""}${c.x(devPct)} %` }),
    ];
    return { outputs, bands: e.bands };
  },
});

export const CIRCUIT_CALCULATORS: ReadonlyArray<CalculatorDef> = [
  ohmsLaw,
  power,
  seriesResistanceCalc,
  parallelResistanceCalc,
  seriesCapacitanceCalc,
  parallelCapacitanceCalc,
  voltageDividerCalc,
  currentDividerCalc,
  ledResistor,
  colourCodeDecoder,
  colourCodeEncoder,
];

export type { Ctx };
