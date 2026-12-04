// NEXUS AC (sinusoidal steady-state, small-signal) analysis: complex Modified Nodal Analysis over a frequency sweep.
//
// Phasors. Every source and response is a complex amplitude X with x(t) = |X|·cos(ωt + arg X), ω = 2πf. Amplitudes are
// in whatever convention the stimulus uses (SPICE "AC mag phase": usually peak, 1 V), so a transfer function is
// independent of it.
//
// Stimulus. As in SPICE, the AC excitation is attached to an existing independent source by reference (its "AC mag
// phase" value); no new part kinds exist. Every independent source without a stimulus is AC-zero: a voltage source
// becomes a short (a 0 V branch), a current source an open circuit. The DC values only matter through the operating
// point of nonlinear parts (below).
//
// Unknowns: x = [V_1 … V_n, i_1 … i_m]: node voltages (node 0 = ground) and the currents of the branches that MNA
// keeps as unknowns (voltage sources, closed switches, sub-µΩ pot sections, inductors).
//   resistor (a,b,R)         Y = 1/R            stamped into [a,a] [b,b] += Y, [a,b] [b,a] −= Y
//   capacitor (a,b,C)        Y = jωC            same stamp
//   inductor k (a,b,L)       branch: A[a][k] += 1, A[b][k] −= 1, A[k][a] += 1, A[k][b] −= 1, A[k][k] −= jωL, b[k] = 0
//                            (V_a − V_b = jωL·i_k; finite at every f > 0, so no 0 V loop issue as at DC)
//   voltage branch k (p,q,E) as above without the jωL term, b[k] = E (the stimulus phasor, or 0)
//   current source (in→out)  b[out] += I, b[in] −= I (I = stimulus phasor, or 0)
//   switch                   closed: 0 V branch; open: nothing
//   potentiometer            two resistors (position·R and (1 − position)·R; a section below 1 µΩ is a 0 V branch)
//   diode / LED              linearised at the DC operating point (see below): Rs as a resistor to an internal node,
//                            then the junction's small-signal conductance g_d. Junction and diffusion capacitance are
//                            NOT modelled (the DC diode models have none), so the diode is purely resistive in AC.
//
// Operating point (only when the circuit contains diodes or LEDs). The DC solver (sim/dc.ts) finds the bias. For each
// junction V_j = V_D − I_D·R_s and
//   g_d = dI/dV_j = Is/(n·Vt)·exp(V_j/(n·Vt)) + gmin = (I_shockley + Is)/(n·Vt) + gmin
// using the same Is, n, Rs, Vt (27 °C) and gmin as the DC solver, so AC and DC agree on the device. A DC failure, or a
// diode whose DC bias is undefined (floating at DC), stops the analysis with a diagnostic: no bias is guessed.
//
// Transistors (NPN/PNP, N/P-MOSFET) are linearised at the same DC operating point: the 3×3 terminal Jacobian
// g[k][l] = ∂I_k/∂V_l of exactly the DC solver's large-signal equations (sim/devices.ts, with its gmin) is stamped as a
// real conductance block. For a BJT in forward-active operation that block is the low-frequency hybrid-π model
// (g_m = I_C/V_t, g_π = g_m/β, g_o = I_C/(V_AF + V_CB)); for a MOSFET in saturation g_m = β·V_ov(1 + λV_DS),
// g_ds = λ·I_D/(1 + λV_DS), no gate conductance. There is NO junction, diffusion or gate capacitance (the DC models
// have none), so a transistor stage has a flat response with frequency: roll-off comes only from the circuit's own C
// and L. Reported per device in `transistors` (g_m, input and output conductances).
//
// Unsupported. Any part kind without an AC model here (ICs, boards, unknown kinds) stops the analysis with
// E-UNSUPPORTED and no values: NEXUS does not substitute an approximate small-signal model.
//
// Diagnostics follow dc.ts (same Diagnostic type and the same codes for the same situations): E-EMPTY, E-UNSUPPORTED,
// E-PARAM, E-NOGND, E-VSHORT, E-VLOOP, E-VCONFLICT, E-ICUT, W-FLOAT, E-SINGULAR, plus AC-specific E-AC-SWEEP,
// E-AC-STIM, E-AC-NOSTIM, E-AC-PROBE, E-AC-OP and W-AC-ZERO. Topology is judged for f > 0, where R, C and L all
// conduct: a node is floating only if every path from it to ground passes through a current source or an open switch.
// On any error the result is { ok: false } with diagnostics and NO values.

import type { CircuitDoc } from "../circuit/model.ts";
import { buildNetlist, type NetInfo } from "../circuit/nets.ts";
import { bjtParamsOf, diodeModelOf, mosParamsOf, numParam, paramOf, partParamErrors, specOf, VT_27C, type DiodeModel } from "../circuit/parts.ts";
import { DEFAULTS, electricalKey, SHORT_OHMS, solveDc, type Diagnostic } from "./dc.ts";
import { bjtFrame, bjtLinearize, bjtRegion, mosFrame, mosLinearize, mosRegion } from "./devices.ts";
import {
  cabs,
  cadd,
  carg,
  cdiv,
  cmatrix,
  cmul,
  complexResidual,
  cscale,
  csub,
  cvector,
  cx,
  fromPolar,
  solveComplexDense,
  ZERO,
  type CMatrix,
  type Complex,
  type CVector,
} from "./complex.ts";

export type { Complex } from "./complex.ts";
export type { Diagnostic } from "./dc.ts";

// ---------- Public types ----------

export type AcSweep = {
  /** "lin": `points` frequencies, start…stop inclusive, equally spaced. "log": `points` per decade from start
   *  (SPICE DEC: f_i = start·10^(i/points) while f_i ≤ stop). "point": the single frequency `start` (stop and points
   *  are ignored). */
  readonly kind: "lin" | "log" | "point";
  /** Hz */
  readonly start: number;
  /** Hz */
  readonly stop: number;
  readonly points: number;
};

/** SPICE "AC mag phase" on an existing vsource/isource, found by reference designator (V1) or part id. */
export type AcStimulus = { readonly sourceRef: string; readonly magnitude: number; readonly phaseDeg?: number };

export type AcProbe =
  /** Voltage of `net` relative to `ref` (ground when omitted). Net names are as the netlist names them (labels, N1…, "0"). */
  | { readonly kind: "v"; readonly net: string; readonly ref?: string; readonly label?: string }
  /** Current through a part from its first to its second terminal (pin order of its spec), by reference designator. */
  | { readonly kind: "i"; readonly part: string; readonly label?: string };

export type AcConfig = {
  readonly sweep: AcSweep;
  readonly stimulus: ReadonlyArray<AcStimulus>;
  readonly outputs?: ReadonlyArray<AcProbe>;
};

export const AC_LIMITS = {
  /** Total frequency points in one analysis. */
  maxPoints: 2000,
  /** Points per decade for a log sweep. */
  maxPerDecade: 1000,
  /** Highest frequency accepted, Hz (lumped ideal models are meaningless far beyond this anyway). */
  maxFrequency: 1e12,
} as const;

export type AcPartValue = {
  readonly id: string;
  readonly ref: string;
  readonly kind: string;
  /** Phasor voltage from the first to the second terminal (pin order of the spec). null if indeterminate (floating). */
  readonly v: Complex | null;
  /** Phasor current through the part from the first to the second terminal (sources: into + / out, as in dc.ts). */
  readonly i: Complex | null;
};

export type AcPoint = {
  /** Hz */
  readonly f: number;
  /** rad/s */
  readonly omega: number;
  /** Node voltage phasors by net name ("0" is ground = 0). null for floating nets. */
  readonly nodes: Readonly<Record<string, Complex | null>>;
  readonly parts: ReadonlyArray<AcPartValue>;
  /** ‖A·x − b‖∞ of this frequency's system. */
  readonly residual: number;
};

export type AcSourceInfo = {
  readonly id: string;
  readonly ref: string;
  readonly kind: "vsource" | "isource";
  readonly magnitude: number;
  readonly phaseDeg: number;
  readonly phasor: Complex;
};

/** A diode or LED's small-signal model at the DC operating point. */
export type SmallSignalDiode = {
  readonly id: string;
  readonly ref: string;
  readonly kind: string;
  /** DC voltage across the part (anode − cathode), V. */
  readonly vd: number;
  /** DC current (anode → cathode), A, as the DC solver reports it (Shockley + gmin·V_j). */
  readonly idc: number;
  /** Junction voltage V_j = V_D − I_D·R_s, V. */
  readonly vj: number;
  /** Small-signal junction conductance dI/dV_j, S. */
  readonly gd: number;
  /** 1 / g_d, Ω. */
  readonly rd: number;
  /** Series resistance, Ω. */
  readonly rs: number;
};

/** A transistor's small-signal model at the DC operating point (conductances in S, terminal order of its pins). */
export type SmallSignalTransistor = {
  readonly id: string;
  readonly ref: string;
  readonly kind: "npn" | "pnp" | "nmos" | "pmos";
  readonly region: string;
  /** Terminal names in matrix order: collector, base, emitter or drain, gate, source. */
  readonly terminals: ReadonlyArray<string>;
  /** DC terminal voltages at the operating point, V. */
  readonly vdc: ReadonlyArray<number>;
  /** g[k][l] = ∂I_k/∂V_l, current INTO terminal k. */
  readonly g: ReadonlyArray<ReadonlyArray<number>>;
  /** Transconductance ∂I_out/∂V_in with the common terminal held: ∂I_C/∂V_BE or ∂I_D/∂V_GS, S (polarity-signed). */
  readonly gm: number;
  /** Input conductance ∂I_B/∂V_BE (g_π, BJT) or 0 (MOSFET gate), S. */
  readonly gin: number;
  /** Output conductance ∂I_C/∂V_CE or ∂I_D/∂V_DS (g_o, g_ds), S. */
  readonly gout: number;
};

export type AcProbeResult = { readonly label: string; readonly probe: AcProbe; readonly values: ReadonlyArray<Complex | null> };

export type AcStats = { readonly unknowns: number; readonly points: number; readonly maxResidual: number };

export type AcOk = {
  readonly ok: true;
  readonly key: string;
  readonly frequencies: ReadonlyArray<number>;
  /** Every net name, in netlist order. */
  readonly nets: ReadonlyArray<string>;
  readonly points: ReadonlyArray<AcPoint>;
  readonly sources: ReadonlyArray<AcSourceInfo>;
  readonly probes: ReadonlyArray<AcProbeResult>;
  readonly smallSignal: ReadonlyArray<SmallSignalDiode>;
  readonly transistors: ReadonlyArray<SmallSignalTransistor>;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
  readonly stats: AcStats;
};
export type AcResult = AcOk | { readonly ok: false; readonly key: string; readonly diagnostics: ReadonlyArray<Diagnostic> };

/** Part kinds with an AC model. Everything else is rejected with E-UNSUPPORTED. */
export const AC_SUPPORTED_KINDS: ReadonlySet<string> = new Set(["resistor", "pot", "capacitor", "inductor", "vsource", "isource", "switch", "diode", "led", "npn", "pnp", "nmos", "pmos", "ground", "label"]);
const TRANSISTOR_PINS: Readonly<Record<string, readonly [string, string, string]>> = {
  npn: ["collector", "base", "emitter"],
  pnp: ["collector", "base", "emitter"],
  nmos: ["drain", "gate", "source"],
  pmos: ["drain", "gate", "source"],
};

// ---------- Sweep ----------

export type SweepResult = { readonly ok: true; readonly f: ReadonlyArray<number> } | { readonly ok: false; readonly errors: ReadonlyArray<string> };

const validF = (f: unknown): f is number => typeof f === "number" && Number.isFinite(f) && f > 0 && f <= AC_LIMITS.maxFrequency;

/** The analysis frequencies of a sweep, or why it is invalid. */
export function sweepFrequencies(s: AcSweep | undefined): SweepResult {
  const errors: string[] = [];
  if (!s || typeof s !== "object") return { ok: false, errors: ["The AC analysis needs a sweep (lin, log or point)."] };
  const fq = (name: string, v: unknown) => {
    if (!validF(v)) errors.push(`Sweep ${name} frequency must be a finite number above 0 Hz and at most ${AC_LIMITS.maxFrequency.toExponential(0)} Hz (got ${String(v)}).`);
  };
  if (s.kind === "point") {
    fq("start", s.start);
    return errors.length ? { ok: false, errors } : { ok: true, f: [s.start] };
  }
  if (s.kind !== "lin" && s.kind !== "log") return { ok: false, errors: [`Unknown sweep kind "${String(s.kind)}": use lin, log or point.`] };
  fq("start", s.start);
  fq("stop", s.stop);
  if (!errors.length && !(s.start < s.stop)) errors.push(`Sweep start (${s.start} Hz) must be below stop (${s.stop} Hz).`);
  const pts = s.points;
  if (!Number.isInteger(pts)) errors.push(`Sweep points must be a whole number (got ${String(pts)}).`);
  if (errors.length) return { ok: false, errors };
  if (s.kind === "lin") {
    if (pts < 2 || pts > AC_LIMITS.maxPoints) return { ok: false, errors: [`A linear sweep needs 2 to ${AC_LIMITS.maxPoints} points (got ${pts}).`] };
    const f = Array.from({ length: pts }, (_, i) => (i === pts - 1 ? s.stop : s.start + ((s.stop - s.start) * i) / (pts - 1)));
    return { ok: true, f };
  }
  if (pts < 1 || pts > AC_LIMITS.maxPerDecade) return { ok: false, errors: [`A log sweep needs 1 to ${AC_LIMITS.maxPerDecade} points per decade (got ${pts}).`] };
  const total = Math.floor(Math.log10(s.stop / s.start) * pts + 1e-9) + 1;
  if (total > AC_LIMITS.maxPoints)
    return { ok: false, errors: [`That log sweep has ${total} points; the limit is ${AC_LIMITS.maxPoints}. Use fewer points per decade or a narrower range.`] };
  const f = Array.from({ length: total }, (_, i) => {
    const v = s.start * Math.pow(10, i / pts);
    return Math.abs(v - s.stop) <= 1e-9 * s.stop ? s.stop : v;
  });
  return { ok: true, f };
}

// ---------- Internal element list ----------

type ER = { t: "R"; a: number; b: number; g: number; owner: string; sec: string };
type EC = { t: "C"; a: number; b: number; c: number; owner: string };
type EL = { t: "L"; a: number; b: number; l: number; owner: string; k: number };
type EV = { t: "V"; a: number; b: number; e: Complex; dc: number; owner: string; role: "source" | "switch" | "short"; sec: string; k: number };
type EI = { t: "I"; from: number; to: number; i: Complex; owner: string };
type El = ER | EC | EL | EV | EI;

const ends = (el: El): [number, number] => (el.t === "I" ? [el.from, el.to] : [el.a, el.b]);

class PhasorUF {
  parent: number[];
  or: Float64Array; // V(x) − V(parent), real part
  oi: Float64Array;
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
    this.or = new Float64Array(n);
    this.oi = new Float64Array(n);
  }
  find(x: number): [number, number, number] {
    let r = x;
    let re = 0;
    let im = 0;
    while (this.parent[r] !== r) {
      re += this.or[r];
      im += this.oi[r];
      r = this.parent[r];
    }
    return [r, re, im];
  }
  /** Asserts V(a) − V(b) = e. Returns the implied difference if a and b were already joined, else null. */
  union(a: number, b: number, e: Complex): Complex | null {
    const [ra, ar, ai] = this.find(a);
    const [rb, br, bi] = this.find(b);
    if (ra === rb) return cx(ar - br, ai - bi);
    this.parent[ra] = rb;
    this.or[ra] = e.re - ar + br;
    this.oi[ra] = e.im - ai + bi;
    return null;
  }
}

function simpleUF(n: number) {
  const p = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (p[x] === x ? x : (p[x] = find(p[x])));
  return { find, union: (a: number, b: number) => (p[find(a)] = find(b)) };
}

const nvt = (m: DiodeModel) => m.n * VT_27C;
const EXP_LIM = 80; // as dc.ts: linear continuation of the exponential beyond exp(80)

/** Small-signal junction conductance dI/dV at V_j, the derivative of exactly the DC solver's diode equation. */
export function diodeConductance(m: DiodeModel, vj: number, gmin: number = DEFAULTS.gmin): number {
  const vt = nvt(m);
  return (m.is * Math.exp(Math.min(vj / vt, EXP_LIM))) / vt + gmin;
}

const fmtHz = (f: number) => `${Number(f.toPrecision(6))} Hz`;
const fmtPh = (z: Complex) => `${Number(cabs(z).toPrecision(4))}∠${Number(((carg(z) * 180) / Math.PI).toPrecision(4))}°`;

// ---------- Solver ----------

export function solveAc(doc: CircuitDoc, config: AcConfig): AcResult {
  const nl = buildNetlist(doc);
  let cfgKey: string;
  try {
    cfgKey = JSON.stringify(config);
  } catch {
    cfgKey = "?";
  }
  const key = `${electricalKey(doc, nl)}|ac:${cfgKey}`;
  const diags: Diagnostic[] = [];
  const fail = (): AcResult => ({ ok: false, key, diagnostics: diags });
  const refOf = new Map(doc.parts.map((p) => [p.id, p.ref]));
  const ref = (id: string) => refOf.get(id) ?? id;

  // 1. The circuit: something to solve, every part supported, every parameter valid, a ground reference.
  const electrical = doc.parts.filter((p) => specOf(p.kind)?.sim !== "annotation" && p.kind !== "ground");
  if (electrical.length === 0) {
    diags.push({ severity: "error", code: "E-EMPTY", message: "Nothing to simulate: place a source and some parts first.", parts: [] });
    return fail();
  }
  const unsupported = doc.parts.filter((p) => !AC_SUPPORTED_KINDS.has(p.kind));
  if (unsupported.length) {
    diags.push({
      severity: "error",
      code: "E-UNSUPPORTED",
      message: `${unsupported.map((p) => `${p.ref} (${specOf(p.kind)?.name ?? p.kind})`).join(", ")} ${unsupported.length === 1 ? "has" : "have"} no AC (small-signal) model in NEXUS yet. NEXUS does not substitute an approximate model: remove ${unsupported.length === 1 ? "it" : "them"} to run AC analysis.`,
      parts: unsupported.map((p) => p.id),
    });
  }
  for (const p of doc.parts) for (const m of partParamErrors(p)) diags.push({ severity: "error", code: "E-PARAM", message: m, parts: [p.id] });
  if (!doc.parts.some((p) => p.kind === "ground")) {
    diags.push({ severity: "error", code: "E-NOGND", message: "No ground reference. Place a ground symbol (it defines 0 V) on the negative side of your supply.", parts: [] });
  }

  // 2. The analysis: sweep, stimulus, probes.
  const sweep = sweepFrequencies(config?.sweep);
  if (!sweep.ok) for (const m of sweep.errors) diags.push({ severity: "error", code: "E-AC-SWEEP", message: m, parts: [] });
  const stim = new Map<string, AcSourceInfo>();
  const stimList = Array.isArray(config?.stimulus) ? config.stimulus : [];
  if (stimList.length === 0)
    diags.push({ severity: "error", code: "E-AC-NOSTIM", message: "No AC stimulus: attach an AC magnitude (and phase) to a voltage or current source to drive the circuit.", parts: [] });
  for (const s of stimList) {
    const p = doc.parts.find((x) => x.ref === s?.sourceRef) ?? doc.parts.find((x) => x.id === s?.sourceRef);
    if (!p) {
      diags.push({ severity: "error", code: "E-AC-STIM", message: `AC stimulus: there is no part "${String(s?.sourceRef)}".`, parts: [] });
      continue;
    }
    if (p.kind !== "vsource" && p.kind !== "isource") {
      diags.push({ severity: "error", code: "E-AC-STIM", message: `AC stimulus: ${p.ref} is a ${specOf(p.kind)?.name ?? p.kind}, not a voltage or current source.`, parts: [p.id] });
      continue;
    }
    const ph = s.phaseDeg ?? 0;
    if (typeof s.magnitude !== "number" || !Number.isFinite(s.magnitude) || typeof ph !== "number" || !Number.isFinite(ph)) {
      diags.push({ severity: "error", code: "E-AC-STIM", message: `AC stimulus on ${p.ref}: magnitude and phase must be finite numbers.`, parts: [p.id] });
      continue;
    }
    if (stim.has(p.id)) {
      diags.push({ severity: "error", code: "E-AC-STIM", message: `AC stimulus: ${p.ref} is given more than once.`, parts: [p.id] });
      continue;
    }
    stim.set(p.id, { id: p.id, ref: p.ref, kind: p.kind, magnitude: s.magnitude, phaseDeg: ph, phasor: fromPolar(s.magnitude, (ph * Math.PI) / 180) });
  }
  const netByName = new Map<string, NetInfo>();
  for (const n of nl.nets) {
    netByName.set(n.name, n);
    for (const l of n.labels) if (!netByName.has(l)) netByName.set(l, n);
  }
  const probes = config?.outputs ?? [];
  for (const pr of probes) {
    if (pr.kind === "v") {
      for (const name of [pr.net, pr.ref ?? "0"])
        if (!netByName.has(name) && name !== "0")
          diags.push({ severity: "error", code: "E-AC-PROBE", message: `AC output: there is no net called "${name}".`, parts: [], nets: [name] });
    } else if (pr.kind === "i") {
      const p = doc.parts.find((x) => x.ref === pr.part) ?? doc.parts.find((x) => x.id === pr.part);
      if (!p || specOf(p.kind)?.sim === "annotation" || p.kind === "ground")
        diags.push({ severity: "error", code: "E-AC-PROBE", message: `AC output: "${pr.part}" is not a part that carries current.`, parts: p ? [p.id] : [] });
    } else diags.push({ severity: "error", code: "E-AC-PROBE", message: `AC output: unknown probe kind "${String((pr as { kind?: unknown }).kind)}".`, parts: [] });
  }
  if (diags.some((d) => d.severity === "error") || !sweep.ok) return fail();
  if ([...stim.values()].every((s) => s.magnitude === 0))
    diags.push({ severity: "warning", code: "W-AC-ZERO", message: "Every AC stimulus has magnitude 0, so every AC voltage and current is 0.", parts: [...stim.keys()] });

  // 3. Operating point of the nonlinear parts (diodes and LEDs) from the DC solver.
  const smallSignal = new Map<string, SmallSignalDiode>();
  const smallQ = new Map<string, SmallSignalTransistor>();
  const nonlinear = doc.parts.filter((p) => p.kind === "diode" || p.kind === "led" || p.kind in TRANSISTOR_PINS);
  if (nonlinear.length) {
    const op = solveDc(doc);
    if (!op.ok) {
      const why = op.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
      diags.push({
        severity: "error",
        code: "E-AC-OP",
        message: `AC analysis linearises diodes, LEDs and transistors at the DC operating point, and that could not be found: ${why.join(" ")}`,
        parts: nonlinear.map((p) => p.id),
      });
      return fail();
    }
    for (const p of nonlinear) {
      const r = op.parts.find((x) => x.id === p.id);
      const pins = TRANSISTOR_PINS[p.kind];
      if (pins) {
        const vdc = pins.map((pin) => r?.terminals.find((t) => t.pin === pin)?.v ?? null);
        if (!r || vdc.some((v) => v === null)) {
          diags.push({ severity: "error", code: "E-AC-OP", message: `${p.ref} has no defined DC operating point (a terminal has no DC path), so its small-signal model is unknown. Give it a DC bias path.`, parts: [p.id] });
          continue;
        }
        const [v0, v1, v2] = vdc as number[];
        let g: number[][];
        let region: string;
        if (p.kind === "npn" || p.kind === "pnp") {
          const m = bjtParamsOf(p)!;
          const f = bjtFrame(m, v0, v1, v2);
          g = bjtLinearize(m, f.vbe, f.vbc, DEFAULTS.gmin).g.map((row) => [...row]);
          region = bjtRegion(m, f.vbe, f.vbc);
        } else {
          const m = mosParamsOf(p)!;
          const f = mosFrame(m, v0, v1, v2);
          g = mosLinearize(m, f.vgs, f.vds, DEFAULTS.gmin).g.map((row) => [...row]);
          region = mosRegion(m, f.vgs, f.vds);
        }
        // Common-terminal (emitter/source) parameters: drive terminal 1 with terminal 2 held.
        smallQ.set(p.id, { id: p.id, ref: p.ref, kind: p.kind as SmallSignalTransistor["kind"], region, terminals: pins, vdc: vdc as number[], g, gm: g[0][1], gin: g[1][1], gout: g[0][0] });
        continue;
      }
      const m = diodeModelOf(p)!;
      if (!r || r.v === null || r.i === null) {
        diags.push({
          severity: "error",
          code: "E-AC-OP",
          message: `${p.ref} has no defined DC operating point (it has no DC path to ground), so its small-signal resistance is unknown. Give it a DC bias path.`,
          parts: [p.id],
        });
        continue;
      }
      const vj = r.v - r.i * m.rs;
      const gd = diodeConductance(m, vj);
      smallSignal.set(p.id, { id: p.id, ref: p.ref, kind: p.kind, vd: r.v, idc: r.i, vj, gd, rd: 1 / gd, rs: m.rs });
    }
    if (diags.some((d) => d.severity === "error")) return fail();
  }

  // 4. Flatten to elements.
  const netIndex = new Map<string, number>();
  const names: string[] = ["0"];
  for (const n of nl.nets) {
    if (n.ground) netIndex.set(n.key, 0);
    else {
      netIndex.set(n.key, names.length);
      names.push(n.name);
    }
  }
  const pinNode = (part: string, pin: string) => netIndex.get(nl.ofPin.get(`p:${part}.${pin}`)!.key)!;
  const els: El[] = [];
  const addR = (a: number, b: number, r: number, owner: string, sec: string) => {
    if (r < SHORT_OHMS) els.push({ t: "V", a, b, e: ZERO, dc: 0, owner, role: "short", sec, k: -1 });
    else els.push({ t: "R", a, b, g: 1 / r, owner, sec });
  };
  const internal = new Map<string, number>();
  const blocks: Array<{ nodes: number[]; g: number[][]; owner: string }> = [];
  for (const q of smallQ.values()) blocks.push({ nodes: q.terminals.map((pin) => pinNode(q.id, pin)), g: q.g.map((r) => [...r]), owner: q.id });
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
        els.push({ t: "C", a: n("1"), b: n("2"), c: numParam(p, "capacitance"), owner: p.id });
        break;
      case "inductor":
        els.push({ t: "L", a: n("1"), b: n("2"), l: numParam(p, "inductance"), owner: p.id, k: -1 });
        break;
      case "switch":
        if (paramOf(p, "closed") === true) els.push({ t: "V", a: n("1"), b: n("2"), e: ZERO, dc: 0, owner: p.id, role: "switch", sec: "", k: -1 });
        break;
      case "vsource":
        els.push({ t: "V", a: n("pos"), b: n("neg"), e: stim.get(p.id)?.phasor ?? ZERO, dc: numParam(p, "voltage"), owner: p.id, role: "source", sec: "", k: -1 });
        break;
      case "isource":
        els.push({ t: "I", from: n("in"), to: n("out"), i: stim.get(p.id)?.phasor ?? ZERO, owner: p.id });
        break;
      case "led":
      case "diode": {
        const ss = smallSignal.get(p.id)!;
        const a = n("anode");
        const k = n("cathode");
        if (ss.rs > 0) {
          names.push(`${p.ref}#j`);
          const x = names.length - 1;
          internal.set(p.id, x);
          els.push({ t: "R", a, b: x, g: 1 / ss.rs, owner: p.id, sec: "rs" });
          els.push({ t: "R", a: x, b: k, g: ss.gd, owner: p.id, sec: "gd" });
        } else els.push({ t: "R", a, b: k, g: ss.gd, owner: p.id, sec: "gd" });
        break;
      }
      default:
        break; // ground, label: connectivity only
    }
  }
  const N = names.length;

  // 5. Ideal voltage branches (sources, closed switches, sub-µΩ pot sections): shorts, loops and contradictions.
  const wuf = new PhasorUF(N);
  const forest: Array<Array<{ to: number; el: EV }>> = Array.from({ length: N }, () => []);
  const skipped = new Set<EV>();
  for (const el of els) {
    if (el.t !== "V") continue;
    if (el.a === el.b) {
      if (el.role === "source" && (cabs(el.e) > 0 || el.dc !== 0)) {
        diags.push({
          severity: "error",
          code: "E-VSHORT",
          message: `${ref(el.owner)} is short-circuited: both of its terminals are on net ${names[el.a]}. An ideal source cannot have a non-zero voltage (DC ${el.dc} V, AC ${fmtPh(el.e)} V) across a wire.`,
          parts: [el.owner],
          nets: [names[el.a]],
        });
      } else skipped.add(el);
      continue;
    }
    const implied = wuf.union(el.a, el.b, el.e);
    if (implied !== null) {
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
      const loopParts = [...new Set(loop)];
      const list = loopParts.map(ref).join(", ");
      const contradictory = cabs(csub(implied, el.e)) > 1e-9 * Math.max(1, cabs(el.e), cabs(implied));
      diags.push(
        contradictory
          ? {
              severity: "error",
              code: "E-VCONFLICT",
              message: `Contradictory ideal voltages: ${list} form a loop that forces the AC voltage ${names[el.a]}−${names[el.b]} to be both ${fmtPh(implied)} and ${fmtPh(el.e)} V. No current could satisfy both.`,
              parts: loopParts,
            }
          : {
              severity: "error",
              code: "E-VLOOP",
              message: `${list} form a loop of ideal zero-impedance branches (sources, which are shorts in AC unless stimulated, and closed switches). The current around the loop is undetermined. Add a resistance in the loop.`,
              parts: loopParts,
            },
      );
      continue;
    }
    forest[el.a].push({ to: el.b, el });
    forest[el.b].push({ to: el.a, el });
  }
  if (diags.some((d) => d.severity === "error")) return fail();

  // 6. AC paths to ground. At f > 0 resistors, capacitors, inductors, voltage branches and linearised diodes all
  //    conduct; current sources and open switches do not.
  const cuf = simpleUF(N);
  for (const el of els) if (el.t !== "I" && !(el.t === "V" && skipped.has(el))) cuf.union(el.a, el.b);
  // A transistor conducts between two terminals when each one's current depends on the other's voltage (a MOSFET's
  // gate draws nothing, so it connects to nothing through the device).
  for (const b of blocks)
    for (let k = 0; k < 3; k++) for (let l = k + 1; l < 3; l++) if (b.g[k][l] !== 0 && b.g[l][k] !== 0) cuf.union(b.nodes[k], b.nodes[l]);
  const groundRoot = cuf.find(0);
  const injection = new Map<number, { re: number; im: number; parts: Set<string> }>();
  for (const el of els) {
    if (el.t !== "I") continue;
    for (const [node, sign] of [
      [el.to, 1],
      [el.from, -1],
    ] as const) {
      const r = cuf.find(node);
      if (r === groundRoot) continue;
      const g = injection.get(r) ?? { re: 0, im: 0, parts: new Set<string>() };
      g.re += sign * el.i.re;
      g.im += sign * el.i.im;
      g.parts.add(el.owner);
      injection.set(r, g);
    }
  }
  for (const [root, g] of injection) {
    if (Math.hypot(g.re, g.im) > 0) {
      const nets = names.filter((_, i) => cuf.find(i) === root && !names[i].includes("#"));
      diags.push({
        severity: "error",
        code: "E-ICUT",
        message: `${[...g.parts].map(ref).join(", ")} drives AC current into ${nets.join(", ")}, which has no path back (only current sources or open switches). KCL cannot be satisfied: there is no AC solution.`,
        parts: [...g.parts],
        nets,
      });
    }
  }
  if (diags.some((d) => d.severity === "error")) return fail();
  const floating = new Set<number>();
  for (let i = 1; i < N; i++) if (cuf.find(i) !== groundRoot) floating.add(i);
  if (floating.size) {
    const nets = [...floating].map((i) => names[i]).filter((s) => !s.includes("#"));
    const parts = new Set<string>();
    for (const el of els) if (ends(el).some((x) => floating.has(x))) parts.add(el.owner);
    for (const b of blocks) if (b.nodes.some((x) => floating.has(x))) parts.add(b.owner);
    diags.push({
      severity: "warning",
      code: "W-FLOAT",
      message: `Floating: ${nets.join(", ")} ${nets.length === 1 ? "has" : "have"} no path to ground at all (only through current sources, open switches or nothing), so the AC voltage there is undefined and shown as “—”.`,
      parts: [...parts],
      nets,
    });
  }

  // 7. Unknowns: determinate nodes, then one current per voltage branch and inductor.
  const idx = new Int32Array(N).fill(-1);
  let n = 0;
  for (let i = 1; i < N; i++) if (!floating.has(i)) idx[i] = n++;
  const live = (a: number) => a === 0 || idx[a] >= 0;
  const act = els.filter((el) => !(el.t === "V" && skipped.has(el)) && ends(el).every(live));
  for (const b of blocks)
    if (!b.nodes.every(live)) {
      diags.push({ severity: "error", code: "E-AC-OP", message: `${ref(b.owner)} has a terminal with no AC path to ground, so its small-signal currents are undefined.`, parts: [b.owner] });
      return fail();
    }
  let m = 0;
  for (const el of act) if (el.t === "V" || el.t === "L") el.k = m++;
  const size = n + m;
  const row = (node: number) => (node === 0 ? -1 : idx[node]);

  // Frequency-independent part of the system, then the jω terms per frequency.
  const base = cmatrix(size);
  const rhs: CVector = cvector(size);
  const admit = (A: CMatrix, a: number, c: number, gr: number, gi: number) => {
    const i = row(a);
    const j = row(c);
    if (i >= 0) (A.re[i][i] += gr, (A.im[i][i] += gi));
    if (j >= 0) (A.re[j][j] += gr, (A.im[j][j] += gi));
    if (i >= 0 && j >= 0) {
      A.re[i][j] -= gr;
      A.im[i][j] -= gi;
      A.re[j][i] -= gr;
      A.im[j][i] -= gi;
    }
  };
  for (const el of act) {
    if (el.t === "R") admit(base, el.a, el.b, el.g, 0);
    else if (el.t === "V" || el.t === "L") {
      const i = row(el.a);
      const j = row(el.b);
      const k = n + el.k;
      if (i >= 0) (base.re[i][k] += 1, (base.re[k][i] += 1));
      if (j >= 0) (base.re[j][k] -= 1, (base.re[k][j] -= 1));
      if (el.t === "V") (rhs.re[k] = el.e.re, (rhs.im[k] = el.e.im));
    } else if (el.t === "I") {
      const i = row(el.from);
      const j = row(el.to);
      if (i >= 0) (rhs.re[i] -= el.i.re, (rhs.im[i] -= el.i.im));
      if (j >= 0) (rhs.re[j] += el.i.re, (rhs.im[j] += el.i.im));
    }
  }

  for (const b of blocks)
    for (let k = 0; k < 3; k++) {
      const i = row(b.nodes[k]);
      if (i < 0) continue;
      for (let l = 0; l < 3; l++) {
        const j = row(b.nodes[l]);
        if (j >= 0) base.re[i][j] += b.g[k][l];
      }
    }
  const blockOf = new Map(blocks.map((b) => [b.owner, b]));

  const byOwner = new Map<string, El[]>();
  for (const el of act) (byOwner.get(el.owner) ?? byOwner.set(el.owner, []).get(el.owner)!).push(el);
  const resultParts = doc.parts.filter((p) => specOf(p.kind)?.sim !== "annotation" && p.kind !== "ground");

  const points: AcPoint[] = [];
  let maxResidual = 0;
  for (const f of sweep.f) {
    const w = 2 * Math.PI * f;
    const A: CMatrix = { re: base.re.map((r) => Float64Array.from(r)), im: base.im.map((r) => Float64Array.from(r)) };
    for (const el of act) {
      if (el.t === "C") admit(A, el.a, el.b, 0, w * el.c);
      else if (el.t === "L") A.im[n + el.k][n + el.k] -= w * el.l;
    }
    const s = solveComplexDense(A, rhs);
    if (!s.ok) {
      const r = s.row;
      const what = r < n ? `node ${names[[...idx].indexOf(r)] ?? "?"}` : "the current of a branch";
      diags.push({
        severity: "error",
        code: "E-SINGULAR",
        message: `The AC circuit matrix is singular at ${fmtHz(f)} (pivot for ${what} vanished): there is no unique AC solution there. An ideal LC tank driven only by a current source at its exact resonance does this; add a resistance or move the frequency.`,
        parts: [],
      });
      return fail();
    }
    const x = s.x;
    const res = complexResidual(A, x, rhs);
    maxResidual = Math.max(maxResidual, res);
    const V = (node: number): Complex | null => (node === 0 ? ZERO : idx[node] >= 0 ? cx(x.re[idx[node]], x.im[idx[node]]) : null);
    const cur = (el: El): Complex => {
      if (el.t === "R") return cscale(csub(V(el.a)!, V(el.b)!), el.g);
      if (el.t === "C") return cmul(cx(0, w * el.c), csub(V(el.a)!, V(el.b)!));
      if (el.t === "V" || el.t === "L") return cx(x.re[n + el.k], x.im[n + el.k]);
      return el.i;
    };
    const nodes: Record<string, Complex | null> = {};
    for (const net of nl.nets) nodes[net.name] = V(netIndex.get(net.key)!);
    const parts: AcPartValue[] = resultParts.map((p) => {
      const pins = specOf(p.kind)!.pins.map((q) => q.id);
      const pv = pins.map((pin) => V(pinNode(p.id, pin)));
      if (pv.some((z) => z === null)) return { id: p.id, ref: p.ref, kind: p.kind, v: null, i: null };
      const v = csub(pv[0]!, pv[1]!);
      const own = byOwner.get(p.id) ?? [];
      let i: Complex = ZERO;
      switch (p.kind) {
        case "resistor":
        case "capacitor":
        case "inductor":
        case "switch":
        case "vsource":
          i = own[0] ? cur(own[0]) : ZERO;
          break;
        case "isource":
          i = cscale(stim.get(p.id)?.phasor ?? ZERO, -1); // current leaves "out": first→second (out→in) is −I
          break;
        case "pot": {
          const s1 = own.find((e) => (e.t === "R" || e.t === "V") && e.sec === "1w");
          i = s1 ? cur(s1) : ZERO;
          break;
        }
        case "diode":
        case "led": {
          const first = own.find((e) => e.t === "R" && (e.sec === "rs" || internal.get(p.id) === undefined));
          i = first ? cur(first) : ZERO;
          break;
        }
        case "npn":
        case "pnp":
        case "nmos":
        case "pmos": {
          // Small-signal current INTO the first terminal (collector / drain), as the DC solver reports it.
          const b = blockOf.get(p.id)!;
          let re = 0;
          let im = 0;
          for (let l = 0; l < 3; l++) {
            const vl = V(b.nodes[l])!;
            re += b.g[0][l] * vl.re;
            im += b.g[0][l] * vl.im;
          }
          i = cx(re, im);
          break;
        }
      }
      return { id: p.id, ref: p.ref, kind: p.kind, v, i };
    });
    points.push({ f, omega: w, nodes, parts, residual: res });
  }

  const frequencies = sweep.f;
  const probeResults: AcProbeResult[] = probes.map((pr) => {
    if (pr.kind === "v") {
      const a = pr.net === "0" ? "0" : netByName.get(pr.net)!.name;
      const b = (pr.ref ?? "0") === "0" ? "0" : netByName.get(pr.ref!)!.name;
      const label = pr.label ?? `V(${pr.net}${pr.ref ? `,${pr.ref}` : ""})`;
      return { label, probe: pr, values: points.map((pt) => diffOf(pt.nodes[a] ?? (a === "0" ? ZERO : null), pt.nodes[b] ?? (b === "0" ? ZERO : null))) };
    }
    const part = doc.parts.find((x) => x.ref === pr.part) ?? doc.parts.find((x) => x.id === pr.part)!;
    return { label: pr.label ?? `I(${part.ref})`, probe: pr, values: points.map((pt) => pt.parts.find((q) => q.id === part.id)?.i ?? null) };
  });

  return {
    ok: true,
    key,
    frequencies,
    nets: nl.nets.map((x) => x.name),
    points,
    sources: [...stim.values()],
    probes: probeResults,
    smallSignal: [...smallSignal.values()],
    transistors: [...smallQ.values()],
    diagnostics: diags,
    stats: { unknowns: size, points: points.length, maxResidual },
  };
}

const diffOf = (a: Complex | null, b: Complex | null): Complex | null => (a === null || b === null ? null : csub(a, b));

// ---------- Result helpers ----------

export const magnitude = (z: Complex): number => cabs(z);
/** 20·log10|z| (−Infinity for 0). */
export const magnitudeDb = (z: Complex): number => 20 * Math.log10(cabs(z));
/** arg z in degrees, (−180, 180]. */
export const phaseDeg = (z: Complex): number => (carg(z) * 180) / Math.PI;

/** Removes 360° jumps between consecutive phases (each step is taken as the one within ±180°). */
export function unwrapPhaseDeg(p: ReadonlyArray<number>): number[] {
  const out: number[] = [];
  let off = 0;
  for (let i = 0; i < p.length; i++) {
    if (i > 0 && Number.isFinite(p[i]) && Number.isFinite(p[i - 1])) {
      const d = p[i] - p[i - 1];
      if (d > 180) off -= 360 * Math.round(d / 360);
      else if (d < -180) off += 360 * Math.round(-d / 360);
    }
    out.push(p[i] + off);
  }
  return out;
}

/** Phases of a series in degrees; unwrapped by default. */
export function phaseSeriesDeg(zs: ReadonlyArray<Complex>, unwrap = true): number[] {
  const p = zs.map(phaseDeg);
  return unwrap ? unwrapPhaseDeg(p) : p;
}

const netName = (r: AcOk, name: string): string | null => {
  if (name === "0") return "0";
  return r.nets.includes(name) ? name : null;
};

/** V(net) − V(ref) at every frequency; null if a net is unknown, or an entry is null where indeterminate. */
export function voltageSeries(r: AcResult, net: string, refNet = "0"): ReadonlyArray<Complex | null> | null {
  if (!r.ok) return null;
  const a = netName(r, net);
  const b = netName(r, refNet);
  if (a === null || b === null) return null;
  return r.points.map((pt) => diffOf(a === "0" ? ZERO : pt.nodes[a], b === "0" ? ZERO : pt.nodes[b]));
}

/** The phasor current through a part (by ref or id) at every frequency. */
export function currentSeries(r: AcResult, part: string): ReadonlyArray<Complex | null> | null {
  if (!r.ok) return null;
  const first = r.points[0]?.parts.find((p) => p.ref === part) ?? r.points[0]?.parts.find((p) => p.id === part);
  if (!first) return null;
  return r.points.map((pt) => pt.parts.find((p) => p.id === first.id)!.i);
}

/** The single source driving the result: `source` if it is the only stimulus with non-zero magnitude, else null. */
function drivingSource(r: AcOk, source?: string): AcSourceInfo | null {
  const live = r.sources.filter((s) => s.magnitude !== 0);
  if (live.length !== 1) return null;
  if (source !== undefined && live[0].ref !== source && live[0].id !== source) return null;
  return live[0];
}

/**
 * Transfer function H(f) = (V(out) − V(ref)) / X_in, where X_in is the stimulus phasor of the input source (V for a
 * voltage source: H is a voltage gain; A for a current source: H is a transimpedance in Ω). Defined only when that
 * source is the ONLY non-zero stimulus (otherwise the output mixes several inputs); null otherwise, or if any value is
 * indeterminate.
 */
export function transfer(r: AcResult, out: string, refNet = "0", source?: string): Complex[] | null {
  if (!r.ok) return null;
  const src = drivingSource(r, source);
  const v = voltageSeries(r, out, refNet);
  if (!src || !v || v.some((z) => z === null)) return null;
  return v.map((z) => cdiv(z!, src.phasor));
}

/**
 * The impedance the source sees looking into the circuit, Z = V / I with V across the source and I the current it
 * delivers out of its + (vsource) or out (isource) terminal: Z = −v/i in the part's own pin convention. Defined only
 * when this source is the only non-zero stimulus (then Z is the driving-point impedance); null otherwise.
 */
export function impedance(r: AcResult, source: string): Complex[] | null {
  if (!r.ok) return null;
  const src = drivingSource(r, source);
  if (!src) return null;
  const out: Complex[] = [];
  for (const pt of r.points) {
    const p = pt.parts.find((x) => x.id === src.id);
    if (!p || !p.v || !p.i) return null;
    out.push(cdiv(cscale(p.v, -1), p.i));
  }
  return out;
}

export type BodeData = { readonly f: number[]; readonly magDb: number[]; readonly phaseDeg: number[] };

/** Bode data of H = (V(out) − V(ref)) / X_in: magnitude in dB and unwrapped phase in degrees (first point in (−180, 180]). */
export function bode(r: AcResult, outNet: string, refNet = "0", source?: string): BodeData | null {
  if (!r.ok) return null;
  const h = transfer(r, outNet, refNet, source);
  if (!h) return null;
  return { f: [...r.frequencies], magDb: h.map(magnitudeDb), phaseDeg: phaseSeriesDeg(h, true) };
}

/** Adds two phasor series point by point (superposition checks). */
export const addSeries = (a: ReadonlyArray<Complex>, b: ReadonlyArray<Complex>): Complex[] => a.map((z, i) => cadd(z, b[i]));

// ---------- Curve features ----------

/** The Lagrange polynomial through (xs, ys) evaluated at x. */
function lagrange(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>, x: number): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    let w = ys[i];
    for (let k = 0; k < xs.length; k++) if (k !== i) w *= (x - xs[k]) / (xs[i] - xs[k]);
    s += w;
  }
  return s;
}

/**
 * Every frequency where magDb crosses `level` (e.g. −3.0103 dB below the passband). Between the two samples that
 * bracket a crossing, the response is interpolated by the cubic through four neighbouring samples (three at the ends
 * of the sweep) in (log10 f, inverse power 10^(−(dB − level)/10)), and the crossing is found by bisection. The inverse
 * power is smooth and nearly polynomial in log f for first- and second-order responses (1 + u², 1 + Q²(u − 1/u)²)
 * where dB itself bends sharply near a resonance. The interpolant passes through both bracketing samples, so the
 * crossing always lies between them. Frequencies must be positive and increasing.
 */
export function findCrossings(freqs: ReadonlyArray<number>, magDb: ReadonlyArray<number>, level: number): number[] {
  const out: number[] = [];
  const x = freqs.map(Math.log10);
  const ip = (k: number) => Math.pow(10, -(magDb[k] - level) / 10) - 1; // 0 at the level, > 0 below it
  for (let i = 0; i + 1 < freqs.length; i++) {
    const a = magDb[i] - level;
    const b = magDb[i + 1] - level;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (a === 0) {
      out.push(freqs[i]);
      continue;
    }
    if (a * b > 0 || (b === 0 && i + 2 < freqs.length)) continue; // b === 0 is reported as the next sample's a === 0
    if (b === 0) {
      out.push(freqs[i + 1]);
      continue;
    }
    const ids: number[] = [];
    for (let k = Math.max(0, i - 1); k <= Math.min(freqs.length - 1, i + 2); k++) if (Number.isFinite(magDb[k])) ids.push(k);
    const xs = ids.map((k) => x[k]);
    const ys = ids.map(ip);
    let lo = x[i];
    let hi = x[i + 1];
    const sLo = Math.sign(ip(i));
    for (let it = 0; it < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo)); it++) {
      const mid = 0.5 * (lo + hi);
      if (Math.sign(lagrange(xs, ys, mid)) === sLo) lo = mid;
      else hi = mid;
    }
    out.push(Math.pow(10, 0.5 * (lo + hi)));
  }
  return out;
}

/** The first frequency where magDb crosses `level`, or null if it never does in the sweep. */
export function findCrossing(freqs: ReadonlyArray<number>, magDb: ReadonlyArray<number>, level: number): number | null {
  return findCrossings(freqs, magDb, level)[0] ?? null;
}

export type Peak = { readonly f: number; readonly magDb: number; readonly index: number; /** true when the maximum is at the end of the sweep (not a resonance). */ readonly atEdge: boolean };

/** Vertex of the parabola through (x0,y0), (x1,y1), (x2,y2): [x, y, curvature a], or null if degenerate. */
function vertex(x0: number, x1: number, x2: number, y0: number, y1: number, y2: number): [number, number, number] | null {
  const t1 = x1 - x0;
  const t2 = x2 - x0;
  const f01 = (y1 - y0) / t1;
  const f12 = (y2 - y1) / (t2 - t1);
  const a = (f12 - f01) / t2;
  const b = f01 - a * t1; // q(t) = y0 + b·t + a·t²
  if (!Number.isFinite(a) || a === 0) return null;
  const t = -b / (2 * a);
  if (!(t >= 0 && t <= t2)) return null;
  return [x0 + t, y0 + b * t + a * t * t, a];
}

/**
 * The largest magDb in the sweep (a resonance peak), refined between samples. The refinement fits a parabola to the
 * inverse power 1/|H|² = 10^(−dB/10) against log10 f through the maximum sample and its two neighbours: for a
 * second-order resonance 1/|H|² = 1 + Q²(u − 1/u)², u = f/f₀, which is very nearly quadratic in log u, so the vertex
 * lands on f₀ far more closely than a parabola in dB would. If that fit is degenerate, a parabola in dB is used. A
 * maximum at either end of the sweep is returned unrefined with atEdge = true.
 */
export function findPeak(freqs: ReadonlyArray<number>, magDb: ReadonlyArray<number>): Peak | null {
  let k = -1;
  for (let i = 0; i < magDb.length; i++) if (Number.isFinite(magDb[i]) && (k < 0 || magDb[i] > magDb[k])) k = i;
  if (k < 0) return null;
  if (k === 0 || k === magDb.length - 1 || !Number.isFinite(magDb[k - 1]) || !Number.isFinite(magDb[k + 1]))
    return { f: freqs[k], magDb: magDb[k], index: k, atEdge: k === 0 || k === magDb.length - 1 };
  const x = [Math.log10(freqs[k - 1]), Math.log10(freqs[k]), Math.log10(freqs[k + 1])] as const;
  // Inverse power relative to the maximum sample (keeps the numbers near 1).
  const ip = [magDb[k - 1], magDb[k], magDb[k + 1]].map((d) => Math.pow(10, -(d - magDb[k]) / 10));
  const v = vertex(x[0], x[1], x[2], ip[0], ip[1], ip[2]);
  if (v && v[2] > 0 && v[1] > 0) return { f: Math.pow(10, v[0]), magDb: magDb[k] - 10 * Math.log10(v[1]), index: k, atEdge: false };
  const d = vertex(x[0], x[1], x[2], magDb[k - 1], magDb[k], magDb[k + 1]);
  if (d && d[2] < 0) return { f: Math.pow(10, d[0]), magDb: d[1], index: k, atEdge: false };
  return { f: freqs[k], magDb: magDb[k], index: k, atEdge: false };
}

/** The result value at the frequency point nearest f (for readouts), or null. */
export function pointNearest(r: AcResult, f: number): AcPoint | null {
  if (!r.ok || !r.points.length) return null;
  let best = r.points[0];
  for (const p of r.points) if (Math.abs(Math.log(p.f / f)) < Math.abs(Math.log(best.f / f))) best = p;
  return best;
}

