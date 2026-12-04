// NEXUS DC operating-point solver: Modified Nodal Analysis (MNA) with Newton–Raphson for diodes, LEDs and transistors.
//
// Unknowns: x = [v_1 … v_n, i_1 … i_m]   node voltages (node 0 = ground) and the currents of voltage-defined branches
// Equations: A·x = b
//   resistor (a,b,R):          G = 1/R stamped into [a,a] [b,b] += G, [a,b] [b,a] −= G
//   voltage branch k (p,q,E):  A[p][n+k] += 1, A[q][n+k] −= 1, A[n+k][p] += 1, A[n+k][q] −= 1, b[n+k] = E
//                              (independent sources, ideal inductors at DC with E = 0, closed switches with E = 0)
//                              i_k is the current entering the + node and flowing through the branch to the − node.
//   current source (in→out, I): b[out] += I, b[in] −= I
//   diode (a,k): Shockley I = Is·(exp(V/(n·Vt)) − 1) + gmin·V, linearised at V₀ each iteration as a conductance
//                g = Is/(n·Vt)·exp(V₀/(n·Vt)) + gmin in parallel with a current source Ieq = I(V₀) − g·V₀.
//                Series resistance Rs is an ordinary resistor to an internal node.
//   BJT (c,b,e) and MOSFET (d,g,s): the equations in ./devices.ts (Ebers–Moll, square law) linearised each iteration as
//                a 3×3 conductance block g[k][l] = ∂I_k/∂V_l plus Norton currents ieq = I(V₀) − g·V₀.
//                Junction steps are limited with pnjlim (BJT V_BE, V_BC) and fetlim/limvds (MOSFET V_GS, V_DS) as in SPICE3.
//
// Convergence: an iteration converges when no device voltage was limited and every unknown changed by less than
// reltol·|x| + vntol (voltages) or + abstol (branch currents), after at least two iterations. Plain Newton (from
// SPICE-style initial junction voltages) is tried first; if it fails, gmin stepping (1e-2 → 1e-12 S from every node to
// ground, then 0), then source stepping (sources ramped 10 % → 100 %). Each Newton run is capped at maxIter iterations.
// If everything fails the result is E-NOCONV with no values.
//
// Before any matrix is built the topology is checked (no ground, floating islands, current-source cut-sets, loops of
// voltage-defined branches, contradictory sources, unsupported parts, invalid parameters). If a check fails, or the
// matrix is singular, or Newton does not converge, the result is { ok: false } with diagnostics and NO values.

import { endKey, type CircuitDoc, type Part } from "../circuit/model.ts";
import { buildNetlist, type Netlist } from "../circuit/nets.ts";
import { bjtModelOf, bjtParamsOf, diodeModelOf, mosModelOf, mosParamsOf, numParam, paramOf, partParamErrors, specOf, VT_27C, type DiodeModel } from "../circuit/parts.ts";
import {
  bjtCurrents,
  bjtFrame,
  bjtLinearize,
  bjtRegion,
  junctionVcrit,
  mosCurrents,
  mosFrame,
  mosLimit,
  mosLinearize,
  mosRegion,
  mosVth,
  pnjlim,
  type BjtParams,
  type BjtRegion,
  type MosParams,
  type MosRegion,
  type TerminalLinearization,
} from "./devices.ts";
import { residual, solveDense } from "./linalg.ts";

export { pnjlim };

// ---------- Public types ----------

export type Severity = "error" | "warning" | "info";
export type Diagnostic = {
  readonly severity: Severity;
  readonly code: string;
  readonly message: string;
  /** Part ids involved. */
  readonly parts: ReadonlyArray<string>;
  /** Net names involved. */
  readonly nets?: ReadonlyArray<string>;
};

export type TerminalResult = { readonly pin: string; readonly net: string; readonly v: number | null; /** current INTO the part at this pin, A */ readonly i: number | null };

export type PartResult = {
  readonly id: string;
  readonly ref: string;
  readonly kind: string;
  /** Voltage from the first to the second terminal (pin order of the spec), V. null if indeterminate. */
  readonly v: number | null;
  /** Current through the part from the first to the second terminal, A. */
  readonly i: number | null;
  /** Power absorbed, W (negative = delivering). */
  readonly p: number | null;
  readonly terminals: ReadonlyArray<TerminalResult>;
  /** LEDs: forward current relative to 20 mA, clamped to 0…1.5. */
  readonly brightness?: number;
  readonly state?: string;
  /** Transistors only: the operating point in device terms (terminal currents are INTO the device). */
  readonly transistor?: TransistorOp;
};

export type TransistorOp =
  | {
      readonly type: "bjt";
      readonly polarity: "npn" | "pnp";
      readonly region: BjtRegion;
      /** V_B − V_E, V_C − V_E, V_B − V_C (actual, not mirrored), V. */
      readonly vbe: number;
      readonly vce: number;
      readonly vbc: number;
      readonly ic: number;
      readonly ib: number;
      readonly ie: number;
      /** I_C / I_B (null when I_B ≈ 0). */
      readonly beta: number | null;
    }
  | {
      readonly type: "mosfet";
      readonly polarity: "nmos" | "pmos";
      readonly region: MosRegion;
      /** V_G − V_S, V_D − V_S (actual), V. */
      readonly vgs: number;
      readonly vds: number;
      /** Current into the drain, A (gate current is 0). */
      readonly id: number;
      /** Threshold in SPICE convention (VTO), V. */
      readonly vth: number;
    };

export type NodeResult = { readonly net: string; readonly key: string; readonly v: number | null };

export type SolveStats = {
  readonly unknowns: number;
  readonly iterations: number;
  readonly method: "linear" | "newton" | "gmin-stepping" | "source-stepping";
  /** ‖A·x − b‖∞ of the final linear system. */
  readonly residual: number;
  /** Largest KCL error at any node using the exact nonlinear device equations, A. */
  readonly kclMax: number;
  /** Σ absorbed power over every element, W (≈ 0 by Tellegen's theorem). */
  readonly powerSum: number;
  /** Σ |absorbed power|, W, the scale for powerSum. */
  readonly powerScale: number;
};

export type DcResult =
  | {
      readonly ok: true;
      readonly key: string;
      readonly nodes: ReadonlyArray<NodeResult>;
      readonly parts: ReadonlyArray<PartResult>;
      readonly diagnostics: ReadonlyArray<Diagnostic>;
      readonly stats: SolveStats;
    }
  | { readonly ok: false; readonly key: string; readonly diagnostics: ReadonlyArray<Diagnostic> };

export type DcOptions = {
  readonly reltol?: number;
  readonly vntol?: number;
  readonly abstol?: number;
  readonly maxIter?: number;
  readonly gmin?: number;
  /** Extra ideal resistors between nets (by net name), e.g. a 10 MΩ voltmeter input. */
  readonly extraResistors?: ReadonlyArray<{ readonly a: string; readonly b: string; readonly r: number; readonly label: string }>;
  /** Insert a series resistance at one pin (an inline ammeter's burden resistance). */
  readonly insertAt?: { readonly part: string; readonly pin: string; readonly r: number; readonly label: string };
};

export const DEFAULTS = { reltol: 1e-6, vntol: 1e-6, abstol: 1e-12, maxIter: 150, gmin: 1e-12 } as const;
/** A pot or other section below this resistance is treated as an ideal short (a 0 V branch). */
export const SHORT_OHMS = 1e-6;

// ---------- Electrical key (result invalidation) ----------

/**
 * A fingerprint of everything that affects the DC solution: parts, their electrical parameters and the nets.
 * Moving a part in either view leaves it unchanged; rewiring, re-seating or editing a value changes it.
 */
export function electricalKey(doc: CircuitDoc, nl: Netlist = buildNetlist(doc)): string {
  const parts = [...doc.parts]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((p) => {
      const spec = specOf(p.kind);
      const params = (spec?.params ?? []).filter((s) => s.electrical).map((s) => `${s.key}=${String(paramOf(p, s.key))}`);
      return `${p.id}:${p.kind}:${params.join(",")}`;
    });
  const nets = nl.nets.map((n) => n.pins.map(endKey).sort().join("+")).sort();
  return `${parts.join(";")}|${nets.join("|")}`;
}

// ---------- Internal element list ----------

type ER = { t: "R"; a: number; b: number; r: number; owner: string; sec: string };
type EV = { t: "V"; a: number; b: number; e: number; owner: string; role: "source" | "inductor" | "switch" | "short"; k: number };
type EI = { t: "I"; from: number; to: number; i: number; owner: string };
type ED = { t: "D"; a: number; k: number; m: DiodeModel; owner: string };
type EQ = { t: "Q"; c: number; b: number; e: number; m: BjtParams; owner: string };
type EM = { t: "M"; d: number; g: number; s: number; m: MosParams; owner: string };
type El = ER | EV | EI | ED | EQ | EM;

/** The nodes an element touches, in its terminal order. */
const nodesOf = (el: El): number[] =>
  el.t === "I" ? [el.from, el.to] : el.t === "D" ? [el.a, el.k] : el.t === "Q" ? [el.c, el.b, el.e] : el.t === "M" ? [el.d, el.g, el.s] : [el.a, el.b];

type Flat = {
  els: El[];
  /** Node names: index 0 is ground. */
  names: string[];
  netIndex: Map<string, number>;
  pinNode: (part: string, pin: string) => number;
};

function flatten(doc: CircuitDoc, nl: Netlist, opt: DcOptions): Flat {
  const netIndex = new Map<string, number>();
  const names: string[] = ["0"];
  for (const n of nl.nets) {
    if (n.ground) netIndex.set(n.key, 0);
    else {
      netIndex.set(n.key, names.length);
      names.push(n.name);
    }
  }
  const byName = new Map(nl.nets.map((n) => [n.name, netIndex.get(n.key)!]));
  const newNode = (name: string) => {
    names.push(name);
    return names.length - 1;
  };
  const ins = opt.insertAt;
  let insNode = -1;
  const els: El[] = [];
  const rawPin = (part: string, pin: string) => netIndex.get(nl.ofPin.get(`p:${part}.${pin}`)!.key)!;
  if (ins) {
    insNode = newNode(`${ins.label}_meter`);
    els.push({ t: "R", a: insNode, b: rawPin(ins.part, ins.pin), r: ins.r, owner: `@meter`, sec: ins.label });
  }
  const pinNode = (part: string, pin: string) => (ins && ins.part === part && ins.pin === pin ? insNode : rawPin(part, pin));

  const addR = (a: number, b: number, r: number, owner: string, sec: string) => {
    if (r < SHORT_OHMS) els.push({ t: "V", a, b, e: 0, owner, role: "short", k: -1 });
    else els.push({ t: "R", a, b, r, owner, sec });
  };

  for (const p of doc.parts) {
    const n = (pin: string) => pinNode(p.id, pin);
    switch (p.kind) {
      case "resistor":
        addR(n("1"), n("2"), numParam(p, "resistance"), p.id, "R");
        break;
      case "pot": {
        const R = numParam(p, "resistance");
        const a = numParam(p, "position");
        addR(n("1"), n("w"), a * R, p.id, "1w");
        addR(n("w"), n("3"), (1 - a) * R, p.id, "w3");
        break;
      }
      case "capacitor":
        break; // open circuit at DC steady state
      case "inductor":
        els.push({ t: "V", a: n("1"), b: n("2"), e: 0, owner: p.id, role: "inductor", k: -1 });
        break;
      case "switch":
        if (paramOf(p, "closed") === true) els.push({ t: "V", a: n("1"), b: n("2"), e: 0, owner: p.id, role: "switch", k: -1 });
        break;
      case "vsource":
        els.push({ t: "V", a: n("pos"), b: n("neg"), e: numParam(p, "voltage"), owner: p.id, role: "source", k: -1 });
        break;
      case "isource":
        els.push({ t: "I", from: n("in"), to: n("out"), i: numParam(p, "current"), owner: p.id });
        break;
      case "led":
      case "diode": {
        const m = diodeModelOf(p)!;
        const a = n("anode");
        const k = n("cathode");
        if (m.rs > 0) {
          const x = newNode(`${p.ref}#j`);
          els.push({ t: "R", a, b: x, r: m.rs, owner: p.id, sec: "rs" });
          els.push({ t: "D", a: x, k, m, owner: p.id });
        } else els.push({ t: "D", a, k, m, owner: p.id });
        break;
      }
      case "npn":
      case "pnp":
        els.push({ t: "Q", c: n("collector"), b: n("base"), e: n("emitter"), m: bjtParamsOf(p)!, owner: p.id });
        break;
      case "nmos":
      case "pmos":
        els.push({ t: "M", d: n("drain"), g: n("gate"), s: n("source"), m: mosParamsOf(p)!, owner: p.id });
        break;
      default:
        break; // ground, label: connectivity only. Design-only parts are rejected before flattening.
    }
  }
  for (const x of opt.extraResistors ?? []) {
    const a = byName.get(x.a);
    const b = byName.get(x.b);
    if (a !== undefined && b !== undefined) els.push({ t: "R", a, b, r: x.r, owner: "@meter", sec: x.label });
  }
  return { els, names, netIndex, pinNode };
}

// ---------- Topology checks ----------

class WeightedUF {
  parent: number[];
  off: number[]; // V(x) − V(parent)
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
    this.off = new Array(n).fill(0);
  }
  find(x: number): [number, number] {
    let o = 0;
    let r = x;
    while (this.parent[r] !== r) {
      o += this.off[r];
      r = this.parent[r];
    }
    return [r, o];
  }
  /** Asserts V(a) − V(b) = e. Returns the implied difference if a and b were already joined, else null. */
  union(a: number, b: number, e: number): number | null {
    const [ra, oa] = this.find(a);
    const [rb, ob] = this.find(b);
    if (ra === rb) return oa - ob;
    // V(ra) = V(a) − oa, V(rb) = V(b) − ob; V(a) − V(b) = e ⇒ V(ra) − V(rb) = e − oa + ob
    this.parent[ra] = rb;
    this.off[ra] = e - oa + ob;
    return null;
  }
}

function simpleUF(n: number) {
  const p = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (p[x] === x ? x : (p[x] = find(p[x])));
  return { find, union: (a: number, b: number) => (p[find(a)] = find(b)) };
}

const refOfId = (doc: CircuitDoc) => {
  const m = new Map(doc.parts.map((p) => [p.id, p.ref]));
  return (id: string) => m.get(id) ?? (id === "@meter" ? "meter" : id);
};

// ---------- Diode helpers ----------

const nvt = (m: DiodeModel) => m.n * VT_27C;
const vcrit = (m: DiodeModel) => nvt(m) * Math.log(nvt(m) / (Math.SQRT2 * m.is));
const EXP_LIM = 80;

/** Diode current and conductance with a linear continuation beyond exp(80) for numerical safety. */
function diodeIG(m: DiodeModel, v: number, gmin: number): [number, number] {
  const vt = nvt(m);
  const arg = v / vt;
  let i: number, g: number;
  if (arg > EXP_LIM) {
    const e = Math.exp(EXP_LIM);
    i = m.is * (e * (1 + arg - EXP_LIM) - 1);
    g = (m.is * e) / vt;
  } else {
    const e = Math.exp(arg);
    i = m.is * (e - 1);
    g = (m.is * e) / vt;
  }
  return [i + gmin * v, g + gmin];
}

// pnjlim (SPICE3 junction limiting) lives in ./devices.ts and is re-exported above.

// ---------- Solver ----------

export function solveDc(doc: CircuitDoc, options: DcOptions = {}): DcResult {
  const opt = { ...DEFAULTS, ...options };
  const nl = buildNetlist(doc);
  const key = electricalKey(doc, nl);
  const ref = refOfId(doc);
  const diags: Diagnostic[] = [];
  const fail = (): DcResult => ({ ok: false, key, diagnostics: diags });

  // 1. Something to solve, every part supported, every parameter valid, a ground reference.
  const electrical = doc.parts.filter((p) => specOf(p.kind)?.sim !== "annotation" && p.kind !== "ground");
  if (electrical.length === 0) {
    diags.push({ severity: "error", code: "E-EMPTY", message: "Nothing to simulate: place a source and some parts first.", parts: [] });
    return fail();
  }
  const unsupported = doc.parts.filter((p) => specOf(p.kind)?.sim === "design-only" || !specOf(p.kind));
  if (unsupported.length) {
    diags.push({
      severity: "error",
      code: "E-UNSUPPORTED",
      message: `${unsupported.map((p) => `${p.ref} (${specOf(p.kind)?.name ?? p.kind})`).join(", ")} ${unsupported.length === 1 ? "has" : "have"} no simulation model yet. NEXUS does not substitute an approximate model: remove ${unsupported.length === 1 ? "it" : "them"} to run DC analysis.`,
      parts: unsupported.map((p) => p.id),
    });
  }
  for (const p of doc.parts)
    for (const m of partParamErrors(p)) diags.push({ severity: "error", code: "E-PARAM", message: m, parts: [p.id] });
  if (!doc.parts.some((p) => p.kind === "ground")) {
    diags.push({ severity: "error", code: "E-NOGND", message: "No ground reference. Place a ground symbol (it defines 0 V) on the negative side of your supply.", parts: [] });
  }
  if (diags.some((d) => d.severity === "error")) return fail();

  const flat = flatten(doc, nl, opt);
  const N = flat.names.length;

  // 2. Voltage-defined branches: shorts, loops and contradictions.
  const wuf = new WeightedUF(N);
  const forest: Array<Array<{ to: number; el: EV }>> = Array.from({ length: N }, () => []);
  const skipped = new Set<EV>();
  for (const el of flat.els) {
    if (el.t !== "V") continue;
    if (el.a === el.b) {
      if (Math.abs(el.e) > 0) {
        diags.push({ severity: "error", code: "E-VSHORT", message: `${ref(el.owner)} is short-circuited: both of its terminals are on net ${flat.names[el.a]}. An ideal ${el.e} V source cannot have 0 V across it.`, parts: [el.owner], nets: [flat.names[el.a]] });
      } else skipped.add(el); // a 0 V branch across a single node carries an undetermined share of nothing: drop it
      continue;
    }
    const implied = wuf.union(el.a, el.b, el.e);
    if (implied !== null) {
      // Find the existing path of voltage branches between a and b, for the message.
      const prev = new Map<number, { from: number; el: EV }>();
      const q = [el.a];
      prev.set(el.a, { from: -1, el });
      while (q.length) {
        const u = q.shift()!;
        if (u === el.b) break;
        for (const { to, el: e2 } of forest[u]) if (!prev.has(to)) (prev.set(to, { from: u, el: e2 }), q.push(to));
      }
      const loop: string[] = [el.owner];
      for (let u = el.b; prev.get(u) && prev.get(u)!.from !== -1; u = prev.get(u)!.from) loop.push(prev.get(u)!.el.owner);
      const names = [...new Set(loop)].map(ref);
      const contradictory = Math.abs(implied - el.e) > 1e-9 * Math.max(1, Math.abs(el.e), Math.abs(implied));
      diags.push(
        contradictory
          ? {
              severity: "error",
              code: "E-VCONFLICT",
              message: `Contradictory ideal voltages: ${names.join(", ")} form a loop that forces ${flat.names[el.a]}−${flat.names[el.b]} to be both ${fmtV(implied)} and ${fmtV(el.e)}. Ideal sources, closed switches and DC inductors have zero resistance, so no current could satisfy both (in a real circuit, a destructive short).`,
              parts: [...new Set(loop)],
            }
          : {
              severity: "error",
              code: "E-VLOOP",
              message: `${names.join(", ")} form a loop of ideal zero-resistance branches (sources, closed switches or DC inductors). The voltages agree but the current around the loop is undetermined. Add a resistance in the loop.`,
              parts: [...new Set(loop)],
            },
      );
      continue;
    }
    forest[el.a].push({ to: el.b, el });
    forest[el.b].push({ to: el.a, el });
  }
  if (diags.some((d) => d.severity === "error")) return fail();

  // 3. DC paths to ground. Conducting at DC: resistors, voltage branches, diodes, BJT junctions (B–E, B–C) and MOSFET
  //    channels (D–S, at least gmin). Not: capacitors, open switches, current sources, MOSFET gates. Nodes with no such
  //    path are floating; a current source feeding a floating island is a contradiction (KCL cannot hold), otherwise
  //    the island's voltages are simply undefined.
  const cuf = simpleUF(N);
  for (const el of flat.els) {
    if (el.t === "R" || (el.t === "V" && !skipped.has(el))) cuf.union(el.a, el.b);
    else if (el.t === "D") cuf.union(el.a, el.k);
    else if (el.t === "Q") (cuf.union(el.b, el.e), cuf.union(el.b, el.c));
    else if (el.t === "M") cuf.union(el.d, el.s);
  }
  const groundRoot = cuf.find(0);
  const injection = new Map<number, { sum: number; parts: Set<string> }>();
  for (const el of flat.els) {
    if (el.t !== "I") continue;
    for (const [node, sign] of [
      [el.to, 1],
      [el.from, -1],
    ] as const) {
      const r = cuf.find(node);
      if (r === groundRoot) continue;
      const g = injection.get(r) ?? { sum: 0, parts: new Set<string>() };
      g.sum += sign * el.i;
      g.parts.add(el.owner);
      injection.set(r, g);
    }
  }
  for (const [root, g] of injection) {
    if (Math.abs(g.sum) > 0) {
      const nets = flat.names.filter((_, i) => cuf.find(i) === root && !flat.names[i].includes("#"));
      diags.push({
        severity: "error",
        code: "E-ICUT",
        message: `${[...g.parts].map(ref).join(", ")} drives current into ${nets.join(", ")}, which has no DC path back (only capacitors, open switches or current sources). KCL cannot be satisfied: there is no DC solution.`,
        parts: [...g.parts],
        nets,
      });
    }
  }
  if (diags.some((d) => d.severity === "error")) return fail();
  const floating = new Set<number>();
  for (let i = 1; i < N; i++) if (cuf.find(i) !== groundRoot) floating.add(i);
  // A MOSFET whose channel is connected but whose gate floats has an undefined state: refuse rather than guess.
  for (const el of flat.els) {
    if (el.t !== "M" || !floating.has(el.g) || (floating.has(el.d) && floating.has(el.s))) continue;
    diags.push({
      severity: "error",
      code: "E-GATEFLOAT",
      message: `${ref(el.owner)}'s gate (net ${flat.names[el.g]}) has no DC path to any voltage. A MOSFET gate draws no DC current, so its voltage, and whether the transistor is on, is undefined. Connect the gate through a resistor to a defined voltage (for example a pull-down to ground).`,
      parts: [el.owner],
      nets: [flat.names[el.g]],
    });
  }
  if (diags.some((d) => d.severity === "error")) return fail();
  if (floating.size) {
    const nets = [...floating].map((i) => flat.names[i]).filter((s) => !s.includes("#"));
    const parts = new Set<string>();
    for (const el of flat.els) if (nodesOf(el).some((x) => floating.has(x))) parts.add(el.owner);
    diags.push({
      severity: "warning",
      code: "W-FLOAT",
      message: `Floating: ${nets.join(", ")} ${nets.length === 1 ? "has" : "have"} no DC path to ground (only through capacitors, open switches or nothing), so the DC voltage there is undefined and shown as “—”. This is not the same as an open end on a resistor, which simply sits at the voltage of its other side.`,
      parts: [...parts].filter((x) => !x.startsWith("@")),
      nets,
    });
  }

  // 4. Number the unknowns: determinate nodes 1..n, then one current per voltage branch.
  const idx = new Int32Array(N).fill(-1);
  let n = 0;
  for (let i = 1; i < N; i++) if (!floating.has(i)) idx[i] = n++;
  const live = (a: number) => a === 0 || idx[a] >= 0;
  const els = flat.els.filter((el) => {
    if (el.t === "V" && skipped.has(el)) return false;
    return nodesOf(el).every(live);
  });
  let m = 0;
  for (const el of els) if (el.t === "V") el.k = m++;
  const size = n + m;
  const row = (node: number) => (node === 0 ? -1 : idx[node]);

  // Nonlinear devices and their Newton state: diodes 1 value (V_D), BJTs 2 (V_BE, V_BC), MOSFETs 2 (V_GS, V_DS),
  // all in the device's N frame. The matrix is linearised at the (limited) state, not at the raw solution.
  type Dev = { el: ED | EQ | EM; off: number };
  const devs: Dev[] = [];
  let stateLen = 0;
  for (const el of els)
    if (el.t === "D" || el.t === "Q" || el.t === "M") {
      devs.push({ el, off: stateLen });
      stateLen += el.t === "D" ? 1 : 2;
    }
  const nonlinear = devs.length > 0;
  const vcritQ = (q: BjtParams) => junctionVcrit(q.is, q.vt);

  const assemble = (st: Float64Array, gNode: number, src: number) => {
    const A = Array.from({ length: size }, () => new Float64Array(size));
    const b = new Float64Array(size);
    const G = (a: number, c: number, g: number) => {
      const i = row(a);
      const j = row(c);
      if (i >= 0) A[i][i] += g;
      if (j >= 0) A[j][j] += g;
      if (i >= 0 && j >= 0) {
        A[i][j] -= g;
        A[j][i] -= g;
      }
    };
    const J = (from: number, to: number, cur: number) => {
      // current `cur` leaves node `from` and enters node `to`
      const i = row(from);
      const j = row(to);
      if (i >= 0) b[i] -= cur;
      if (j >= 0) b[j] += cur;
    };
    /** A multi-terminal device: I_k ≈ Σ g[k][l]·V_l + ieq_k leaves node k into the device. */
    const stamp = (nodes: number[], lin: TerminalLinearization, v0: number[]) => {
      for (let k = 0; k < nodes.length; k++) {
        const r = row(nodes[k]);
        if (r < 0) continue;
        let ieq = lin.i[k];
        for (let l = 0; l < nodes.length; l++) {
          const g = lin.g[k][l];
          ieq -= g * v0[l];
          const c = row(nodes[l]);
          if (c >= 0) A[r][c] += g;
        }
        b[r] -= ieq;
      }
    };
    for (const el of els) {
      if (el.t === "R") G(el.a, el.b, 1 / el.r);
      else if (el.t === "I") J(el.from, el.to, el.i * src);
      else if (el.t === "V") {
        const i = row(el.a);
        const j = row(el.b);
        const k = n + el.k;
        if (i >= 0) (A[i][k] += 1, (A[k][i] += 1));
        if (j >= 0) (A[j][k] -= 1, (A[k][j] -= 1));
        b[k] = el.e * src;
      }
    }
    for (const { el, off } of devs) {
      if (el.t === "D") {
        const v0 = st[off];
        const [id, gd] = diodeIG(el.m, v0, opt.gmin);
        G(el.a, el.k, gd);
        J(el.a, el.k, id - gd * v0);
      } else if (el.t === "Q") {
        const vbe = st[off];
        const vbc = st[off + 1];
        const p = el.m.polarity;
        // Node voltages consistent with the state (only differences matter): V_E = 0.
        stamp([el.c, el.b, el.e], bjtLinearize(el.m, vbe, vbc, opt.gmin), [p * (vbe - vbc), p * vbe, 0]);
      } else {
        const vgs = st[off];
        const vds = st[off + 1];
        const p = el.m.polarity;
        stamp([el.d, el.g, el.s], mosLinearize(el.m, vgs, vds, opt.gmin), [p * vds, p * vgs, 0]);
      }
    }
    if (gNode > 0) for (let i = 0; i < n; i++) A[i][i] += gNode;
    return { A, b };
  };

  const volt = (x: Float64Array, node: number) => (node === 0 ? 0 : x[idx[node]]);
  /** Raw device state implied by a solution vector. */
  const stateOf = (x: Float64Array) => {
    const st = new Float64Array(stateLen);
    for (const { el, off } of devs) {
      if (el.t === "D") st[off] = volt(x, el.a) - volt(x, el.k);
      else if (el.t === "Q") {
        const f = bjtFrame(el.m, volt(x, el.c), volt(x, el.b), volt(x, el.e));
        st[off] = f.vbe;
        st[off + 1] = f.vbc;
      } else {
        const f = mosFrame(el.m, volt(x, el.d), volt(x, el.g), volt(x, el.s));
        st[off] = f.vgs;
        st[off + 1] = f.vds;
      }
    }
    return st;
  };
  /** Applies step limiting; returns the limited state and whether anything was limited. */
  const limit = (raw: Float64Array, old: Float64Array): [Float64Array, boolean] => {
    const next = Float64Array.from(raw);
    let limited = false;
    const set = (i: number, v: number) => {
      if (Math.abs(v - raw[i]) > 1e-12 * (1 + Math.abs(raw[i]))) {
        next[i] = v;
        limited = true;
      }
    };
    for (const { el, off } of devs) {
      if (el.t === "D") set(off, pnjlim(raw[off], old[off], nvt(el.m), vcrit(el.m)));
      else if (el.t === "Q") {
        const vc = vcritQ(el.m);
        set(off, pnjlim(raw[off], old[off], el.m.vt, vc));
        set(off + 1, pnjlim(raw[off + 1], old[off + 1], el.m.vt, vc));
      } else {
        const l = mosLimit(el.m, raw[off], raw[off + 1], old[off], old[off + 1]);
        set(off, l.vgs);
        set(off + 1, l.vds);
      }
    }
    return [next, limited];
  };

  type Run = { ok: true; x: Float64Array; vd: Float64Array; it: number; res: number } | { ok: false; reason: "singular" | "noconv"; row?: number; it: number };
  let totalIt = 0;
  let solvedOnce = false;
  let singularLater = false;
  const newton = (x0: Float64Array, st0: Float64Array, gNode: number, src: number): Run => {
    let x: Float64Array = x0;
    let st: Float64Array = Float64Array.from(st0);
    for (let it = 1; it <= opt.maxIter; it++) {
      totalIt++;
      const { A, b } = assemble(st, gNode, src);
      const s = solveDense(A, b);
      if (!s.ok) {
        if (solvedOnce) singularLater = true;
        return { ok: false, reason: "singular", row: s.row, it };
      }
      solvedOnce = true;
      const [next, limited] = limit(stateOf(s.x), st);
      let conv = !limited;
      if (conv && nonlinear) {
        for (let i = 0; i < size && conv; i++) {
          const tol = opt.reltol * Math.max(Math.abs(s.x[i]), Math.abs(x[i] ?? 0)) + (i < n ? opt.vntol : opt.abstol);
          if (!(Math.abs(s.x[i] - (x[i] ?? 0)) <= tol)) conv = false;
        }
        if (it === 1) conv = false;
      }
      x = s.x;
      st = next;
      if (conv || !nonlinear) return { ok: true, x, vd: st, it, res: residual(A, s.x, b) };
    }
    return { ok: false, reason: "noconv", it: opt.maxIter };
  };

  const zero: Float64Array = new Float64Array(size);
  // Initial state (SPICE MODEINITJCT style): diodes at 0 V, BJTs with V_BE = Vcrit and V_BC = 0, MOSFETs at threshold.
  const st0: Float64Array = new Float64Array(stateLen);
  for (const { el, off } of devs) {
    if (el.t === "Q") st0[off] = vcritQ(el.m);
    else if (el.t === "M") st0[off] = mosVth(el.m);
  }
  const singular = (r: Extract<Run, { ok: false }>): DcResult => {
    const rr = r.row ?? 0;
    const what = rr < n ? `node ${flat.names[[...idx].indexOf(rr)] ?? "?"}` : `the current of a voltage branch`;
    diags.push({
      severity: "error",
      code: "E-SINGULAR",
      message: `The circuit matrix is singular (pivot for ${what} vanished). The circuit has no unique DC solution; check for parts connected only to each other or ideal elements in contradiction.`,
      parts: [],
    });
    return fail();
  };
  let method: SolveStats["method"] = nonlinear ? "newton" : "linear";
  let run = newton(zero, st0, 0, 1);
  // A linear circuit's singular matrix is structural. With nonlinear devices it may only be an "off" device's tiny
  // conductance at the starting point, so the fallbacks get a chance first.
  if (!run.ok && run.reason === "singular" && !nonlinear) return singular(run);
  if (!run.ok) {
    // Fallback 1: gmin stepping (a conductance from every node to ground, reduced decade by decade).
    method = "gmin-stepping";
    let x: Float64Array = zero;
    let vd: Float64Array = st0;
    let good = true;
    for (let g = 1e-2; g >= 1e-12 * 0.99; g /= 10) {
      const r = newton(x, vd, g, 1);
      if (!r.ok) {
        good = false;
        break;
      }
      x = r.x;
      vd = r.vd;
    }
    run = good ? newton(x, vd, 0, 1) : run;
    if (!run.ok) {
      // Fallback 2: source stepping (ramp every source from 10 % to 100 %).
      method = "source-stepping";
      x = zero;
      vd = st0;
      good = true;
      for (let s = 1; s <= 10; s++) {
        const r = newton(x, vd, 0, s / 10);
        if (!r.ok) {
          good = false;
          break;
        }
        x = r.x;
        vd = r.vd;
      }
      run = good ? newton(x, vd, 0, 1) : run;
    }
    // Singular before any solve succeeded: structural. Singular only after some iterations: the device conductances
    // grew beyond what the matrix can hold, which is a convergence failure, not a topology fault.
    if (!run.ok && run.reason === "singular" && !solvedOnce) return singular(run);
    if (!run.ok) {
      diags.push({
        severity: "error",
        code: "E-NOCONV",
        message: `Newton–Raphson did not converge (${opt.maxIter} iterations; gmin stepping and source stepping also failed). No result is shown rather than an unconverged one.${singularLater ? " The device conductances grew too large to solve: check for a diode or transistor junction connected straight across a voltage source with no resistor to limit its current." : ""}`,
        parts: devs.map((d) => d.el.owner),
      });
      return fail();
    }
  }
  const x = run.x;

  // 5. Results.
  const V = (node: number): number | null => (node === 0 ? 0 : idx[node] >= 0 ? x[idx[node]] : null);
  const branchI = new Map<EV, number>();
  for (const el of els) if (el.t === "V") branchI.set(el, x[n + el.k]);
  const elCurrent = (el: El): number => {
    // current from first node to second node through the element (transistors: into the first terminal)
    if (el.t === "R") return (V(el.a)! - V(el.b)!) / el.r;
    if (el.t === "V") return branchI.get(el)!;
    if (el.t === "I") return el.i; // from → to
    if (el.t === "Q" || el.t === "M") return devCurrents(el)[0];
    return diodeIG(el.m, V(el.a)! - V(el.k)!, opt.gmin)[0];
  };
  /** Currents INTO a transistor at its terminals (exact equations at the final node voltages), in nodesOf() order. */
  const devCurrents = (el: EQ | EM): number[] => {
    if (el.t === "Q") {
      const c = bjtCurrents(el.m, V(el.c)!, V(el.b)!, V(el.e)!, opt.gmin);
      return [c.ic, c.ib, c.ie];
    }
    const c = mosCurrents(el.m, V(el.d)!, V(el.g)!, V(el.s)!, opt.gmin);
    return [c.id, c.ig, c.is];
  };

  // Exact KCL check and power sum with the nonlinear equations.
  const kcl = new Float64Array(N);
  let pSum = 0;
  let pScale = 0;
  for (const el of els) {
    let p: number;
    if (el.t === "Q" || el.t === "M") {
      const ns = nodesOf(el);
      const is = devCurrents(el);
      p = 0;
      ns.forEach((node, k) => {
        kcl[node] -= is[k];
        p += V(node)! * is[k];
      });
    } else {
      const i = elCurrent(el);
      const [a, b] = nodesOf(el);
      kcl[a] -= i;
      kcl[b] += i;
      p = el.t === "I" ? (V(el.from)! - V(el.to)!) * el.i : (V(a)! - V(b)!) * i;
    }
    pSum += p;
    pScale += Math.abs(p);
  }
  let kclMax = 0;
  for (let i = 1; i < N; i++) if (idx[i] >= 0) kclMax = Math.max(kclMax, Math.abs(kcl[i]));

  const nodes: NodeResult[] = nl.nets.map((net) => ({ net: net.name, key: net.key, v: V(flat.netIndex.get(net.key)!) }));
  const byOwner = new Map<string, El[]>();
  for (const el of els) (byOwner.get(el.owner) ?? byOwner.set(el.owner, []).get(el.owner)!).push(el);

  const parts: PartResult[] = [];
  for (const p of doc.parts) {
    const spec = specOf(p.kind)!;
    if (spec.sim === "annotation" || p.kind === "ground") continue;
    const pins = spec.pins.map((pin) => pin.id);
    const pinV = (pin: string) => V(flat.pinNode(p.id, pin));
    const netName = (pin: string) => nl.ofPin.get(`p:${p.id}.${pin}`)?.name ?? "?";
    const own = byOwner.get(p.id) ?? [];
    const det = pins.every((pin) => pinV(pin) !== null);
    const v = det ? pinV(pins[0])! - pinV(pins[1])! : null;
    const termI = new Map<string, number | null>(pins.map((x) => [x, det ? 0 : null]));
    let i: number | null = det ? 0 : null;
    let pw: number | null = det ? 0 : null;
    let brightness: number | undefined;
    let state: string | undefined;
    let transistor: TransistorOp | undefined;
    if (det) {
      const addT = (pin: string, cur: number) => termI.set(pin, (termI.get(pin) ?? 0) + cur);
      switch (p.kind) {
        case "resistor":
        case "inductor":
        case "switch": {
          const el = own[0];
          const cur = el ? elCurrent(el) : 0;
          i = cur;
          addT(pins[0], cur);
          addT(pins[1], -cur);
          if (p.kind === "switch") state = paramOf(p, "closed") === true ? "closed" : "open";
          break;
        }
        case "pot": {
          const s1 = own.find((e) => (e.t === "R" && e.sec === "1w") || (e.t === "V" && e.a === flat.pinNode(p.id, "1")));
          const s2 = own.find((e) => e !== s1);
          const i1 = s1 ? elCurrent(s1) : 0;
          const i2 = s2 ? elCurrent(s2) : 0;
          addT("1", i1);
          addT("w", -i1 + i2);
          addT("3", -i2);
          i = i1;
          break;
        }
        case "capacitor":
          i = 0;
          state = "open (DC)";
          break;
        case "vsource": {
          const cur = elCurrent(own[0]);
          i = cur; // into + through the source to −
          addT("pos", cur);
          addT("neg", -cur);
          break;
        }
        case "isource": {
          // Current enters at "in" and leaves at "out": i (first→second = out→in) is −I.
          const I = numParam(p, "current");
          i = -I;
          addT("out", -I);
          addT("in", I);
          break;
        }
        case "led":
        case "diode": {
          const d = own.find((e): e is ED => e.t === "D")!;
          const cur = elCurrent(d);
          i = cur;
          addT("anode", cur);
          addT("cathode", -cur);
          const m = diodeModelOf(p)!;
          if (p.kind === "led") brightness = Math.max(0, Math.min(1.5, cur / m.iRated));
          state = cur > 1e-6 ? "conducting" : v! < 0 ? "reverse-biased" : "off";
          break;
        }
        case "npn":
        case "pnp": {
          const q = own.find((e): e is EQ => e.t === "Q")!;
          const [ic, ib, ie] = devCurrents(q);
          addT("collector", ic);
          addT("base", ib);
          addT("emitter", ie);
          i = termI.get(pins[0]) ?? 0;
          const vc = pinV("collector")!;
          const vb = pinV("base")!;
          const ve = pinV("emitter")!;
          const f = bjtFrame(q.m, vc, vb, ve);
          const region = bjtRegion(q.m, f.vbe, f.vbc);
          state = region;
          transistor = { type: "bjt", polarity: p.kind, region, vbe: vb - ve, vce: vc - ve, vbc: vb - vc, ic, ib, ie, beta: region !== "cutoff" && Math.abs(ib) > 1e-15 ? ic / ib : null };
          break;
        }
        case "nmos":
        case "pmos": {
          const mo = own.find((e): e is EM => e.t === "M")!;
          const [id, ig, is] = devCurrents(mo);
          addT("drain", id);
          addT("gate", ig);
          addT("source", is);
          i = termI.get(pins[0]) ?? 0;
          const vd = pinV("drain")!;
          const vg = pinV("gate")!;
          const vs = pinV("source")!;
          const f = mosFrame(mo.m, vd, vg, vs);
          const region = mosRegion(mo.m, f.vgs, f.vds);
          state = region;
          transistor = { type: "mosfet", polarity: p.kind, region, vgs: vg - vs, vds: vd - vs, id, vth: mo.m.vto };
          break;
        }
      }
      pw = 0;
      for (const pin of pins) pw += (pinV(pin) ?? 0) * (termI.get(pin) ?? 0);
    }
    parts.push({
      id: p.id,
      ref: p.ref,
      kind: p.kind,
      v,
      i,
      p: pw,
      terminals: pins.map((pin) => ({ pin, net: netName(pin), v: pinV(pin), i: termI.get(pin) ?? null })),
      ...(brightness !== undefined ? { brightness } : {}),
      ...(state ? { state } : {}),
      ...(transistor ? { transistor } : {}),
    });
  }

  // 6. Rating warnings (facts from the model, phrased as such).
  for (const r of parts) {
    const p = doc.parts.find((x) => x.id === r.id)!;
    if (r.kind === "resistor" && r.p !== null) {
      const rating = numParam(p, "power");
      if (r.p > rating) diags.push({ severity: "warning", code: "W-RPOWER", message: `${r.ref} dissipates ${fmtW(r.p)}, above its ${fmtW(rating)} rating: it would overheat.`, parts: [r.id] });
    }
    if ((r.kind === "led" || r.kind === "diode") && r.i !== null) {
      const m = diodeModelOf(p)!;
      if (r.i > m.iMax) diags.push({ severity: "warning", code: "W-DMAX", message: `${r.ref} carries ${fmtA(r.i)}, above the ${fmtA(m.iMax)} maximum used for this model. A real part would be damaged; add or increase a series resistor.`, parts: [r.id] });
      if (r.kind === "led" && r.v !== null && r.v < -5) diags.push({ severity: "warning", code: "W-LEDREV", message: `${r.ref} is reverse-biased by ${fmtV(-r.v)}. Typical LEDs are rated for only 5 V reverse; breakdown is not modelled.`, parts: [r.id] });
    }
    const t = r.transistor;
    if (t) {
      const model = t.type === "bjt" ? bjtModelOf(p) : mosModelOf(p);
      const rt = model?.ratings ?? {};
      const name = model?.label ?? r.kind;
      const warn = (code: string, message: string) => diags.push({ severity: "warning", code, message, parts: [r.id] });
      // Magnitudes in the device's own (N-frame) sense: for PNP/PMOS the voltages and currents are negative.
      const sgn = t.polarity === "npn" || t.polarity === "nmos" ? 1 : -1;
      const iMain = t.type === "bjt" ? t.ic : t.id;
      const vMain = sgn * (t.type === "bjt" ? t.vce : t.vds);
      const label = t.type === "bjt" ? ["I_C", "V_CE", "VCEO"] : ["I_D", "V_DS", "V_DS(max)"];
      if (rt.iMax !== undefined && Math.abs(iMain) > rt.iMax) warn("W-QIMAX", `${r.ref} carries |${label[0]}| = ${fmtA(Math.abs(iMain))}, above the ${fmtA(rt.iMax)} continuous rating of the ${name}. A real part would overheat or fail.`);
      if (rt.vMax !== undefined && Math.abs(vMain) > rt.vMax) warn("W-QVMAX", `${r.ref} has |${label[1]}| = ${fmtV(Math.abs(vMain))}, above the ${fmtV(rt.vMax)} ${label[2]} rating of the ${name}. Breakdown is not modelled, so the result is not physical.`);
      if (t.type === "bjt" && rt.vCtrlMax !== undefined && -sgn * t.vbe > rt.vCtrlMax) warn("W-QVEBO", `${r.ref}'s emitter-base junction is reverse-biased by ${fmtV(-sgn * t.vbe)}, above the ${fmtV(rt.vCtrlMax)} VEBO rating. Breakdown is not modelled.`);
      if (t.type === "mosfet" && rt.vCtrlMax !== undefined && Math.abs(t.vgs) > rt.vCtrlMax) warn("W-QVGS", `${r.ref} has |V_GS| = ${fmtV(Math.abs(t.vgs))}, above the ±${fmtV(rt.vCtrlMax)} gate rating: the gate oxide would be damaged.`);
      if (rt.pMax !== undefined && r.p !== null && r.p > rt.pMax) warn("W-QPOWER", `${r.ref} dissipates ${fmtW(r.p)}, above the ${fmtW(rt.pMax)} rating of the ${name} (25 °C ambient).`);
    }
  }

  return {
    ok: true,
    key,
    nodes,
    parts,
    diagnostics: diags,
    stats: { unknowns: size, iterations: totalIt, method, residual: run.res, kclMax, powerSum: pSum, powerScale: pScale },
  };
}

// ---------- Formatting for messages ----------

const fmt = (v: number, u: string) => {
  const a = Math.abs(v);
  const [s, f] = a >= 1 || a === 0 ? ["", 1] : a >= 1e-3 ? ["m", 1e3] : a >= 1e-6 ? ["µ", 1e6] : ["n", 1e9];
  return `${Number((v * f).toPrecision(4))} ${s}${u}`;
};
export const fmtV = (v: number) => fmt(v, "V");
export const fmtA = (v: number) => fmt(v, "A");
export const fmtW = (v: number) => fmt(v, "W");

/** Ideal probe: the voltage between two nets from a solved result (no loading). null if either is indeterminate. */
export function probeVoltage(r: DcResult, netA: string, netB: string): number | null {
  if (!r.ok) return null;
  const a = r.nodes.find((x) => x.net === netA)?.v;
  const b = r.nodes.find((x) => x.net === netB)?.v;
  return a === undefined || b === undefined || a === null || b === null ? null : a - b;
}

export const partResult = (r: DcResult, id: string): PartResult | undefined => (r.ok ? r.parts.find((p) => p.id === id) : undefined);
export type { Part };
