// Output metrics: one number per run, computed from the real solvers (solveDc, solveAc, solveTransient).
//
// A metric never invents a value. When the solver fails the result is { ok: false, failure: "solver" } with the
// solver's own error message; when the solve succeeds but the quantity does not exist (no −3 dB crossing inside the
// sweep, a maximum at the sweep edge, a floating node) it is { ok: false, failure: "metric" } with the reason; a metric
// that cannot be computed with the given settings (no AC analysis configured) is failure "config".
//
// Definitions:
//   dc-voltage     V(net) − V(refNet) from the DC operating point (refNet defaults to ground "0"), V.
//   dc-current     current through the part from its first to its second terminal (DC solver convention), A.
//   dc-power       power absorbed by the part (negative when it delivers), W.
//   ac-mag-db      |H(f)| in dB, H = (V(out) − V(refNet)) / stimulus, from one AC point solve at f. H is defined only
//                  when exactly one source has a non-zero AC stimulus (sim/ac.ts transfer).
//   ac-phase       ∠H(f) in degrees, wrapped to (−180°, 180°], one AC point solve.
//   ac-cutoff      the frequency where |H| is 10·log10(2) ≈ 3.0103 dB (half power) below a reference level:
//                    reference "peak"  (default) the largest |H| sampled in the AC sweep (for a low-pass: its
//                                      low-frequency end; for a band-pass: the sampled maximum),
//                    reference "first" |H| at the first sweep frequency,
//                    reference <number> that level in dB (0 = the ideal unity pass-band, giving the classical
//                                      −3.0103 dB point).
//                  The sweep's crossing (sim/ac.ts findCrossing, edge "first" = lowest frequency, "last" = highest)
//                  is refined (refine, default true) by regula falsi (Illinois) on AC point solves inside the
//                  bracketing sweep interval until |H| is within 1e-10 dB of the level or 10 extra solves, so the
//                  result is limited by the solver, not by the sweep grid. The reference level itself is a sampled
//                  value, so with "peak" or "first" the result depends (weakly) on the sweep's range and density.
//   ac-peak-freq   the frequency of the largest |H| in the sweep, refined by sim/ac.ts findPeak (parabola through
//                  the maximum sample and its neighbours in inverse power vs log f; accuracy set by the grid). A
//                  maximum at either end of the sweep is not a resonance: failure "metric".
//   tran-value     the signal at time t, linearly interpolated between output samples.
//   tran-final     the signal at the last output time (tStop).
//   tran-vpp       max − min of the signal over [from, to] (default: the whole run).
//   tran-rise      10 %–90 % transition time (levels configurable), measured between the first and last samples:
//                  from the first time the signal passes v₀ + lo·(v₁ − v₀) to the first later time it passes
//                  v₀ + hi·(v₁ − v₀) (v₀ = first sample, v₁ = last sample; for a falling signal this is the fall
//                  time). It assumes the signal has settled by tStop; it is not a rise time of an overshooting
//                  response's peak.

import type { CircuitDoc } from "../circuit/model.ts";
import { bode, findCrossings, findPeak, magnitudeDb, phaseDeg, solveAc, transfer, type AcConfig, type AcResult, type BodeData } from "../sim/ac.ts";
import { solveDc, type DcOptions, type DcResult, type Diagnostic } from "../sim/dc.ts";
import { solveTransient, type TranConfig, type TranResult } from "../sim/transient.ts";

export type AnalysisSetup = {
  readonly dc?: DcOptions;
  /** Needed by the ac-* metrics: the sweep (lin/log for cutoff and peak) and the stimulus. */
  readonly ac?: AcConfig;
  /** Needed by the tran-* metrics. */
  readonly tran?: TranConfig;
};

export type TranSignal = { readonly kind: "v"; readonly net: string; readonly refNet?: string } | { readonly kind: "i"; readonly part: string };

export type Metric =
  | { readonly kind: "dc-voltage"; readonly net: string; readonly refNet?: string }
  | { readonly kind: "dc-current"; readonly part: string }
  | { readonly kind: "dc-power"; readonly part: string }
  | { readonly kind: "ac-mag-db"; readonly out: string; readonly refNet?: string; readonly f: number }
  | { readonly kind: "ac-phase"; readonly out: string; readonly refNet?: string; readonly f: number }
  | { readonly kind: "ac-cutoff"; readonly out: string; readonly refNet?: string; readonly reference?: "peak" | "first" | number; readonly edge?: "first" | "last"; readonly refine?: boolean }
  | { readonly kind: "ac-peak-freq"; readonly out: string; readonly refNet?: string }
  | { readonly kind: "tran-value"; readonly signal: TranSignal; readonly t: number }
  | { readonly kind: "tran-final"; readonly signal: TranSignal }
  | { readonly kind: "tran-vpp"; readonly signal: TranSignal; readonly from?: number; readonly to?: number }
  | { readonly kind: "tran-rise"; readonly signal: TranSignal; readonly lo?: number; readonly hi?: number };

export type MetricKind = Metric["kind"];

export type FailureKind = "solver" | "metric" | "config";

export type MetricValue =
  | { readonly ok: true; readonly value: number; readonly unit: string; readonly note?: string }
  | { readonly ok: false; readonly reason: string; readonly failure: FailureKind };

/** Half power, in dB: 10·log10(2). */
export const HALF_POWER_DB = 10 * Math.log10(2);

const CUTOFF_REFINE_MAX = 10;
const CUTOFF_REFINE_TOL_DB = 1e-10;

// ---------- Labels and units ----------

const sigLabel = (s: TranSignal) => (s.kind === "v" ? (s.refNet && s.refNet !== "0" ? `V(${s.net},${s.refNet})` : `V(${s.net})`) : `I(${s.part})`);
const vLabel = (net: string, refNet?: string) => (refNet && refNet !== "0" ? `${net},${refNet}` : net);
const fLabel = (f: number) => `${Number(f.toPrecision(6))} Hz`;

/** A short label for tables and CSV headers: "V(VOUT)", "fc(VOUT)", "|H(VOUT)| @ 1000 Hz". */
export function metricLabel(m: Metric): string {
  switch (m.kind) {
    case "dc-voltage":
      return `V(${vLabel(m.net, m.refNet)})`;
    case "dc-current":
      return `I(${m.part})`;
    case "dc-power":
      return `P(${m.part})`;
    case "ac-mag-db":
      return `|H(${vLabel(m.out, m.refNet)})| @ ${fLabel(m.f)}`;
    case "ac-phase":
      return `phase H(${vLabel(m.out, m.refNet)}) @ ${fLabel(m.f)}`;
    case "ac-cutoff":
      return `f-3dB(${vLabel(m.out, m.refNet)})`;
    case "ac-peak-freq":
      return `f_peak(${vLabel(m.out, m.refNet)})`;
    case "tran-value":
      return `${sigLabel(m.signal)} @ ${Number(m.t.toPrecision(6))} s`;
    case "tran-final":
      return `${sigLabel(m.signal)} final`;
    case "tran-vpp":
      return `Vpp ${sigLabel(m.signal)}`;
    case "tran-rise":
      return `t_rise ${sigLabel(m.signal)}`;
  }
}

export function metricUnit(m: Metric): string {
  switch (m.kind) {
    case "dc-voltage":
      return "V";
    case "dc-current":
      return "A";
    case "dc-power":
      return "W";
    case "ac-mag-db":
      return "dB";
    case "ac-phase":
      return "°";
    case "ac-cutoff":
    case "ac-peak-freq":
      return "Hz";
    case "tran-rise":
      return "s";
    default:
      return m.signal.kind === "v" ? "V" : "A";
  }
}

export const metricAnalysis = (m: Metric): "dc" | "ac" | "tran" => (m.kind.startsWith("dc-") ? "dc" : m.kind.startsWith("ac-") ? "ac" : "tran");

/** null when the metric is well formed for these settings, else why not. */
export function validateMetric(m: Metric, setup: AnalysisSetup): string | null {
  if (!m || typeof m !== "object") return "Missing metric.";
  const known: ReadonlyArray<string> = ["dc-voltage", "dc-current", "dc-power", "ac-mag-db", "ac-phase", "ac-cutoff", "ac-peak-freq", "tran-value", "tran-final", "tran-vpp", "tran-rise"];
  if (!known.includes(m.kind)) return `Unknown metric "${String((m as { kind?: unknown }).kind)}".`;
  const nonEmpty = (s: unknown) => typeof s === "string" && s.length > 0;
  switch (m.kind) {
    case "dc-voltage":
      return nonEmpty(m.net) ? null : "A DC voltage metric needs a net name.";
    case "dc-current":
    case "dc-power":
      return nonEmpty(m.part) ? null : "A DC current or power metric needs a part reference.";
    case "ac-mag-db":
    case "ac-phase":
      if (!setup.ac) return `${metricLabel(m)} needs AC analysis settings (the stimulus).`;
      if (!nonEmpty(m.out)) return "An AC metric needs an output net.";
      return typeof m.f === "number" && Number.isFinite(m.f) && m.f > 0 ? null : `The AC metric frequency must be above 0 Hz (got ${String(m.f)}).`;
    case "ac-cutoff":
    case "ac-peak-freq":
      if (!setup.ac) return `${metricLabel(m)} needs AC analysis settings (sweep and stimulus).`;
      if (!nonEmpty(m.out)) return "An AC metric needs an output net.";
      if (setup.ac.sweep?.kind !== "lin" && setup.ac.sweep?.kind !== "log") return `${metricLabel(m)} needs a lin or log AC sweep, not a single point.`;
      if (m.kind === "ac-cutoff" && m.reference !== undefined && m.reference !== "peak" && m.reference !== "first" && !(typeof m.reference === "number" && Number.isFinite(m.reference)))
        return `Cutoff reference must be "peak", "first" or a level in dB.`;
      return null;
    default: {
      if (!setup.tran) return `${metricLabel(m)} needs transient analysis settings.`;
      const s = m.signal;
      if (!s || (s.kind === "v" ? !nonEmpty(s.net) : s.kind === "i" ? !nonEmpty(s.part) : true)) return "A transient metric needs a signal: a net voltage or a part current.";
      if (m.kind === "tran-value" && !(Number.isFinite(m.t) && m.t >= 0)) return `The time must be 0 or more (got ${String(m.t)}).`;
      if (m.kind === "tran-rise") {
        const lo = m.lo ?? 0.1;
        const hi = m.hi ?? 0.9;
        if (!(lo > 0 && hi < 1 && lo < hi)) return `Rise-time levels must satisfy 0 < lo < hi < 1 (got ${lo}, ${hi}).`;
      }
      if (m.kind === "tran-vpp" && m.from !== undefined && m.to !== undefined && !(m.from < m.to)) return "The Vpp window needs from < to.";
      return null;
    }
  }
}

// ---------- Evaluation ----------

export type EvalOptions = {
  readonly signal?: { readonly aborted: boolean };
  /** Also return the Bode curve of this output from the AC sweep (for overlays). */
  readonly bode?: { readonly out: string; readonly refNet?: string };
};

export type EvalResult = {
  readonly values: ReadonlyArray<MetricValue>;
  /** DC, AC (sweep and point) and transient solves made. */
  readonly solverCalls: number;
  /** Transient output points computed. */
  readonly tranPoints: number;
  readonly bode?: BodeData | null;
};

const errorsOf = (d: ReadonlyArray<Diagnostic>) => {
  const e = d.filter((x) => x.severity === "error").map((x) => x.message);
  return e.length ? e.join(" ") : "The solver did not return a result.";
};

const solverFail = (reason: string): MetricValue => ({ ok: false, reason, failure: "solver" });
const metricFail = (reason: string): MetricValue => ({ ok: false, reason, failure: "metric" });
const configFail = (reason: string): MetricValue => ({ ok: false, reason, failure: "config" });

/** Index of the last element of a sorted array ≤ t (−1 if t is before the first). */
function floorIndex(xs: ArrayLike<number>, t: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  if (hi < 0 || t < xs[0]) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xs[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function interpAt(time: ArrayLike<number>, x: ArrayLike<number>, t: number): number {
  const i = floorIndex(time, t);
  if (i < 0) return x[0];
  if (i >= time.length - 1) return x[time.length - 1];
  const t0 = time[i];
  const t1 = time[i + 1];
  return t1 === t0 ? x[i + 1] : x[i] + ((x[i + 1] - x[i]) * (t - t0)) / (t1 - t0);
}

/** The time `x` first passes `level` at or after index `from` (interpolated), and that index; null if never. */
function crossingTime(time: ArrayLike<number>, x: ArrayLike<number>, level: number, rising: boolean, from: number): { t: number; i: number } | null {
  for (let i = Math.max(1, from); i < x.length; i++) {
    const a = x[i - 1] - level;
    const b = x[i] - level;
    const passed = rising ? a < 0 && b >= 0 : a > 0 && b <= 0;
    if (passed) {
      const frac = b === a ? 1 : -a / (b - a);
      return { t: time[i - 1] + frac * (time[i] - time[i - 1]), i };
    }
  }
  return null;
}

/**
 * Evaluates several metrics on one circuit, sharing solves: at most one DC solve, one AC sweep, one transient run, and
 * one AC point solve per distinct frequency (plus the cutoff refinements).
 */
export function evaluateAll(doc: CircuitDoc, metrics: ReadonlyArray<Metric>, setup: AnalysisSetup, opts: EvalOptions = {}): EvalResult {
  let calls = 0;
  let tranPoints = 0;
  let dcR: DcResult | undefined;
  let acR: AcResult | undefined;
  let trR: TranResult | undefined;
  const pointCache = new Map<number, AcResult>();
  const dc = () => {
    if (!dcR) {
      calls++;
      dcR = solveDc(doc, setup.dc);
    }
    return dcR;
  };
  const acSweep = () => {
    if (!acR) {
      calls++;
      acR = solveAc(doc, setup.ac!);
    }
    return acR;
  };
  const acPoint = (f: number) => {
    let r = pointCache.get(f);
    if (!r) {
      calls++;
      r = solveAc(doc, { ...setup.ac!, sweep: { kind: "point", start: f, stop: f, points: 1 } });
      pointCache.set(f, r);
    }
    return r;
  };
  const tran = () => {
    if (!trR) {
      calls++;
      trR = solveTransient(doc, setup.tran!, opts.signal ? { signal: opts.signal } : {});
      tranPoints += trR.time.length;
    }
    return trR;
  };
  /** |H| in dB at f from a point solve, or a failure. */
  const pointDb = (out: string, refNet: string, f: number): number | MetricValue => {
    const r = acPoint(f);
    if (!r.ok) return solverFail(errorsOf(r.diagnostics));
    const h = transfer(r, out, refNet);
    if (!h) return metricFail(transferReason(r, out, refNet));
    return magnitudeDb(h[0]);
  };

  const one = (m: Metric): MetricValue => {
    const bad = validateMetric(m, setup);
    if (bad) return configFail(bad);
    const unit = metricUnit(m);
    switch (m.kind) {
      case "dc-voltage": {
        const r = dc();
        if (!r.ok) return solverFail(errorsOf(r.diagnostics));
        const ref = m.refNet ?? "0";
        const vOf = (net: string): number | string => {
          if (net === "0") return 0;
          const n = r.nodes.find((x) => x.net === net);
          if (!n) return `No net "${net}" in the circuit (nets: ${r.nodes.map((x) => x.net).join(", ")}).`;
          if (n.v === null) return `Net ${net} is floating: its DC voltage is undetermined.`;
          return n.v;
        };
        const a = vOf(m.net);
        const b = vOf(ref);
        if (typeof a === "string") return metricFail(a);
        if (typeof b === "string") return metricFail(b);
        return { ok: true, value: a - b, unit };
      }
      case "dc-current":
      case "dc-power": {
        const r = dc();
        if (!r.ok) return solverFail(errorsOf(r.diagnostics));
        const p = r.parts.find((x) => x.ref === m.part) ?? r.parts.find((x) => x.id === m.part);
        if (!p) return metricFail(`No part ${m.part} in the DC result.`);
        const v = m.kind === "dc-current" ? p.i : p.p;
        if (v === null) return metricFail(`${p.ref}'s ${m.kind === "dc-current" ? "current" : "power"} is undetermined.`);
        return { ok: true, value: v, unit };
      }
      case "ac-mag-db":
      case "ac-phase": {
        const r = acPoint(m.f);
        if (!r.ok) return solverFail(errorsOf(r.diagnostics));
        const h = transfer(r, m.out, m.refNet ?? "0");
        if (!h) return metricFail(transferReason(r, m.out, m.refNet ?? "0"));
        return { ok: true, value: m.kind === "ac-mag-db" ? magnitudeDb(h[0]) : phaseDeg(h[0]), unit };
      }
      case "ac-cutoff":
      case "ac-peak-freq": {
        const r = acSweep();
        if (!r.ok) return solverFail(errorsOf(r.diagnostics));
        const refNet = m.refNet ?? "0";
        const h = transfer(r, m.out, refNet);
        if (!h) return metricFail(transferReason(r, m.out, refNet));
        const f = r.frequencies;
        const db = h.map(magnitudeDb);
        if (m.kind === "ac-peak-freq") {
          const pk = findPeak(f, db);
          if (!pk) return metricFail("No finite |H| in the sweep.");
          if (pk.atEdge) return metricFail(`The largest |H| is at the ${pk.index === 0 ? "start" : "end"} of the sweep (${fLabel(pk.f)}): no resonance peak inside ${fLabel(f[0])}–${fLabel(f[f.length - 1])}.`);
          return { ok: true, value: pk.f, unit, note: `peak ${pk.magDb.toFixed(4)} dB; located from the sweep grid by a parabolic fit` };
        }
        let refDb: number;
        let refText: string;
        if (m.reference === undefined || m.reference === "peak") {
          let k = -1;
          for (let i = 0; i < db.length; i++) if (Number.isFinite(db[i]) && (k < 0 || db[i] > db[k])) k = i;
          if (k < 0) return metricFail("No finite |H| in the sweep.");
          refDb = db[k];
          refText = `the sampled maximum ${refDb.toFixed(6)} dB at ${fLabel(f[k])}`;
        } else if (m.reference === "first") {
          refDb = db[0];
          refText = `|H| at the first sweep point ${fLabel(f[0])}, ${refDb.toFixed(6)} dB`;
        } else {
          refDb = m.reference;
          refText = `the fixed level ${refDb} dB`;
        }
        if (!Number.isFinite(refDb)) return metricFail("The reference level is not finite.");
        const level = refDb - HALF_POWER_DB;
        const xs = findCrossings(f, db, level);
        if (!xs.length) return metricFail(`|H| never crosses ${level.toFixed(4)} dB (${HALF_POWER_DB.toFixed(4)} dB below ${refText}) within the sweep ${fLabel(f[0])}–${fLabel(f[f.length - 1])}.`);
        const fc = m.edge === "last" ? xs[xs.length - 1] : xs[0];
        if (m.refine === false) return { ok: true, value: fc, unit, note: `level ${level.toFixed(6)} dB (half power below ${refText}); interpolated between sweep points` };
        // Bracket: the sweep interval holding fc with a sign change.
        let i = -1;
        for (let k = 0; k + 1 < f.length; k++) if (f[k] <= fc && fc <= f[k + 1] && (db[k] - level) * (db[k + 1] - level) <= 0) i = k;
        if (i < 0) return { ok: true, value: fc, unit, note: `level ${level.toFixed(6)} dB; interpolated (no bracketing interval for refinement)` };
        let a = Math.log10(f[i]);
        let ga = db[i] - level;
        let b = Math.log10(f[i + 1]);
        let gb = db[i + 1] - level;
        let best = { x: Math.log10(fc), g: Infinity };
        let x = Math.log10(fc);
        let side = 0;
        let used = 0;
        for (; used < CUTOFF_REFINE_MAX; used++) {
          const d = pointDb(m.out, refNet, Math.pow(10, x));
          if (typeof d !== "number") return { ok: true, value: Math.pow(10, best.g < Infinity ? best.x : Math.log10(fc)), unit, note: `level ${level.toFixed(6)} dB; refinement stopped (${d.ok ? "" : d.reason}), interpolated value` };
          const g = d - level;
          if (Math.abs(g) < Math.abs(best.g)) best = { x, g };
          if (Math.abs(g) <= CUTOFF_REFINE_TOL_DB || b - a < 1e-14) break;
          if (Math.sign(g) === Math.sign(ga)) {
            a = x;
            ga = g;
            if (side === -1) gb /= 2;
            side = -1;
          } else {
            b = x;
            gb = g;
            if (side === 1) ga /= 2;
            side = 1;
          }
          x = gb === ga ? 0.5 * (a + b) : (a * gb - b * ga) / (gb - ga);
          if (!(x > a && x < b)) x = 0.5 * (a + b);
        }
        return { ok: true, value: Math.pow(10, best.x), unit, note: `level ${level.toFixed(6)} dB (half power below ${refText}); refined by ${Math.min(used + 1, CUTOFF_REFINE_MAX)} AC point solves to |Δ| = ${Math.abs(best.g).toExponential(1)} dB` };
      }
      default: {
        const r = tran();
        if (r.cancelled) return solverFail("The transient run was cancelled.");
        if (!r.complete) return solverFail(r.time.length ? `The transient run stopped at ${r.failedAt ?? "?"} s: ${errorsOf(r.diagnostics)}` : errorsOf(r.diagnostics));
        const s = m.signal;
        let x: ArrayLike<number>;
        if (s.kind === "v") {
          const pick = (net: string): ArrayLike<number> | string => (net === "0" ? new Float64Array(r.time.length) : r.voltages[net] ?? `Net "${net}" was not recorded (recorded: ${Object.keys(r.voltages).join(", ")}).`);
          const a = pick(s.net);
          const b = pick(s.refNet ?? "0");
          if (typeof a === "string") return metricFail(a);
          if (typeof b === "string") return metricFail(b);
          const d = new Float64Array(r.time.length);
          for (let k = 0; k < d.length; k++) d[k] = a[k] - b[k];
          x = d;
        } else {
          const c = r.currents[s.part];
          if (!c) return metricFail(`No current trace for ${s.part}.`);
          x = c;
        }
        const time = r.time;
        const n = time.length;
        if (n === 0) return metricFail("The transient run has no samples.");
        if (m.kind === "tran-value") {
          if (m.t > time[n - 1] * (1 + 1e-12)) return metricFail(`t = ${m.t} s is after the end of the run (${time[n - 1]} s).`);
          return { ok: true, value: interpAt(time, x, m.t), unit };
        }
        if (m.kind === "tran-final") return { ok: true, value: x[n - 1], unit };
        if (m.kind === "tran-vpp") {
          const from = m.from ?? -Infinity;
          const to = m.to ?? Infinity;
          let lo = Infinity;
          let hi = -Infinity;
          for (let k = 0; k < n; k++)
            if (time[k] >= from && time[k] <= to) {
              if (x[k] < lo) lo = x[k];
              if (x[k] > hi) hi = x[k];
            }
          if (lo > hi) return metricFail("No samples in the Vpp window.");
          return { ok: true, value: hi - lo, unit };
        }
        const lo = m.lo ?? 0.1;
        const hi = m.hi ?? 0.9;
        const v0 = x[0];
        const v1 = x[n - 1];
        const span = v1 - v0;
        if (!(Math.abs(span) > 1e-12 * Math.max(1, Math.abs(v0), Math.abs(v1)))) return metricFail("The signal ends where it starts: no transition to time.");
        const rising = span > 0;
        const c1 = crossingTime(time, x, v0 + lo * span, rising, 1);
        const c2 = c1 && crossingTime(time, x, v0 + hi * span, rising, c1.i);
        if (!c1 || !c2) return metricFail(`The signal does not pass both ${Math.round(lo * 100)} % and ${Math.round(hi * 100)} % of its first-to-last change.`);
        return { ok: true, value: c2.t - c1.t, unit: "s", note: `${rising ? "rise" : "fall"} ${Math.round(lo * 100)}–${Math.round(hi * 100)} % between the first (${v0.toPrecision(6)}) and last (${v1.toPrecision(6)}) samples; assumes the signal has settled by tStop` };
      }
    }
  };

  const values = metrics.map((m) => {
    try {
      return one(m);
    } catch (e) {
      return solverFail(`Internal error: ${(e as Error)?.message ?? String(e)}`);
    }
  });
  let bodeOut: BodeData | null | undefined;
  if (opts.bode) {
    if (!setup.ac || (setup.ac.sweep?.kind !== "lin" && setup.ac.sweep?.kind !== "log")) bodeOut = null;
    else {
      const r = acSweep();
      bodeOut = r.ok ? bode(r, opts.bode.out, opts.bode.refNet ?? "0") : null;
    }
  }
  return { values, solverCalls: calls, tranPoints, ...(opts.bode ? { bode: bodeOut ?? null } : {}) };
}

function transferReason(r: AcResult, out: string, refNet: string): string {
  if (!r.ok) return errorsOf(r.diagnostics);
  const live = r.sources.filter((s) => s.magnitude !== 0).length;
  if (live !== 1) return `The transfer function needs exactly one source with a non-zero AC stimulus (found ${live}).`;
  for (const n of [out, refNet]) if (n !== "0" && !r.nets.includes(n)) return `No net "${n}" in the circuit (nets: ${r.nets.join(", ")}).`;
  return `V(${out}) is undetermined (a floating node).`;
}

/** One metric on one circuit. */
export function evaluate(doc: CircuitDoc, metric: Metric, setup: AnalysisSetup = {}, opts: Omit<EvalOptions, "bode"> = {}): MetricValue {
  return evaluateAll(doc, [metric], setup, opts).values[0];
}

/**
 * Solver calls one evaluation of these metrics makes at most (an upper bound used by the resource limits): a DC
 * solve, an AC sweep, one AC point per distinct frequency, the cutoff refinements and a transient run.
 */
export function evalCostBound(metrics: ReadonlyArray<Metric>, withBode = false): { solverCalls: number; tranRuns: number } {
  let dc = false;
  let sweep = withBode;
  let tranRuns = 0;
  const freqs = new Set<number>();
  let refine = 0;
  for (const m of metrics) {
    const a = metricAnalysis(m);
    if (a === "dc") dc = true;
    else if (a === "tran") tranRuns = 1;
    else if (m.kind === "ac-mag-db" || m.kind === "ac-phase") freqs.add(m.f);
    else {
      sweep = true;
      if (m.kind === "ac-cutoff" && m.refine !== false) refine += CUTOFF_REFINE_MAX;
    }
  }
  return { solverCalls: (dc ? 1 : 0) + (sweep ? 1 : 0) + freqs.size + refine + tranRuns, tranRuns };
}

/** Output points of one transient run with these settings (t = 0 included). */
export const tranPointsOf = (tran: TranConfig | undefined): number => (tran && tran.tStep > 0 && tran.tStop > 0 ? Math.floor(tran.tStop / tran.tStep + 1e-9) + 1 : 0);
