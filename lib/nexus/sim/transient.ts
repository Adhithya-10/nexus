// NEXUS transient analysis: time-domain Modified Nodal Analysis with companion models.
//
// Unknowns: x = [v_1 … v_n, i_1 … i_m]. Every capacitor, inductor, voltage source, switch and ideal short has a branch
// current unknown (current from its first terminal through the element to its second), so capacitor and inductor
// currents are part of the solution and the matrix keeps one size whatever the switches do.
//
// Companion models for a step h from t_{n-1} to t_n (v = V(a) − V(b), i = branch current a→b):
//   capacitor C, backward Euler (BE):  i_n = (C/h)(v_n − v_{n-1})
//   capacitor C, trapezoidal (TR):     i_n = (2C/h)(v_n − v_{n-1}) − i_{n-1}
//       stamped as the branch row  i − G·v = Ieq   with G = C/h or 2C/h, Ieq = −G·v_{n-1} (− i_{n-1} for TR)
//   inductor L, BE:                    v_n = (L/h)(i_n − i_{n-1})
//   inductor L, TR:                    v_n = (2L/h)(i_n − i_{n-1}) − v_{n-1}
//       stamped as the branch row  v − R·i = Veq   with R = L/h or 2L/h, Veq = −R·i_{n-1} (− v_{n-1} for TR)
//   resistor, pot: conductances. Voltage source: branch row v = e(t). Current source: e(t) injected.
//   switch: closed = 0 V branch (v = 0), open = branch row i = 0. State changes only at switch events.
//   diode / LED: the same Shockley equations and SPICE pnjlim junction limiting as the DC solver (sim/dc.ts), solved
//       by Newton–Raphson at every time point (at most `maxNewton` iterations, default 50).
//   BJT (NPN/PNP) and MOSFET (N/P): the DC solver's large-signal equations (sim/devices.ts: transport Ebers–Moll with
//       Early effect; level-1 square law with λ), stamped from their terminal Jacobian at every Newton iteration, with
//       the DC solver's pnjlim (BJT junctions) and fetlim/limvds (MOSFET) limiting. These are QUASI-STATIC: the models
//       have no junction, diffusion or gate capacitance, so a transistor responds instantly and switching speed comes
//       only from the circuit's own R, C and L (no storage time, no Miller plateau).
//   A conductance gshunt = 1e-12 S from every node to ground keeps nodes that are momentarily isolated (behind an open
//   switch, between two capacitors at t = 0) defined, as SPICE's rshunt does; it changes results by ~1e-12 relative.
//
// Consistent states. Capacitor voltages and inductor currents are the state; everything else is algebraic. At t = 0
// (and right after every discontinuity: an ideal step or pulse edge, a PWL jump, a switch event) the algebraic
// variables are re-solved with each capacitor replaced by a voltage source at its present voltage and each inductor by
// a current source at its present current ("consistent solve"). If that system is singular (a capacitor directly across
// an ideal source that jumps, or a switch closing across a charged capacitor: an ideal impulse) NEXUS falls back to one
// backward-Euler step of 1e-6·tStep, which lets the state jump the way the limit of a tiny resistance would.
//
// Initial conditions:
//   "op"   DC operating point at t = 0⁻ via solveDc (capacitors open, inductors short) with every source at its value
//          just before t = 0 (a step at t = 0 starts from v0) and switches as their "closed" parameter says.
//   "zero" every capacitor voltage and inductor current is 0.
//   "uic"  config.ic gives capacitor voltages (V) and inductor currents (A) by reference; unlisted ones are 0.
// Switch events at t = 0 and source jumps at t = 0 then act at t = 0⁺.
//
// Time steps. Outputs are on a fixed grid k·tStep (plus tStop if it is not on the grid). The internal step is at most
// tStep and is shortened to land EXACTLY on every output time and every breakpoint (source corners: step start/end,
// pulse edges, PWL points, sine delay; switch events). The first step from t = 0 and the first step after every
// breakpoint use backward Euler (with "trap" the rest are trapezoidal): trapezoidal integration is A-stable but not
// L-stable, so starting it on a discontinuity makes capacitor currents / inductor voltages oscillate ±h-to-h without
// decaying ("trapezoidal ringing"); one damped BE step removes that at an O(h²) local cost. After an impulsive jump
// (the BE fallback above, or a node above 1 MV: an inductor current interrupted by an ideal open circuit) two BE steps
// are taken: the first absorbs the impulse, the second gives TR a derivative history free of it. If Newton does not converge
// the step is halved (down to 1e-9·tStep) and retried, then grows back ×2 per accepted step; there is no LTE control.
//
// Accuracy (documented, tested in __tests__/sim-transient.test.ts):
//   trapezoidal: second order. Global error ≈ (h²/12)·T·|x‴|; RC 1 kΩ/1 µF with h = 1 µs is within 1e-6 relative.
//                Oscillations keep their amplitude (no numerical damping); frequency is warped by ≈ (ωh)²/12.
//   backward Euler: first order and numerically damped. RC charging error ≈ V·(t/τ)(h/2τ)·e^{−t/τ}
//                (≈ 2.9e-4 relative at t = τ with h/τ = 1e-3); an LC oscillation's amplitude decays by an extra
//                factor ≈ exp(−ω²h·t/2), so use "trap" for resonant circuits.
//   Neither has local-truncation-error step control, so tStep must resolve the fastest time constant (h ≤ τ/20 for
//   ~1e-3 accuracy with trap). Stiff circuits with trap can show bounded ringing in currents if tStep ≫ τ.
//
// Unsupported in transient: ICs, boards and anything not listed above (explicit diagnostic). Diode and transistor
// junction/diffusion/gate capacitance, reverse recovery, breakdown and temperature are not modelled.

import type { CircuitDoc, Part } from "../circuit/model.ts";
import { buildNetlist } from "../circuit/nets.ts";
import { bjtParamsOf, diodeModelOf, mosParamsOf, numParam, paramOf, partParamErrors, specOf, VT_27C, type DiodeModel } from "../circuit/parts.ts";
import type { SampledSignal } from "../models.ts";
import { electricalKey, pnjlim, solveDc, type Diagnostic } from "./dc.ts";
import { bjtCurrents, bjtFrame, bjtLinearize, junctionVcrit, mosCurrents, mosFrame, mosLimit, mosLinearize, type BjtParams, type MosParams, type TerminalLinearization } from "./devices.ts";
import { PIVOT_RTOL } from "./linalg.ts";

// ---------- Public types ----------

export type Waveform =
  | { readonly kind: "dc" }
  /** v0 before tDelay, a linear ramp over tRise (0 or omitted: an ideal jump), then v1. */
  | { readonly kind: "step"; readonly v0: number; readonly v1: number; readonly tDelay: number; readonly tRise?: number }
  /** SPICE PULSE(V1 V2 TD TR TF PW PER). */
  | { readonly kind: "pulse"; readonly v1: number; readonly v2: number; readonly td: number; readonly tr: number; readonly tf: number; readonly pw: number; readonly per: number }
  /** vo + va·sin(2πf(t − td) + phase) for t ≥ td; vo + va·sin(phase) before td (continuous at td). */
  | { readonly kind: "sine"; readonly vo: number; readonly va: number; readonly freq: number; readonly td?: number; readonly phaseDeg?: number }
  /** Piecewise linear through [t, v] points (non-decreasing t; a repeated t is an ideal jump). Held flat outside. */
  | { readonly kind: "pwl"; readonly points: ReadonlyArray<readonly [number, number]> };

export type SwitchEvent = { readonly ref: string; readonly t: number; readonly closed: boolean };

export type TranConfig = {
  /** End time, s (> 0). */
  readonly tStop: number;
  /** Output spacing and maximum internal step, s (> 0, tStop/tStep ≤ 200 000). */
  readonly tStep: number;
  readonly method: "be" | "trap";
  readonly initial: "op" | "zero" | "uic";
  /** With initial "uic": capacitor voltage (V) or inductor current (A, pin 1 → pin 2) by part reference. */
  readonly ic?: Readonly<Record<string, number>>;
  /** Time-varying values for DC voltage/current sources by reference (volts or amps). Others stay at their parameter. */
  readonly sources?: Readonly<Record<string, Waveform>>;
  readonly switchEvents?: ReadonlyArray<SwitchEvent>;
  /** Net names to record; every net when omitted. Part currents are always recorded. */
  readonly probes?: ReadonlyArray<string>;
  /** Newton iteration cap per time point (default 50). */
  readonly maxNewton?: number;
};

export type TranOptions = {
  readonly signal?: { readonly aborted: boolean };
  /** Called with the simulated fraction of tStop (0…1), at most about 100 times plus once at the end. */
  readonly onProgress?: (fraction: number) => void;
};

export type TranStats = {
  readonly method: "be" | "trap";
  readonly initial: "op" | "zero" | "uic";
  readonly unknowns: number;
  /** Accepted internal time steps. */
  readonly steps: number;
  /** Of those, backward-Euler steps taken at t = 0 and after breakpoints (all of them for "be"). */
  readonly startupSteps: number;
  /** Steps rejected for Newton non-convergence and retried with h/2. */
  readonly rejected: number;
  readonly newtonIterations: number;
  readonly factorizations: number;
  /** Breakpoints the integrator landed on exactly. */
  readonly breakpoints: number;
  /** Consistent re-solves after discontinuities (including t = 0⁺). */
  readonly discontinuities: number;
  readonly minStep: number;
  readonly maxStep: number;
  /** Output points recorded. */
  readonly points: number;
};

export type TranResult = {
  readonly origin: "circuit-simulation";
  /** electricalKey of the circuit plus the analysis settings: a different key means a stale result. */
  readonly key: string;
  /** True only when every output point up to tStop was computed. */
  readonly complete: boolean;
  readonly cancelled: boolean;
  /** Simulation time at which a failure or cancellation stopped the run, s. */
  readonly failedAt: number | null;
  /** Output times, s. Empty when the analysis could not start. */
  readonly time: Float64Array;
  /** Node voltage traces by net name, V. Ground ("0") is omitted (it is 0). */
  readonly voltages: Readonly<Record<string, Float64Array>>;
  /** Branch current traces by part reference, A, from the part's first terminal to its second (DC solver convention:
   *  resistor 1→2, capacitor/inductor/switch 1→2, pot section 1→wiper, diode/LED anode→cathode, voltage source into +
   *  through the source to −, current source out→in, i.e. −I). */
  readonly currents: Readonly<Record<string, Float64Array>>;
  readonly nets: ReadonlyArray<string>;
  readonly parts: ReadonlyArray<{ readonly ref: string; readonly kind: string }>;
  readonly breakpoints: ReadonlyArray<number>;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
  readonly stats: TranStats;
  readonly config: TranConfig;
};

export const TRAN_DEFAULTS = {
  reltol: 1e-6,
  vntol: 1e-6,
  abstol: 1e-12,
  gmin: 1e-12,
  gshunt: 1e-12,
  maxNewton: 50,
  maxPoints: 200_000,
  maxBreakpoints: 1_000_000,
  /** Smallest step after halving, relative to tStep. */
  minStepFactor: 1e-9,
  /** The BE fallback step used for an impulsive discontinuity, relative to tStep. */
  impulseStepFactor: 1e-6,
  /** Node voltages above this after a discontinuity are reported (W-TRAN-HUGEV) and treated as an impulse. */
  hugeVolts: 1e6,
} as const;

/** Part kinds with a transient model. Everything else is rejected with E-TRAN-UNSUPPORTED. */
export const TRAN_SUPPORTED: ReadonlySet<string> = new Set(["resistor", "pot", "capacitor", "inductor", "vsource", "isource", "ground", "label", "led", "diode", "switch", "npn", "pnp", "nmos", "pmos"]);

const SHORT_OHMS = 1e-6; // as in dc.ts: a pot section below this is an ideal short

// ---------- Waveforms ----------

type Side = "left" | "right";

function pwlAt(pts: ReadonlyArray<readonly [number, number]>, t: number, side: Side, eps: number): number {
  const n = pts.length;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][0] < t - eps) lo = mid + 1;
    else hi = mid;
  }
  if (lo === n) return pts[n - 1][1];
  if (pts[lo][0] <= t + eps) {
    if (side === "left") return pts[lo][1];
    let j = lo;
    while (j + 1 < n && pts[j + 1][0] <= t + eps) j++;
    return pts[j][1];
  }
  if (lo === 0) return pts[0][1];
  const [t0, v0] = pts[lo - 1];
  const [t1, v1] = pts[lo];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

/**
 * A waveform's value at t. At a discontinuity "left" is the limit from before t and "right" the value from t on
 * (the default). `dcValue` is used for { kind: "dc" }. `eps` is the time tolerance for landing on a corner.
 */
export function waveformAt(w: Waveform, t: number, dcValue = 0, side: Side = "right", eps = 0): number {
  switch (w.kind) {
    case "dc":
      return dcValue;
    case "step":
      return pwlAt(
        [
          [w.tDelay, w.v0],
          [w.tDelay + (w.tRise ?? 0), w.v1],
        ],
        t,
        side,
        eps,
      );
    case "pulse": {
      if (t < w.td - eps || (t <= w.td + eps && side === "left")) return w.v1;
      const u = Math.max(0, t - w.td);
      let tt = u - Math.floor(u / w.per) * w.per;
      if (w.per - tt <= eps) tt = 0;
      const c1 = w.tr;
      const c2 = c1 + w.pw;
      const c3 = c2 + w.tf;
      return pwlAt(
        [
          [0, w.v1],
          [c1, w.v2],
          [c2, w.v2],
          [c3, w.v1],
          [w.per, w.v1],
        ],
        tt,
        side,
        eps,
      );
    }
    case "sine": {
      const ph = ((w.phaseDeg ?? 0) * Math.PI) / 180;
      const td = w.td ?? 0;
      return t < td ? w.vo + w.va * Math.sin(ph) : w.vo + w.va * Math.sin(2 * Math.PI * w.freq * (t - td) + ph);
    }
    case "pwl":
      return pwlAt(w.points, t, side, eps);
  }
}

/** Corner times of a waveform in (0, tStop): where its value or slope changes abruptly. */
function waveformCorners(w: Waveform, tStop: number, limit: number): number[] | null {
  const out: number[] = [];
  switch (w.kind) {
    case "dc":
      break;
    case "step":
      out.push(w.tDelay);
      if ((w.tRise ?? 0) > 0) out.push(w.tDelay + (w.tRise ?? 0));
      break;
    case "pulse": {
      const edges = [0, w.tr, w.tr + w.pw, w.tr + w.pw + w.tf];
      for (let k = 0; w.td + k * w.per < tStop; k++) {
        for (const e of edges) out.push(w.td + k * w.per + e);
        if (out.length > limit) return null;
      }
      break;
    }
    case "sine":
      if ((w.td ?? 0) > 0) out.push(w.td ?? 0);
      break;
    case "pwl":
      for (const p of w.points) out.push(p[0]);
      break;
  }
  return out.filter((t) => t > 0 && t < tStop);
}

function waveformErrors(w: Waveform, isCurrent: boolean): string[] {
  const e: string[] = [];
  const fin = (v: unknown, name: string) => {
    if (typeof v !== "number" || !Number.isFinite(v)) e.push(`${name} must be a finite number`);
  };
  const nonneg = (v: unknown, name: string) => {
    fin(v, name);
    if (typeof v === "number" && v < 0) e.push(`${name} must not be negative`);
  };
  const u = isCurrent ? "A" : "V";
  if (!w || typeof w !== "object") return ["waveform must be an object"];
  switch (w.kind) {
    case "dc":
      break;
    case "step":
      fin(w.v0, `v0 (${u})`);
      fin(w.v1, `v1 (${u})`);
      nonneg(w.tDelay, "tDelay");
      if (w.tRise !== undefined) nonneg(w.tRise, "tRise");
      break;
    case "pulse":
      fin(w.v1, `v1 (${u})`);
      fin(w.v2, `v2 (${u})`);
      nonneg(w.td, "td");
      nonneg(w.tr, "tr");
      nonneg(w.tf, "tf");
      nonneg(w.pw, "pw");
      fin(w.per, "per");
      if (typeof w.per === "number" && !(w.per > 0)) e.push("per must be greater than 0");
      else if (e.length === 0 && w.tr + w.pw + w.tf > w.per * (1 + 1e-12)) e.push("tr + pw + tf must not exceed per");
      break;
    case "sine":
      fin(w.vo, `vo (${u})`);
      fin(w.va, `va (${u})`);
      nonneg(w.freq, "freq");
      if (w.td !== undefined) nonneg(w.td, "td");
      if (w.phaseDeg !== undefined) fin(w.phaseDeg, "phaseDeg");
      break;
    case "pwl":
      if (!Array.isArray(w.points) || w.points.length === 0) e.push("pwl needs at least one [t, v] point");
      else {
        w.points.forEach((p, i) => {
          if (!Array.isArray(p) || p.length !== 2 || !p.every((x) => typeof x === "number" && Number.isFinite(x))) e.push(`point ${i + 1} must be [t, v] finite numbers`);
          else if (p[0] < 0) e.push(`point ${i + 1}: time must not be negative`);
          else if (i > 0 && p[0] < w.points[i - 1][0]) e.push(`point ${i + 1}: times must not decrease`);
        });
      }
      break;
    default:
      e.push(`unknown waveform kind "${String((w as { kind?: unknown }).kind)}"`);
  }
  return e;
}

// ---------- Dense LU with a reusable factorisation ----------

type Lu = { readonly M: Float64Array[]; readonly piv: Int32Array };

function luFactor(A: ReadonlyArray<Float64Array>): Lu | { readonly row: number } {
  const n = A.length;
  const M = A.map((r) => Float64Array.from(r));
  const piv = new Int32Array(n);
  let scale = 0;
  for (const r of M) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(r[j]));
  if (n === 0) return { M, piv };
  if (scale === 0) return { row: 0 };
  for (let k = 0; k < n; k++) {
    let p = k;
    let best = Math.abs(M[k][k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(M[i][k]);
      if (v > best) {
        best = v;
        p = i;
      }
    }
    if (!(best > PIVOT_RTOL * scale)) return { row: k };
    piv[k] = p;
    if (p !== k) [M[p], M[k]] = [M[k], M[p]];
    const Rk = M[k];
    const d = Rk[k];
    for (let i = k + 1; i < n; i++) {
      const Ri = M[i];
      const f = Ri[k] / d;
      Ri[k] = f;
      if (f === 0) continue;
      for (let j = k + 1; j < n; j++) Ri[j] -= f * Rk[j];
    }
  }
  return { M, piv };
}

function luSolve(lu: Lu, b: Float64Array): Float64Array | null {
  const { M, piv } = lu;
  const n = b.length;
  const y = Float64Array.from(b);
  for (let k = 0; k < n; k++) {
    const p = piv[k];
    if (p !== k) [y[k], y[p]] = [y[p], y[k]];
  }
  for (let i = 1; i < n; i++) {
    const Ri = M[i];
    let s = y[i];
    for (let j = 0; j < i; j++) s -= Ri[j] * y[j];
    y[i] = s;
  }
  for (let i = n - 1; i >= 0; i--) {
    const Ri = M[i];
    let s = y[i];
    for (let j = i + 1; j < n; j++) s -= Ri[j] * y[j];
    y[i] = s / Ri[i];
    if (!Number.isFinite(y[i])) return null;
  }
  return y;
}

// ---------- Diode equations (identical to sim/dc.ts) ----------

const nvt = (m: DiodeModel) => m.n * VT_27C;
const vcrit = (m: DiodeModel) => nvt(m) * Math.log(nvt(m) / (Math.SQRT2 * m.is));
const EXP_LIM = 80;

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

// ---------- Elements ----------

type ER = { t: "R"; a: number; b: number; g: number; owner: string; sec: string };
type EV = { t: "V"; a: number; b: number; k: number; owner: string; base: number; wave?: Waveform };
type EI = { t: "I"; from: number; to: number; owner: string; base: number; wave?: Waveform };
type EC = { t: "C"; a: number; b: number; k: number; owner: string; c: number; v: number; i: number };
type EL = { t: "L"; a: number; b: number; k: number; owner: string; l: number; i: number; v: number };
type ES = { t: "S"; a: number; b: number; k: number; owner: string; closed: boolean };
type EZ = { t: "Z"; a: number; b: number; k: number; owner: string; sec: string };
type ED = { t: "D"; a: number; c: number; owner: string; m: DiodeModel; j: number };
/** Transistor: nodes in pin order (C, B, E or D, G, S); state q, q+1 = (v_BE, v_BC) or (v_GS, v_DS) in the N frame. */
type EQ = { t: "Q"; nodes: [number, number, number]; owner: string; bjt?: BjtParams; mos?: MosParams; q: number };
type El = ER | EV | EI | EC | EL | ES | EZ | ED | EQ;

type Mode = { readonly kind: "step"; readonly h: number; readonly method: "be" | "trap" } | { readonly kind: "ic" };

type Run = { ok: true; x: Float64Array; it: number } | { ok: false; reason: "singular" | "noconv"; row?: number; it: number };

// ---------- Solver ----------

const ORIGIN = "circuit-simulation" as const;

export function solveTransient(doc: CircuitDoc, config: TranConfig, opts: TranOptions = {}): TranResult {
  const diags: Diagnostic[] = [];
  const byRef = new Map(doc.parts.map((p) => [p.ref, p]));
  let key: string;
  try {
    key = `${electricalKey(doc)}|tran:${JSON.stringify(config)}`;
  } catch {
    key = "tran:invalid";
  }
  const method = config?.method === "be" ? "be" : "trap";
  const initial = config?.initial === "zero" || config?.initial === "uic" ? config.initial : "op";
  const st = { steps: 0, startupSteps: 0, rejected: 0, newtonIterations: 0, factorizations: 0, breakpoints: 0, discontinuities: 0, minStep: Infinity, maxStep: 0, points: 0, unknowns: 0 };
  const statsOut = (): TranStats => ({ method, initial, ...st, minStep: Number.isFinite(st.minStep) ? st.minStep : 0 });
  const empty = (): TranResult => ({
    origin: ORIGIN,
    key,
    complete: false,
    cancelled: false,
    failedAt: null,
    time: new Float64Array(0),
    voltages: {},
    currents: {},
    nets: [],
    parts: [],
    breakpoints: [],
    diagnostics: diags,
    stats: statsOut(),
    config,
  });
  const err = (code: string, message: string, parts: string[] = [], nets?: string[]) => diags.push({ severity: "error", code, message, parts, ...(nets ? { nets } : {}) });
  const warn = (code: string, message: string, parts: string[] = []) => diags.push({ severity: "warning", code, message, parts });

  // 1. Analysis settings.
  if (!config || typeof config !== "object") {
    err("E-TRAN-CONFIG", "No transient settings were given.");
    return empty();
  }
  const { tStop, tStep } = config;
  if (typeof tStop !== "number" || !Number.isFinite(tStop) || !(tStop > 0)) err("E-TRAN-CONFIG", "Stop time must be a finite number greater than 0 s.");
  if (typeof tStep !== "number" || !Number.isFinite(tStep) || !(tStep > 0)) err("E-TRAN-CONFIG", "Time step must be a finite number greater than 0 s.");
  else if (tStep > tStop) err("E-TRAN-CONFIG", "Time step must not be longer than the stop time.");
  else if (tStop / tStep > TRAN_DEFAULTS.maxPoints * (1 + 1e-9))
    err("E-TRAN-POINTS", `tStop / tStep = ${Math.ceil(tStop / tStep).toLocaleString("en")} output points; the limit is ${TRAN_DEFAULTS.maxPoints.toLocaleString("en")}. Increase the time step or shorten the run.`);
  if (config.method !== "be" && config.method !== "trap") err("E-TRAN-CONFIG", `Integration method must be "be" (backward Euler) or "trap" (trapezoidal).`);
  if (config.initial !== "op" && config.initial !== "zero" && config.initial !== "uic") err("E-TRAN-CONFIG", `Initial condition must be "op", "zero" or "uic".`);
  const maxNewton = config.maxNewton ?? TRAN_DEFAULTS.maxNewton;
  if (!Number.isInteger(maxNewton) || maxNewton < 2 || maxNewton > 1000) err("E-TRAN-CONFIG", "maxNewton must be an integer from 2 to 1000.");

  for (const [ref, w] of Object.entries(config.sources ?? {})) {
    const p = byRef.get(ref);
    if (!p) err("E-TRAN-SOURCE", `Waveform for ${ref}: there is no part ${ref} in the circuit.`);
    else if (p.kind !== "vsource" && p.kind !== "isource") err("E-TRAN-SOURCE", `Waveform for ${ref}: only voltage and current sources take a waveform (${ref} is a ${specOf(p.kind)?.name ?? p.kind}).`, [p.id]);
    else for (const m of waveformErrors(w, p.kind === "isource")) err("E-TRAN-SOURCE", `${ref} waveform: ${m}.`, [p.id]);
  }
  for (const [ref, v] of Object.entries(config.ic ?? {})) {
    const p = byRef.get(ref);
    if (!p) err("E-TRAN-IC", `Initial condition for ${ref}: there is no part ${ref} in the circuit.`);
    else if (p.kind !== "capacitor" && p.kind !== "inductor") err("E-TRAN-IC", `Initial condition for ${ref}: only capacitors (voltage) and inductors (current) take one.`, [p.id]);
    else if (typeof v !== "number" || !Number.isFinite(v)) err("E-TRAN-IC", `Initial condition for ${ref} must be a finite number.`, [p.id]);
  }
  if (config.ic && Object.keys(config.ic).length && config.initial !== "uic")
    warn("W-TRAN-ICIGNORED", `Initial conditions are given but the initial state is "${config.initial}", so they are ignored. Choose "uic" to use them.`);
  for (const ev of config.switchEvents ?? []) {
    const p = byRef.get(ev?.ref);
    if (!p) err("E-TRAN-EVENT", `Switch event: there is no part ${String(ev?.ref)} in the circuit.`);
    else if (p.kind !== "switch") err("E-TRAN-EVENT", `Switch event for ${ev.ref}: ${ev.ref} is not a switch.`, [p.id]);
    else if (typeof ev.t !== "number" || !Number.isFinite(ev.t) || ev.t < 0) err("E-TRAN-EVENT", `Switch event for ${ev.ref}: the time must be a finite number ≥ 0 s.`, [p.id]);
    else if (typeof ev.closed !== "boolean") err("E-TRAN-EVENT", `Switch event for ${ev.ref}: closed must be true or false.`, [p.id]);
  }

  // 2. The circuit.
  const electrical = doc.parts.filter((p) => specOf(p.kind)?.sim !== "annotation" && p.kind !== "ground");
  if (electrical.length === 0) err("E-EMPTY", "Nothing to simulate: place a source and some parts first.");
  const unsupported = doc.parts.filter((p) => !TRAN_SUPPORTED.has(p.kind));
  if (unsupported.length)
    err(
      "E-TRAN-UNSUPPORTED",
      `${unsupported.map((p) => `${p.ref} (${specOf(p.kind)?.name ?? p.kind})`).join(", ")} ${unsupported.length === 1 ? "has" : "have"} no transient model. Transient analysis supports resistors, potentiometers, capacitors, inductors, sources, switches, diodes, LEDs and BJT/MOSFET transistors; NEXUS does not substitute an approximate model.`,
      unsupported.map((p) => p.id),
    );
  for (const p of doc.parts) if (TRAN_SUPPORTED.has(p.kind)) for (const m of partParamErrors(p)) err("E-PARAM", m, [p.id]);
  if (electrical.length && !doc.parts.some((p) => p.kind === "ground")) err("E-NOGND", "No ground reference. Place a ground symbol (it defines 0 V) on the negative side of your supply.");
  if (diags.some((d) => d.severity === "error")) return empty();

  // 3. Flatten to elements.
  const nl = buildNetlist(doc);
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
  let m = 0;
  let nd = 0;
  let nq = 0;
  const waves = config.sources ?? {};
  for (const p of doc.parts) {
    const n = (pin: string) => pinNode(p.id, pin);
    const wave = waves[p.ref] && waves[p.ref].kind !== "dc" ? waves[p.ref] : undefined;
    const addR = (a: number, b: number, r: number, sec: string) => {
      if (r < SHORT_OHMS) els.push({ t: "Z", a, b, k: m++, owner: p.id, sec });
      else els.push({ t: "R", a, b, g: 1 / r, owner: p.id, sec });
    };
    switch (p.kind) {
      case "resistor":
        addR(n("1"), n("2"), numParam(p, "resistance"), "R");
        break;
      case "pot": {
        const R = numParam(p, "resistance");
        const pos = numParam(p, "position");
        addR(n("1"), n("w"), pos * R, "1w");
        addR(n("w"), n("3"), (1 - pos) * R, "w3");
        break;
      }
      case "capacitor":
        els.push({ t: "C", a: n("1"), b: n("2"), k: m++, owner: p.id, c: numParam(p, "capacitance"), v: 0, i: 0 });
        break;
      case "inductor":
        els.push({ t: "L", a: n("1"), b: n("2"), k: m++, owner: p.id, l: numParam(p, "inductance"), i: 0, v: 0 });
        break;
      case "switch":
        els.push({ t: "S", a: n("1"), b: n("2"), k: m++, owner: p.id, closed: paramOf(p, "closed") === true });
        break;
      case "vsource":
        els.push({ t: "V", a: n("pos"), b: n("neg"), k: m++, owner: p.id, base: numParam(p, "voltage"), ...(wave ? { wave } : {}) });
        break;
      case "isource":
        els.push({ t: "I", from: n("in"), to: n("out"), owner: p.id, base: numParam(p, "current"), ...(wave ? { wave } : {}) });
        break;
      case "led":
      case "diode": {
        const dm = diodeModelOf(p)!;
        const a = n("anode");
        const c = n("cathode");
        if (dm.rs > 0) {
          names.push(`${p.ref}#j`);
          const x = names.length - 1;
          els.push({ t: "R", a, b: x, g: 1 / dm.rs, owner: p.id, sec: "rs" });
          els.push({ t: "D", a: x, c, owner: p.id, m: dm, j: nd++ });
        } else els.push({ t: "D", a, c, owner: p.id, m: dm, j: nd++ });
        break;
      }
      case "npn":
      case "pnp":
        els.push({ t: "Q", nodes: [n("collector"), n("base"), n("emitter")], owner: p.id, bjt: bjtParamsOf(p)!, q: (nq += 2) - 2 });
        break;
      case "nmos":
      case "pmos":
        els.push({ t: "Q", nodes: [n("drain"), n("gate"), n("source")], owner: p.id, mos: mosParamsOf(p)!, q: (nq += 2) - 2 });
        break;
      default:
        break; // ground, label: connectivity only
    }
  }
  const N = names.length;
  const nn = N - 1;
  const size = nn + m;
  st.unknowns = size;
  const row = (node: number) => node - 1; // −1 for ground
  const caps = els.filter((e): e is EC => e.t === "C");
  const inds = els.filter((e): e is EL => e.t === "L");
  const sws = els.filter((e): e is ES => e.t === "S");
  const diodes = els.filter((e): e is ED => e.t === "D");
  const qs = els.filter((e): e is EQ => e.t === "Q");
  const vsrcs = els.filter((e): e is EV => e.t === "V");
  const isrcs = els.filter((e): e is EI => e.t === "I");
  const ownerOf = new Map(doc.parts.map((p) => [p.id, p]));
  const refOf = (id: string) => ownerOf.get(id)?.ref ?? id;

  // 4. Time grid, tolerances, breakpoints, events.
  const eps = tStep * 1e-9;
  const K = Math.floor(tStop / tStep + 1e-9);
  const grid: number[] = [];
  for (let k = 0; k <= K; k++) grid.push(Math.min(k * tStep, tStop));
  if (tStop - grid[grid.length - 1] > eps) grid.push(tStop);
  const snap = (t: number) => {
    const k = Math.round(t / tStep);
    return Math.abs(t - k * tStep) <= eps ? k * tStep : t;
  };
  const bpRaw: number[] = [];
  for (const el of [...vsrcs, ...isrcs]) {
    if (!el.wave) continue;
    const c = waveformCorners(el.wave, tStop, TRAN_DEFAULTS.maxBreakpoints);
    if (!c) {
      err("E-TRAN-BREAKPOINTS", `${refOf(el.owner)}'s waveform has more than ${TRAN_DEFAULTS.maxBreakpoints.toLocaleString("en")} corners before the stop time. Lengthen its period or shorten the run.`, [el.owner]);
      return empty();
    }
    for (const t of c) bpRaw.push(t);
  }
  const events = (config.switchEvents ?? [])
    .map((e) => ({ el: sws.find((s) => refOf(s.owner) === e.ref)!, t: snap(e.t), closed: e.closed }))
    .filter((e) => {
      if (e.t < tStop - eps) return true;
      diags.push({ severity: "info", code: "I-TRAN-LATEEVENT", message: `The switch event for ${refOf(e.el.owner)} at ${fmtT(e.t)} is at or after the stop time and has no effect.`, parts: [e.el.owner] });
      return false;
    })
    .sort((a, b) => a.t - b.t);
  for (const e of events) if (e.t > 0) bpRaw.push(e.t);
  if (bpRaw.length > TRAN_DEFAULTS.maxBreakpoints) {
    err("E-TRAN-BREAKPOINTS", `The sources and switch events have more than ${TRAN_DEFAULTS.maxBreakpoints.toLocaleString("en")} corners. Shorten the run.`);
    return empty();
  }
  const bps: number[] = [];
  for (const t of bpRaw.map(snap).sort((a, b) => a - b)) if (t > eps && t < tStop - eps && (bps.length === 0 || t - bps[bps.length - 1] > eps)) bps.push(t);

  // 5. Recorded traces.
  const probeSet = config.probes ? new Set(config.probes) : null;
  if (probeSet) for (const p of probeSet) if (p !== "0" && !names.includes(p)) warn("W-TRAN-PROBE", `Probe ${p}: there is no net with that name; it is not recorded.`);
  const recNets: Array<{ name: string; node: number }> = [];
  for (const net of nl.nets) {
    if (net.ground) continue;
    if (probeSet && !probeSet.has(net.name)) continue;
    recNets.push({ name: net.name, node: netIndex.get(net.key)! });
  }
  const recParts: Array<{ ref: string; kind: string; f: (x: Float64Array, t: number) => number }> = [];
  const V = (x: Float64Array, node: number) => (node === 0 ? 0 : x[node - 1]);
  for (const p of doc.parts) {
    const own = els.filter((e) => e.owner === p.id);
    if (!own.length) continue;
    let f: ((x: Float64Array, t: number) => number) | null = null;
    const first = own[0];
    switch (first.t) {
      case "R":
        f = (x) => (V(x, first.a) - V(x, first.b)) * first.g;
        break;
      case "Z":
      case "C":
      case "L":
      case "S":
      case "V":
        f = (x) => x[nn + first.k];
        break;
      case "I":
        f = (_x, t) => -srcValue(first, t, "right");
        break;
      default:
        break;
    }
    if (p.kind === "led" || p.kind === "diode") {
      const d = own.find((e): e is ED => e.t === "D")!;
      f = (x) => diodeIG(d.m, V(x, d.a) - V(x, d.c), TRAN_DEFAULTS.gmin)[0];
    }
    if (first.t === "Q") {
      // Current INTO the collector / drain (the DC solver's first-terminal convention).
      const [c, g, e] = first.nodes;
      f = first.bjt ? (x) => bjtCurrents(first.bjt!, V(x, c), V(x, g), V(x, e), TRAN_DEFAULTS.gmin).ic : (x) => mosCurrents(first.mos!, V(x, c), V(x, g), V(x, e), TRAN_DEFAULTS.gmin).id;
    }
    if (f) recParts.push({ ref: p.ref, kind: p.kind, f });
  }
  const nOut = grid.length;
  const time = new Float64Array(nOut);
  const vTr = recNets.map(() => new Float64Array(nOut));
  const iTr = recParts.map(() => new Float64Array(nOut));
  let rec = 0;
  const hitBps: number[] = [];

  function srcValue(el: EV | EI, t: number, side: Side): number {
    return el.wave ? waveformAt(el.wave, t, el.base, side, eps) : el.base;
  }

  // 6. Assembly and Newton.
  const A = Array.from({ length: size }, () => new Float64Array(size));
  const b = new Float64Array(size);
  let swVersion = 0;
  let cache: { key: string; lu: Lu } | null = null;
  const linear = diodes.length === 0 && qs.length === 0;

  const qLin = (el: EQ, sq: Float64Array): { lin: TerminalLinearization; v0: number[] } => {
    const a = sq[el.q];
    const c = sq[el.q + 1];
    if (el.bjt) {
      const p = el.bjt.polarity;
      return { lin: bjtLinearize(el.bjt, a, c, TRAN_DEFAULTS.gmin), v0: [p * (a - c), p * a, 0] };
    }
    const p = el.mos!.polarity;
    return { lin: mosLinearize(el.mos!, a, c, TRAN_DEFAULTS.gmin), v0: [p * c, p * a, 0] };
  };
  /** N-frame device state implied by a solution vector. */
  const qState = (x: Float64Array) => {
    const sq = new Float64Array(nq);
    for (const el of qs) {
      const [v0, v1, v2] = el.nodes.map((nd) => V(x, nd));
      if (el.bjt) {
        const f = bjtFrame(el.bjt, v0, v1, v2);
        sq[el.q] = f.vbe;
        sq[el.q + 1] = f.vbc;
      } else {
        const f = mosFrame(el.mos!, v0, v1, v2);
        sq[el.q] = f.vgs;
        sq[el.q + 1] = f.vds;
      }
    }
    return sq;
  };

  const assemble = (mode: Mode, t: number, side: Side, vd: Float64Array, sq: Float64Array) => {
    for (const r of A) r.fill(0);
    b.fill(0);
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
      const i = row(from);
      const j = row(to);
      if (i >= 0) b[i] -= cur;
      if (j >= 0) b[j] += cur;
    };
    const couple = (a: number, c: number, K: number) => {
      // Branch current K leaves node a and enters node c (KCL columns).
      const i = row(a);
      const j = row(c);
      if (i >= 0) A[i][K] += 1;
      if (j >= 0) A[j][K] -= 1;
    };
    const vrow = (a: number, c: number, K: number) => {
      // Branch row: V(a) − V(c) … = b[K]
      const i = row(a);
      const j = row(c);
      if (i >= 0) A[K][i] += 1;
      if (j >= 0) A[K][j] -= 1;
    };
    for (let i = 0; i < nn; i++) A[i][i] += TRAN_DEFAULTS.gshunt;
    for (const el of els) {
      switch (el.t) {
        case "R":
          G(el.a, el.b, el.g);
          break;
        case "I":
          J(el.from, el.to, srcValue(el, t, side));
          break;
        case "V": {
          const K = nn + el.k;
          couple(el.a, el.b, K);
          vrow(el.a, el.b, K);
          b[K] = srcValue(el, t, side);
          break;
        }
        case "Z": {
          const K = nn + el.k;
          couple(el.a, el.b, K);
          vrow(el.a, el.b, K);
          break;
        }
        case "S": {
          const K = nn + el.k;
          if (el.closed) {
            couple(el.a, el.b, K);
            vrow(el.a, el.b, K);
          } else A[K][K] = 1; // open: i = 0, no connection
          break;
        }
        case "C": {
          const K = nn + el.k;
          couple(el.a, el.b, K);
          if (mode.kind === "ic") {
            vrow(el.a, el.b, K);
            b[K] = el.v;
          } else {
            const g = mode.method === "be" ? el.c / mode.h : (2 * el.c) / mode.h;
            const i = row(el.a);
            const j = row(el.b);
            A[K][K] = 1;
            if (i >= 0) A[K][i] -= g;
            if (j >= 0) A[K][j] += g;
            b[K] = mode.method === "be" ? -g * el.v : -g * el.v - el.i;
          }
          break;
        }
        case "L": {
          const K = nn + el.k;
          couple(el.a, el.b, K);
          if (mode.kind === "ic") {
            A[K][K] = 1;
            b[K] = el.i;
          } else {
            const r = mode.method === "be" ? el.l / mode.h : (2 * el.l) / mode.h;
            vrow(el.a, el.b, K);
            A[K][K] -= r;
            b[K] = mode.method === "be" ? -r * el.i : -r * el.i - el.v;
          }
          break;
        }
        case "D": {
          const v0 = vd[el.j];
          const [id, gd] = diodeIG(el.m, v0, TRAN_DEFAULTS.gmin);
          G(el.a, el.c, gd);
          J(el.a, el.c, id - gd * v0);
          break;
        }
        case "Q": {
          // Norton companion of the terminal linearisation, as in sim/dc.ts.
          const { lin, v0 } = qLin(el, sq);
          for (let k = 0; k < 3; k++) {
            const r = row(el.nodes[k]);
            if (r < 0) continue;
            let ieq = lin.i[k];
            for (let l = 0; l < 3; l++) {
              const g = lin.g[k][l];
              ieq -= g * v0[l];
              const c = row(el.nodes[l]);
              if (c >= 0) A[r][c] += g;
            }
            b[r] -= ieq;
          }
          break;
        }
      }
    }
  };

  /** Solves one time point. `x0` is the starting guess; its junction voltages are the first linearisation point. */
  const solvePoint = (mode: Mode, t: number, side: Side, x0: Float64Array): Run => {
    let x: Float64Array = Float64Array.from(x0);
    let vd = Float64Array.from(diodes, (d) => V(x, d.a) - V(x, d.c));
    let sq = qState(x);
    const mkey = `${mode.kind === "ic" ? "ic" : `${mode.method}:${mode.h}`}|${swVersion}`;
    for (let it = 1; it <= maxNewton; it++) {
      st.newtonIterations++;
      assemble(mode, t, side, vd, sq);
      let lu: Lu;
      if (linear && cache && cache.key === mkey) lu = cache.lu;
      else {
        st.factorizations++;
        const f = luFactor(A);
        if (!("M" in f)) return { ok: false, reason: "singular", row: f.row, it };
        lu = f;
        if (linear) cache = { key: mkey, lu };
      }
      const s = luSolve(lu, b);
      if (!s) return { ok: false, reason: "singular", it };
      if (linear) return { ok: true, x: s, it };
      // Junction limiting, as in the DC solver: the next linearisation point is the pnjlim-limited junction voltage.
      let limited = false;
      const next = new Float64Array(diodes.length);
      for (const d of diodes) {
        const raw = V(s, d.a) - V(s, d.c);
        next[d.j] = pnjlim(raw, vd[d.j], nvt(d.m), vcrit(d.m));
        if (next[d.j] !== raw) limited = true;
      }
      vd = next;
      if (qs.length) {
        const raw = qState(s);
        const nq2 = Float64Array.from(raw);
        const set = (i: number, v: number) => {
          if (Math.abs(v - raw[i]) > 1e-12 * (1 + Math.abs(raw[i]))) {
            nq2[i] = v;
            limited = true;
          }
        };
        for (const el of qs) {
          if (el.bjt) {
            const vc = junctionVcrit(el.bjt.is, el.bjt.vt);
            set(el.q, pnjlim(raw[el.q], sq[el.q], el.bjt.vt, vc));
            set(el.q + 1, pnjlim(raw[el.q + 1], sq[el.q + 1], el.bjt.vt, vc));
          } else {
            const l = mosLimit(el.mos!, raw[el.q], raw[el.q + 1], sq[el.q], sq[el.q + 1]);
            set(el.q, l.vgs);
            set(el.q + 1, l.vds);
          }
        }
        sq = nq2;
      }
      let conv = !limited && it > 1;
      if (conv)
        for (let i = 0; i < size && conv; i++) {
          const tol = TRAN_DEFAULTS.reltol * Math.max(Math.abs(s[i]), Math.abs(x[i])) + (i < nn ? TRAN_DEFAULTS.vntol : TRAN_DEFAULTS.abstol);
          if (!(Math.abs(s[i] - x[i]) <= tol)) conv = false;
        }
      x = s;
      if (conv) return { ok: true, x, it };
    }
    return { ok: false, reason: "noconv", it: maxNewton };
  };

  const takeStates = (x: Float64Array, all: boolean) => {
    for (const c of caps) {
      if (all) c.v = V(x, c.a) - V(x, c.b);
      c.i = x[nn + c.k];
    }
    for (const l of inds) {
      if (all) l.i = x[nn + l.k];
      l.v = V(x, l.a) - V(x, l.b);
    }
  };

  /** Re-solves the algebraic variables after a discontinuity (or at t = 0⁺). */
  let hugeWarned = false;
  /** An implausible node voltage means the jump was impulsive even though the matrix was solvable. */
  const huge = (xs: Float64Array, t: number) => {
    let big = false;
    for (let i = 0; i < nn; i++) if (Math.abs(xs[i]) > TRAN_DEFAULTS.hugeVolts) big = true;
    if (big && !hugeWarned) {
      hugeWarned = true;
      warn(
        "W-TRAN-HUGEV",
        `At ${fmtT(t)} a node voltage exceeds ${TRAN_DEFAULTS.hugeVolts.toExponential(0)} V: an ideal inductor's current was interrupted, or a current source has no path, so only the 1e-12 S numerical shunt carries the current. A real circuit would arc or break down; add a flyback diode or a resistor across the inductor.`,
      );
    }
    return big;
  };
  const consistent = (t: number, guess: Float64Array): { ok: true; x: Float64Array; impulsive: boolean } | { ok: false; run: Run } => {
    st.discontinuities++;
    const r = solvePoint({ kind: "ic" }, t, "right", guess);
    if (r.ok) {
      takeStates(r.x, false);
      return { ok: true, x: r.x, impulsive: huge(r.x, t) };
    }
    // Impulsive: an ideal source or a closed switch fixes a capacitor's voltage (or a current source / open switch an
    // inductor's current) differently from its state. One tiny BE step lets the state jump.
    const h = tStep * TRAN_DEFAULTS.impulseStepFactor;
    const r2 = solvePoint({ kind: "step", h, method: "be" }, t, "right", guess);
    if (!r2.ok) return { ok: false, run: r2 };
    takeStates(r2.x, true);
    warn("W-TRAN-IMPULSE", `At ${fmtT(t)} a capacitor voltage or inductor current is forced to change instantly (an ideal source or switch acts on it directly). The jump is taken over a ${fmtT(h)} backward-Euler step; real circuits limit this impulse with wiring resistance.`);
    return { ok: true, x: r2.x, impulsive: true };
  };

  const failRun = (run: Run, t: number) => {
    if (run.ok) return;
    if (run.reason === "singular") {
      const r = run.row;
      const what = r === undefined ? "" : r < nn ? ` (pivot for node ${names[r + 1]} vanished)` : ` (pivot for the current of ${refOf(els.find((e) => "k" in e && nn + e.k === r)?.owner ?? "") || "a branch"} vanished)`;
      err("E-TRAN-SINGULAR", `The circuit matrix is singular at t = ${fmtT(t)}${what}. Look for a loop of ideal voltage sources and closed switches, or an inductor driven only by a current source.`, [], undefined);
    } else
      err(
        "E-TRAN-NOCONV",
        `Newton–Raphson did not converge at t = ${fmtT(t)} even with the step reduced to ${fmtT(tStep * TRAN_DEFAULTS.minStepFactor)}. The traces stop there; they are not extrapolated.`,
        [...diodes.map((d) => d.owner), ...qs.map((q) => q.owner)],
      );
  };

  // 7. Initial state.
  let x: Float64Array = new Float64Array(size);
  if (initial === "op") {
    const opDoc: CircuitDoc = {
      ...doc,
      parts: doc.parts.map((p): Part => {
        const w = waves[p.ref];
        if (!w || w.kind === "dc") return p;
        const key0 = p.kind === "vsource" ? "voltage" : "current";
        return { ...p, params: { ...p.params, [key0]: waveformAt(w, 0, numParam(p, key0), "left", eps) } };
      }),
    };
    const dc = solveDc(opDoc);
    if (!dc.ok) {
      err("E-TRAN-OP", `The DC operating point at t = 0 could not be found, so the transient cannot start from it. Fix the problem below, or start from "zero" or user initial conditions ("uic") instead.`);
      diags.push(...dc.diagnostics);
      return empty();
    }
    for (const d of dc.diagnostics) if (d.code === "W-FLOAT") diags.push({ ...d, message: `${d.message} The transient starts these nets at 0 V.` });
    for (const nr of dc.nodes) {
      const node = netIndex.get(nr.key);
      if (node !== undefined && node > 0) x[node - 1] = nr.v ?? 0;
    }
    for (const c of caps) c.v = dc.parts.find((p) => p.id === c.owner)?.v ?? 0;
    for (const l of inds) l.i = dc.parts.find((p) => p.id === l.owner)?.i ?? 0;
    // Internal diode nodes: start at the anode net voltage.
    for (const p of doc.parts)
      if ((p.kind === "led" || p.kind === "diode") && (diodeModelOf(p)?.rs ?? 0) > 0) {
        const d = diodes.find((e) => e.owner === p.id)!;
        x[d.a - 1] = V(x, pinNode(p.id, "anode"));
      }
  } else if (initial === "uic") {
    const ic = config.ic ?? {};
    for (const c of caps) c.v = ic[refOf(c.owner)] ?? 0;
    for (const l of inds) l.i = ic[refOf(l.owner)] ?? 0;
  }
  let ei = 0;
  const applyEvents = (t: number): boolean => {
    let changed = false;
    while (ei < events.length && events[ei].t <= t + eps) {
      const e = events[ei++];
      if (e.el.closed !== e.closed) {
        e.el.closed = e.closed;
        changed = true;
      }
    }
    if (changed) swVersion++;
    return changed;
  };
  applyEvents(0);
  const c0 = consistent(0, x);
  if (!c0.ok) {
    failRun(c0.run, 0);
    return empty();
  }
  x = c0.x;
  let startup = c0.impulsive ? 2 : 1;

  const record = (t: number, xs: Float64Array) => {
    time[rec] = t;
    for (let i = 0; i < recNets.length; i++) vTr[i][rec] = V(xs, recNets[i].node);
    for (let i = 0; i < recParts.length; i++) iTr[i][rec] = recParts[i].f(xs, t);
    rec++;
  };
  record(0, x);

  // 8. Time loop.
  const hMin = tStep * TRAN_DEFAULTS.minStepFactor;
  let t = 0;
  let h = tStep;
  let oi = 1;
  let bi = 0;
  let failedAt: number | null = null;
  let cancelled = false;
  let lastPct = 0;
  const progress = opts.onProgress;
  let sinceCheck = 0;
  let lastH = tStep;
  if (opts.signal?.aborted) cancelled = true;

  while (!cancelled && oi < nOut) {
    if (++sinceCheck >= 16) {
      sinceCheck = 0;
      if (opts.signal?.aborted) {
        cancelled = true;
        break;
      }
    }
    const tOut = grid[oi];
    const tBp = bi < bps.length ? bps[bi] : Infinity;
    const stop = Math.min(tOut, tBp);
    let target = t + h;
    if (target >= stop - eps) target = stop;
    let hh = target - t;
    // Steps that differ from the previous one only by rounding reuse its value (and so its LU factorisation).
    if (Math.abs(hh - lastH) <= 1e-9 * hh) hh = lastH;
    else lastH = hh;
    const mth = startup > 0 || method === "be" ? "be" : "trap";
    const run = solvePoint({ kind: "step", h: hh, method: mth }, target, "left", x);
    if (!run.ok) {
      if (run.reason === "singular" || hh / 2 < hMin) {
        failRun(run, target);
        failedAt = t;
        break;
      }
      st.rejected++;
      h = hh / 2;
      continue;
    }
    st.steps++;
    if (mth === "be") st.startupSteps++;
    st.minStep = Math.min(st.minStep, hh);
    st.maxStep = Math.max(st.maxStep, hh);
    x = run.x;
    takeStates(x, true);
    t = target;
    if (startup > 0) startup--;
    if (h < tStep) h = Math.min(tStep, h * 2);
    if (t === tBp) {
      st.breakpoints++;
      hitBps.push(t);
      bi++;
      let jump = applyEvents(t);
      for (const el of [...vsrcs, ...isrcs]) if (el.wave && srcValue(el, t, "left") !== srcValue(el, t, "right")) jump = true;
      if (jump) {
        const c = consistent(t, x);
        if (!c.ok) {
          failRun(c.run, t);
          failedAt = t;
          break;
        }
        x = c.x;
        startup = c.impulsive ? 2 : 1;
      }
      else startup = Math.max(startup, 1);
    }
    if (t === tOut) {
      record(t, x);
      oi++;
      const pct = Math.floor((rec * 100) / nOut);
      if (progress && pct > lastPct && rec < nOut) {
        lastPct = pct;
        progress(t / tStop);
        if (opts.signal?.aborted) cancelled = true;
      }
    }
  }
  if (cancelled) {
    failedAt = t;
    diags.push({ severity: "warning", code: "W-TRAN-CANCELLED", message: `Cancelled at t = ${fmtT(t)}. The traces end there; the run is incomplete.`, parts: [] });
  }
  const complete = !cancelled && failedAt === null && rec === nOut;
  if (complete) progress?.(1);
  st.points = rec;

  const voltages: Record<string, Float64Array> = {};
  recNets.forEach((n, i) => (voltages[n.name] = rec === nOut ? vTr[i] : vTr[i].slice(0, rec)));
  const currents: Record<string, Float64Array> = {};
  recParts.forEach((p, i) => (currents[p.ref] = rec === nOut ? iTr[i] : iTr[i].slice(0, rec)));
  return {
    origin: ORIGIN,
    key,
    complete,
    cancelled,
    failedAt,
    time: rec === nOut ? time : time.slice(0, rec),
    voltages,
    currents,
    nets: recNets.map((n) => n.name),
    parts: recParts.map((p) => ({ ref: p.ref, kind: p.kind })),
    breakpoints: hitBps,
    diagnostics: diags,
    stats: statsOut(),
    config,
  };
}

// ---------- Consumers ----------

/**
 * One net's voltage (optionally relative to another net) as the shared SampledSignal, for the oscilloscope.
 * Only the uniformly spaced part of the trace is used (a final tStop point off the tStep grid is dropped).
 * Returns null if a net was not recorded or there are no samples.
 */
export function toSampledSignal(result: TranResult, net: string, refNet?: string): SampledSignal | null {
  const tr = traceOf(result, net);
  const rf = refNet === undefined ? null : traceOf(result, refNet);
  if (!tr || (refNet !== undefined && !rf)) return null;
  const dt = result.config.tStep;
  let n = result.time.length;
  if (n > 1 && Math.abs(result.time[n - 1] - (n - 1) * dt) > dt * 1e-6) n--;
  if (n === 0) return null;
  const samples = new Float64Array(n);
  for (let i = 0; i < n; i++) samples[i] = tr[i] - (rf ? rf[i] : 0);
  return { origin: "circuit-simulation", fs: 1 / dt, t0: 0, samples, unit: "V", label: refNet && refNet !== "0" ? `V(${net},${refNet})` : `V(${net})` };
}

function traceOf(result: TranResult, net: string): Float64Array | null {
  if (net === "0") return new Float64Array(result.time.length);
  return result.voltages[net] ?? null;
}

/**
 * RFC 4180 CSV of the result: a header row with units, then one row per output time, CRLF line endings, fields with
 * a comma, quote or line break quoted. Columns: "V(net)", "V(netA,netB)" (difference) or "I(ref)". With no columns,
 * every recorded voltage then every current. Throws a RangeError naming an unknown column.
 */
export function traceCsv(result: TranResult, columns?: ReadonlyArray<string>): string {
  const cols = columns ?? [...result.nets.map((n) => `V(${n})`), ...result.parts.map((p) => `I(${p.ref})`)];
  const series: Array<{ head: string; data: Float64Array }> = [];
  for (const c of cols) {
    const mv = /^V\(([^,()]+)(?:,([^,()]+))?\)$/.exec(c);
    const mi = /^I\(([^()]+)\)$/.exec(c);
    if (mv) {
      const a = traceOf(result, mv[1]);
      const b = mv[2] === undefined ? null : traceOf(result, mv[2]);
      if (!a || (mv[2] !== undefined && !b)) throw new RangeError(`traceCsv: no recorded voltage for ${c}`);
      series.push({ head: `${c} (V)`, data: b ? a.map((v, i) => v - b[i]) : a });
    } else if (mi) {
      const d = result.currents[mi[1]];
      if (!d) throw new RangeError(`traceCsv: no recorded current for ${c}`);
      series.push({ head: `${c} (A)`, data: d });
    } else throw new RangeError(`traceCsv: unknown column "${c}" (use V(net), V(a,b) or I(ref))`);
  }
  const q = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const num = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(12))) : "");
  const lines = [["time (s)", ...series.map((s) => s.head)].map(q).join(",")];
  for (let i = 0; i < result.time.length; i++) lines.push([num(result.time[i]), ...series.map((s) => num(s.data[i]))].join(","));
  return lines.join("\r\n") + "\r\n";
}

// ---------- Formatting ----------

function fmtT(t: number): string {
  const a = Math.abs(t);
  const [s, f] = a >= 1 || a === 0 ? ["", 1] : a >= 1e-3 ? ["m", 1e3] : a >= 1e-6 ? ["µ", 1e6] : a >= 1e-9 ? ["n", 1e9] : ["p", 1e12];
  return `${Number((t * f).toPrecision(4))} ${s}s`;
}
