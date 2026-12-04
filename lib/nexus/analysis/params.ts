// Addressable circuit parameters for sweeps, tolerance, Monte Carlo, sensitivity and optimisation.
//
// A parameter is either a numeric part parameter by reference designator and key (R1.resistance, Q1.bf), or the
// magnitude of the AC stimulus on a source (which lives in the AC analysis settings, not in the circuit). Values are
// changed only through the editor's own setParam, so every bound the properties panel enforces is enforced here too.

import { setParam } from "../circuit/edit.ts";
import type { CircuitDoc, Part } from "../circuit/model.ts";
import { checkParam, paramOf, specOf, type ParamSpec } from "../circuit/parts.ts";
import type { AcConfig } from "../sim/ac.ts";
import type { AnalysisSetup } from "./metrics.ts";

export type ParamRef =
  | { readonly kind: "part"; readonly ref: string; readonly key: string }
  | { readonly kind: "ac-stimulus"; readonly sourceRef: string; readonly field: "magnitude" };

/** Numeric parameters that may be varied, by part kind (power ratings and model choices are not electrical numbers). */
export const SWEEPABLE_KEYS: Readonly<Record<string, ReadonlyArray<string>>> = {
  resistor: ["resistance"],
  capacitor: ["capacitance"],
  inductor: ["inductance"],
  pot: ["resistance", "position"],
  vsource: ["voltage"],
  isource: ["current"],
  npn: ["bf", "vaf"],
  pnp: ["bf", "vaf"],
  nmos: ["vto", "kp", "lambda"],
  pmos: ["vto", "kp", "lambda"],
};

export type SweepableParam = {
  readonly param: ParamRef;
  /** "R1.resistance", "V1 AC magnitude". */
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  /** The current value. */
  readonly value: number;
  readonly min?: number;
  readonly exclusiveMin?: boolean;
  readonly max?: number;
  readonly partKind: string;
};

/** A stable text id for a parameter: "R1.resistance" or "V1.ac.magnitude". */
export const paramId = (p: ParamRef): string => (p.kind === "part" ? `${p.ref}.${p.key}` : `${p.sourceRef}.ac.${p.field}`);

const partByRef = (doc: CircuitDoc, ref: string): Part | undefined => doc.parts.find((p) => p.ref === ref);

function specFor(part: Part, key: string): ParamSpec | undefined {
  if (!(SWEEPABLE_KEYS[part.kind] ?? []).includes(key)) return undefined;
  const s = specOf(part.kind)?.params.find((x) => x.key === key);
  return s && s.kind === "number" ? s : undefined;
}

/** Every parameter of the circuit (and the AC stimuli of `setup`) that the analyses can vary, with its bounds. */
export function listSweepable(doc: CircuitDoc, setup: AnalysisSetup = {}): SweepableParam[] {
  const out: SweepableParam[] = [];
  for (const p of doc.parts) {
    for (const key of SWEEPABLE_KEYS[p.kind] ?? []) {
      const s = specFor(p, key);
      if (!s) continue;
      out.push({
        param: { kind: "part", ref: p.ref, key },
        id: `${p.ref}.${key}`,
        label: `${p.ref} ${s.label}`,
        unit: s.unit ?? "",
        value: Number(paramOf(p, key)),
        ...(s.min !== undefined ? { min: s.min } : {}),
        ...(s.exclusiveMin ? { exclusiveMin: true } : {}),
        ...(s.max !== undefined ? { max: s.max } : {}),
        partKind: p.kind,
      });
    }
  }
  for (const st of setup.ac?.stimulus ?? []) {
    const src = partByRef(doc, st.sourceRef) ?? doc.parts.find((p) => p.id === st.sourceRef);
    const ref: ParamRef = { kind: "ac-stimulus", sourceRef: st.sourceRef, field: "magnitude" };
    out.push({ param: ref, id: paramId(ref), label: `${src?.ref ?? st.sourceRef} AC magnitude`, unit: src?.kind === "isource" ? "A" : "V", value: st.magnitude, partKind: src?.kind ?? "vsource" });
  }
  return out;
}

export type ParamRead = { readonly ok: true; readonly value: number; readonly unit: string; readonly label: string } | { readonly ok: false; readonly message: string };

/** The current value of a parameter, or why it cannot be addressed. */
export function readParam(doc: CircuitDoc, ref: ParamRef, setup: AnalysisSetup = {}): ParamRead {
  if (!ref || typeof ref !== "object") return { ok: false, message: "Missing parameter reference." };
  if (ref.kind === "part") {
    const part = partByRef(doc, ref.ref);
    if (!part) return { ok: false, message: `No part ${String(ref.ref)} in the circuit.` };
    const s = specFor(part, ref.key);
    if (!s) {
      const keys = SWEEPABLE_KEYS[part.kind] ?? [];
      return { ok: false, message: `${part.ref} has no variable parameter "${String(ref.key)}"${keys.length ? ` (variable: ${keys.join(", ")})` : " (it has no numeric electrical parameters)"}.` };
    }
    const v = Number(paramOf(part, ref.key));
    if (!Number.isFinite(v)) return { ok: false, message: `${part.ref} ${s.label} is not a number.` };
    return { ok: true, value: v, unit: s.unit ?? "", label: `${part.ref} ${s.label}` };
  }
  if (ref.kind === "ac-stimulus") {
    if (ref.field !== "magnitude") return { ok: false, message: `Unknown AC stimulus field "${String(ref.field)}" (only magnitude).` };
    const st = setup.ac?.stimulus.find((s) => s.sourceRef === ref.sourceRef);
    if (!st) return { ok: false, message: `No AC stimulus on ${String(ref.sourceRef)} in the AC analysis settings.` };
    const src = partByRef(doc, ref.sourceRef);
    return { ok: true, value: st.magnitude, unit: src?.kind === "isource" ? "A" : "V", label: `${ref.sourceRef} AC magnitude` };
  }
  return { ok: false, message: `Unknown parameter kind "${String((ref as { kind?: unknown }).kind)}".` };
}

/** null when `value` is allowed for the parameter, else why not (the editor's own bounds). */
export function checkParamValue(doc: CircuitDoc, ref: ParamRef, value: number, setup: AnalysisSetup = {}): string | null {
  const r = readParam(doc, ref, setup);
  if (!r.ok) return r.message;
  if (typeof value !== "number" || !Number.isFinite(value)) return `${r.label} must be a finite number (got ${String(value)}).`;
  if (ref.kind === "part") {
    const s = specFor(partByRef(doc, ref.ref)!, ref.key)!;
    const err = checkParam(s, value);
    return err ? `${ref.ref}: ${err} (got ${value}).` : null;
  }
  if (value === 0) return `${r.label} must not be 0: the transfer function divides by the stimulus.`;
  return null;
}

export type WithParamResult = { readonly ok: true; readonly doc: CircuitDoc; readonly setup: AnalysisSetup } | { readonly ok: false; readonly message: string };

/**
 * The circuit (and analysis settings) with one parameter set to `value`, validated against the parameter's bounds.
 * The input is not modified.
 */
export function withParam(doc: CircuitDoc, ref: ParamRef, value: number, setup: AnalysisSetup = {}): WithParamResult {
  const err = checkParamValue(doc, ref, value, setup);
  if (err) return { ok: false, message: err };
  if (ref.kind === "part") {
    const part = partByRef(doc, ref.ref)!;
    const r = setParam(doc, part.id, ref.key, value);
    if (!r.ok) return { ok: false, message: `${ref.ref}: ${r.message ?? "rejected"}` };
    return { ok: true, doc: r.doc, setup };
  }
  const ac = setup.ac as AcConfig;
  return { ok: true, doc, setup: { ...setup, ac: { ...ac, stimulus: ac.stimulus.map((s) => (s.sourceRef === ref.sourceRef ? { ...s, magnitude: value } : s)) } } };
}

/** Applies several parameter values in order; stops at the first invalid one. */
export function withParams(doc: CircuitDoc, assignments: ReadonlyArray<readonly [ParamRef, number]>, setup: AnalysisSetup = {}): WithParamResult {
  let d = doc;
  let s = setup;
  for (const [ref, v] of assignments) {
    const r = withParam(d, ref, v, s);
    if (!r.ok) return r;
    d = r.doc;
    s = r.setup;
  }
  return { ok: true, doc: d, setup: s };
}
