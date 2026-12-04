// External numerical cross-check: NEXUS's own solvers against ngspice, on identical topologies and models.
//
// Each case builds a NEXUS circuit, exports it with NEXUS's SPICE exporter (sim/spice.ts), swaps the `.op` card for
// the analysis being compared (and adds an AC or PULSE spec to the driving source), runs it in ngspice, and compares
// the numbers with NEXUS's DC, AC or transient solution at the same points.
//
// ngspice is NOT a project dependency. It is run from the EEcircuit-engine package (ngspice compiled to WebAssembly,
// MIT), installed in a scratch folder outside the project:
//
//   mkdir -p /tmp/ngs && cd /tmp/ngs && npm init -y && npm install eecircuit-engine@1.9.0
//   node tools/validation/ngspice-compare.ts /tmp/ngs/node_modules/eecircuit-engine/dist/eecircuit-engine.mjs [out.json]
//
// The results are recorded in docs/VALIDATION.md and frozen in lib/nexus/__tests__/ngspice-reference.test.ts.

import { writeFileSync } from "node:fs";

import { circuit } from "../../lib/nexus/__tests__/circuit-helpers.ts";
import type { CircuitDoc } from "../../lib/nexus/circuit/model.ts";
import { acTemplateById } from "../../lib/nexus/circuit/templates-ac.ts";
import { templateById } from "../../lib/nexus/circuit/templates.ts";
import { tranTemplateById } from "../../lib/nexus/circuit/templates-tran.ts";
import { solveAc, transfer, magnitudeDb, phaseDeg, type AcOk } from "../../lib/nexus/sim/ac.ts";
import { solveDc } from "../../lib/nexus/sim/dc.ts";
import { exportSpice } from "../../lib/nexus/sim/spice.ts";
import { solveTransient, type TranConfig } from "../../lib/nexus/sim/transient.ts";

type Vec = { name: string; type: string; values: Array<number | { real: number; img: number }> };
type Raw = { dataType: string; data: Vec[] };

const enginePath = process.argv[2];
if (!enginePath) {
  console.error("usage: node tools/validation/ngspice-compare.ts <path to eecircuit-engine.mjs> [out.json]");
  process.exit(2);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { Simulation } = (await import(enginePath)) as any;
const sim = new Simulation();
await sim.start();

let runs = 0;
/** Silence ngspice's console chatter while it runs. */
async function ngspice(netlist: string): Promise<Raw & { header: string }> {
  const log = console.log;
  console.log = () => {};
  try {
    // A unique title per run: a netlist ngspice rejects leaves the previous plot in place, so refuse to read it.
    const title = `NEXUS run ${++runs}`;
    sim.setNetList([title, ...netlist.split("\n").slice(1)].join("\n"));
    const r = await sim.runSim();
    if (process.env.NGS_DEBUG) console.error(JSON.stringify((r.header ?? "").slice(0, 80)));
    if (!(r.header ?? "").toLowerCase().includes(`title: ${title.toLowerCase()}`)) throw new Error(`ngspice did not run this netlist:\n${netlist}`);
    return r;
  } finally {
    console.log = log;
  }
}

const OPTIONS = ".options reltol=1e-6 vntol=1e-9 abstol=1e-15 gmin=1e-12";
/** NEXUS export with `.op` replaced by `analysis`, and the source line for `source` rewritten by `srcSpec`. */
function netlist(doc: CircuitDoc, analysis: string, source?: { ref: string; spec: string }) {
  const ex = exportSpice(doc, "ngspice comparison");
  let lines = ex.text.trimEnd().split("\n");
  if (source) lines = lines.map((l) => (l.startsWith(`${source.ref} `) ? l.replace(/ DC \S+$/, ` ${source.spec}`) : l));
  lines = lines.flatMap((l) => (l === ".op" ? [OPTIONS, analysis] : [l]));
  return { text: lines.join("\n") + "\n", exported: ex.text, nodes: ex.nodes };
}

const vec = (r: Raw, name: string) => {
  const v = r.data.find((d) => d.name.toLowerCase() === name.toLowerCase());
  if (!v) throw new Error(`ngspice has no vector ${name} (has ${r.data.map((d) => d.name).join(", ")})`);
  return v.values;
};
const real = (x: number | { real: number; img: number }) => (typeof x === "number" ? x : x.real);
const cplx = (x: number | { real: number; img: number }) => (typeof x === "number" ? { re: x, im: 0 } : { re: x.real, im: x.img });

type Row = { case: string; quantity: string; unit: string; ngspice: number; nexus: number; absErr: number; relErr: number; exact?: number };
const rows: Row[] = [];
const netlists: Record<string, string> = {};
const push = (c: string, q: string, unit: string, ng: number, nx: number, exact?: number) => {
  const absErr = Math.abs(nx - ng);
  rows.push({ case: c, quantity: q, unit, ngspice: ng, nexus: nx, absErr, relErr: ng === 0 ? absErr : absErr / Math.abs(ng), exact });
};

// ---------- DC operating points ----------

async function dcCase(name: string, doc: CircuitDoc, nets: string[], partsI: Array<[string, string]> = []) {
  const nx = solveDc(doc);
  if (!nx.ok) throw new Error(`${name}: NEXUS DC failed: ${nx.diagnostics.map((d) => d.message).join("; ")}`);
  const nl = netlist(doc, ".op");
  netlists[name] = nl.text;
  const r = await ngspice(nl.text);
  for (const n of nets) {
    const v = nx.nodes.find((x) => x.net === n)?.v;
    if (v == null) throw new Error(`${name}: NEXUS has no net ${n}`);
    push(name, `V(${n})`, "V", real(vec(r, `v(${n.toLowerCase()})`)[0]), v);
  }
  for (const [label, ref] of partsI) {
    const p = nx.parts.find((x) => x.ref === ref);
    const op = p?.transistor;
    if (op?.type === "bjt") {
      push(name, `${label} I_C`, "A", real(vec(r, `@${ref.toLowerCase()}[ic]`)[0]), op.ic);
      push(name, `${label} I_B`, "A", real(vec(r, `@${ref.toLowerCase()}[ib]`)[0]), op.ib);
    } else if (op?.type === "mosfet") push(name, `${label} I_D`, "A", real(vec(r, `@${ref.toLowerCase()}[id]`)[0]), op.id);
  }
}

/** Device currents need `.save` lines (ngspice drops them by default). */
async function dcDevCase(name: string, doc: CircuitDoc, nets: string[], dev: Array<[string, string]>) {
  const nx = solveDc(doc);
  if (!nx.ok) throw new Error(`${name}: NEXUS DC failed`);
  /** The exporter's element name: a MOSFET called Q1 is written as M_Q1 (SPICE needs the M). */
  const spiceName = (ref: string) => {
    const letter = nx.parts.find((x) => x.ref === ref)?.transistor?.type === "bjt" ? "Q" : "M";
    return (ref.toUpperCase().startsWith(letter) ? ref : `${letter}_${ref}`).toLowerCase();
  };
  const saves = dev.map(([, ref]) => {
    const r = spiceName(ref);
    return nx.parts.find((x) => x.ref === ref)?.transistor?.type === "bjt" ? `.save all @${r}[ic] @${r}[ib]` : `.save all @${r}[id]`;
  });
  const base = netlist(doc, ".op");
  const text = base.text.replace(".op", `${saves.join("\n")}\n.op`);
  netlists[name] = text;
  const r = await ngspice(text);
  for (const n of nets) push(name, `V(${n})`, "V", real(vec(r, `v(${n.toLowerCase()})`)[0]), nx.nodes.find((x) => x.net === n)!.v!);
  for (const [label, ref] of dev) {
    const op = nx.parts.find((x) => x.ref === ref)?.transistor;
    const get = (q: string) => {
      const v = r.data.find((d) => d.name.toLowerCase() === `i(@${spiceName(ref)}[${q}])`);
      return v ? real(v.values[0]) : NaN;
    };
    if (op?.type === "bjt") {
      push(name, `${label} I_C`, "A", get("ic"), op.ic);
      push(name, `${label} I_B`, "A", get("ib"), op.ib);
    } else if (op?.type === "mosfet") push(name, `${label} I_D`, "A", get("id"), op.id);
  }
}

// ---------- AC ----------

async function acCase(name: string, id: string, freqs: number[]) {
  const tpl = acTemplateById(id)!;
  const doc = tpl.build();
  const src = tpl.analysis.stimulus[0].sourceRef;
  const nl = netlist(doc, ".ac dec 100 10 100k", { ref: src, spec: "DC 0 AC 1" });
  netlists[name] = nl.text;
  const r = await ngspice(nl.text);
  const f = vec(r, "frequency").map((x) => cplx(x).re);
  const out = vec(r, `v(${tpl.plot.out.toLowerCase()})`).map(cplx);
  for (const target of freqs) {
    const i = f.reduce((best, x, k) => (Math.abs(Math.log(x / target)) < Math.abs(Math.log(f[best] / target)) ? k : best), 0);
    const fi = f[i];
    const nx = solveAc(doc, { ...tpl.analysis, sweep: { kind: "point", start: fi, stop: fi, points: 1 } }) as AcOk;
    if (!nx.ok) throw new Error(`${name}: NEXUS AC failed`);
    const H = transfer(nx, tpl.plot.out, "0")![0];
    const ng = out[i];
    const ngDb = 20 * Math.log10(Math.hypot(ng.re, ng.im));
    const ngPh = (Math.atan2(ng.im, ng.re) * 180) / Math.PI;
    push(name, `|H| at ${fi.toPrecision(6)} Hz`, "dB", ngDb, magnitudeDb(H));
    push(name, `∠H at ${fi.toPrecision(6)} Hz`, "°", ngPh, phaseDeg(H));
  }
}

// ---------- Transient ----------

async function tranCase(name: string, doc: CircuitDoc, cfg: TranConfig, srcRef: string, v0: number, v1: number, net: string, times: number[], exact?: (t: number) => number) {
  const tr = 1e-9;
  const nxCfg: TranConfig = { ...cfg, sources: { [srcRef]: { kind: "step", v0, v1, tDelay: 0, tRise: tr } } };
  const nx = solveTransient(doc, nxCfg);
  if (!nx.complete) throw new Error(`${name}: NEXUS transient incomplete`);
  const tmax = cfg.tStep;
  const nl = netlist(doc, `.tran ${cfg.tStep} ${cfg.tStop} 0 ${tmax}`, { ref: srcRef, spec: `DC ${v0} PULSE(${v0} ${v1} 0 ${tr} ${tr} 10 20)` });
  netlists[name] = nl.text;
  const r = await ngspice(nl.text);
  const t = vec(r, "time").map(real);
  const y = vec(r, `v(${net.toLowerCase()})`).map(real);
  /** ngspice's own time points are not the output grid: interpolate linearly between its two nearest points. */
  const at = (s: number) => {
    let k = t.findIndex((x) => x >= s);
    if (k <= 0) return y[Math.max(0, k)];
    return y[k - 1] + ((y[k] - y[k - 1]) * (s - t[k - 1])) / (t[k] - t[k - 1]);
  };
  for (const s of times) {
    const i = Math.round(s / cfg.tStep);
    push(name, `V(${net}) at ${(s * 1e3).toPrecision(4)} ms`, "V", at(s), nx.voltages[net][i], exact?.(s));
  }
}

// ---------- The cases ----------

await dcCase("Voltage divider (template)", templateById("divider")!.build(), ["VOUT"]);
{
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 1000 }).add("D1", "diode", { model: "1n4148" }).w("V1.pos", "R1.1").w("R1.2", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg");
  await dcCase("1N4148, 5 V through 1 kΩ", c.doc, nets(c.doc));
}
{
  const c = circuit().add("V1", "vsource", { voltage: 12 }).add("R1", "resistor", { resistance: 220 }).add("D1", "diode", { model: "1n4007" }).w("V1.pos", "R1.1").w("R1.2", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg");
  await dcCase("1N4007, 12 V through 220 Ω", c.doc, nets(c.doc));
}
await dcCase("Red LED + 330 Ω (template)", templateById("led-resistor")!.build(), nets(templateById("led-resistor")!.build()));
await dcDevCase("NPN LED switch, saturated (template)", templateById("npn-led-switch")!.build(), nets(templateById("npn-led-switch")!.build()), [["Q1", "Q1"]]);
{
  // Forward-active common-emitter bias: 12 V, divider 47k/10k, RC 2.2k, RE 470.
  const c = circuit()
    .add("V1", "vsource", { voltage: 12 }).add("RB1", "resistor", { resistance: 47e3 }).add("RB2", "resistor", { resistance: 10e3 })
    .add("RC", "resistor", { resistance: 2200 }).add("RE", "resistor", { resistance: 470 }).add("Q1", "npn")
    .w("V1.pos", "RB1.1", "RC.1").w("RB1.2", "Q1.base", "RB2.1").w("RC.2", "Q1.collector").w("Q1.emitter", "RE.1").w("RE.2", "RB2.2", "V1.neg").gnd("V1.neg");
  await dcDevCase("2N3904 common-emitter bias (forward-active)", c.doc, nets(c.doc), [["Q1", "Q1"]]);
}
{
  const mk = (vgs: number, rd: number) =>
    circuit().add("V1", "vsource", { voltage: 10 }).add("VG", "vsource", { voltage: vgs }).add("RD", "resistor", { resistance: rd }).add("Q1", "nmos")
      .w("V1.pos", "RD.1").w("RD.2", "Q1.drain").w("VG.pos", "Q1.gate").w("Q1.source", "V1.neg", "VG.neg").gnd("V1.neg");
  const sat = mk(2.6, 330);
  await dcDevCase("2N7000, V_GS 2.6 V, R_D 330 Ω (saturation)", sat.doc, nets(sat.doc), [["Q1", "Q1"]]);
  const tri = mk(5, 1000);
  await dcDevCase("2N7000, V_GS 5 V, R_D 1 kΩ (triode)", tri.doc, nets(tri.doc), [["Q1", "Q1"]]);
}

{
  // Common-emitter amplifier, small signal: the bias circuit above plus a 10 µF coupling capacitor from a 0 V DC source
  // (AC 1 V) to the base, and the emitter bypassed with 100 µF. No device capacitances on either side, so the mid-band
  // gain is flat; this compares the linearised operating point (g_m, r_π, r_o).
  const c = circuit()
    .add("V1", "vsource", { voltage: 12 }).add("VS", "vsource", { voltage: 0 }).add("CIN", "capacitor", { capacitance: 10e-6 })
    .add("RB1", "resistor", { resistance: 47e3 }).add("RB2", "resistor", { resistance: 10e3 }).add("RC", "resistor", { resistance: 2200 })
    .add("RE", "resistor", { resistance: 470 }).add("CE", "capacitor", { capacitance: 100e-6 }).add("Q1", "npn").add("OUT", "label", { name: "VOUT" })
    .w("V1.pos", "RB1.1", "RC.1").w("RB1.2", "Q1.base", "RB2.1", "CIN.2").w("VS.pos", "CIN.1").w("RC.2", "Q1.collector", "OUT.net")
    .w("Q1.emitter", "RE.1", "CE.1").w("RE.2", "RB2.2", "V1.neg", "VS.neg", "CE.2").gnd("V1.neg");
  const name = "2N3904 common-emitter amplifier (AC, small signal)";
  const nl = netlist(c.doc, ".ac dec 10 10 100k", { ref: "VS", spec: "DC 0 AC 1" });
  netlists[name] = nl.text;
  const r = await ngspice(nl.text);
  const f = vec(r, "frequency").map((x) => cplx(x).re);
  const out = vec(r, "v(vout)").map(cplx);
  for (const target of [10, 100, 1000, 10000]) {
    const i = f.findIndex((x) => Math.abs(Math.log(x / target)) < 1e-6);
    const nx = solveAc(c.doc, { sweep: { kind: "point", start: f[i], stop: f[i], points: 1 }, stimulus: [{ sourceRef: "VS", magnitude: 1 }] }) as AcOk;
    if (!nx.ok) throw new Error(`${name}: NEXUS AC failed: ${JSON.stringify(nx.diagnostics)}`);
    const H = transfer(nx, "VOUT", "0")![0];
    push(name, `|A_v| at ${target} Hz`, "dB", 20 * Math.log10(Math.hypot(out[i].re, out[i].im)), magnitudeDb(H));
    push(name, `∠A_v at ${target} Hz`, "°", (Math.atan2(out[i].im, out[i].re) * 180) / Math.PI, phaseDeg(H));
  }
}
await acCase("RC low-pass 1 kΩ / 1 µF (AC)", "ac-rc-lowpass", [10, 100, 159.155, 1000, 10000]);
await acCase("Series RLC 10 mH / 1 µF / 10 Ω (AC)", "ac-series-rlc", [100, 1000, 1591.55, 3000, 30000]);

{
  const tpl = tranTemplateById("tran-rc-charge")!;
  await tranCase("RC charging 5 V, τ = 1 ms", tpl.build(), { ...tpl.analysis, initial: "op" }, "V1", 0, 5, "VC", [0.5e-3, 1e-3, 2e-3, 5e-3], (t) => 5 * (1 - Math.exp(-(t - 0.5e-9) / 1e-3)));
}
{
  const tpl = tranTemplateById("tran-rlc-step")!;
  await tranCase("Series RLC step 10 Ω / 10 mH / 1 µF", tpl.build(), { ...tpl.analysis, tStop: 3e-3 }, "V1", 0, 5, "VC", [0.1e-3, 0.315e-3, 0.629e-3, 1e-3, 2e-3, 3e-3], (t) => {
    // Underdamped series RLC step (ramp of 1 ns treated as a step at its midpoint): α = R/2L, ω_d = √(1/LC − α²).
    const a = 10 / (2 * 0.01), wd = Math.sqrt(1 / (0.01 * 1e-6) - a * a), s = t - 0.5e-9;
    return 5 * (1 - Math.exp(-a * s) * (Math.cos(wd * s) + (a / wd) * Math.sin(wd * s)));
  });
}

function nets(doc: CircuitDoc): string[] {
  const r = solveDc(doc);
  return r.ok ? r.nodes.filter((n) => n.net !== "0" && n.v != null).map((n) => n.net) : [];
}

// ---------- Report ----------

const header = (await ngspice("v\nV1 a 0 1\nR1 a 0 1\n.op\n.end\n")).header;
const version = /Command: (ngspice-[^,]+)/.exec(header)?.[1] ?? "ngspice (version not reported)";
const fmt = (x: number) => (Math.abs(x) >= 1e-3 && Math.abs(x) < 1e5 ? x.toPrecision(8) : x.toExponential(6));
console.log(`Reference: ${version} via eecircuit-engine (WebAssembly), ${OPTIONS}`);
console.log("| Case | Quantity | ngspice | NEXUS | Abs. error | Rel. error | Closed form |\n|---|---|---|---|---|---|---|");
for (const r of rows)
  console.log(`| ${r.case} | ${r.quantity} | ${fmt(r.ngspice)} ${r.unit} | ${fmt(r.nexus)} ${r.unit} | ${r.absErr.toExponential(2)} | ${r.relErr.toExponential(2)} | ${r.exact == null ? "" : `${fmt(r.exact)} (ngspice ${Math.abs(r.ngspice - r.exact).toExponential(1)}, NEXUS ${Math.abs(r.nexus - r.exact).toExponential(1)})`} |`);
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify({ reference: version, options: OPTIONS, rows, netlists }, null, 2));
process.exit(0);
