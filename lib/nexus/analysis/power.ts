// Power and thermal report (M6) from a DC operating point.
//
//   Per part: absorbed power P (the DC solver's p: positive = absorbing, negative = delivering).
//   supplied  = Σ (−P) over parts delivering power (normally the sources);
//   consumed  = Σ P over parts absorbing it;
//   balance   = Σ P over every part (≈ 0 by Tellegen's theorem), relative balance = balance / max(supplied, consumed).
//   Ratings: a resistor's "power" parameter; a transistor's continuous dissipation pMax from its model's datasheet
//   ratings (lib/nexus/circuit/parts.ts, at 25 °C ambient, not derated here). Other parts have no power rating in NEXUS.
//   status: "over" above the rating, "high" above half of it (the common 50 % derating guideline), else "ok".
//   Thermal: ΔT = P·θ_JA and T = T_ambient + ΔT, ONLY with a θ_JA (°C/W) the user supplies: NEXUS holds no
//   thermal-resistance data. A lumped steady-state estimate, not a thermal simulation.

import type { CircuitDoc } from "../circuit/model.ts";
import { bjtModelOf, mosModelOf, numParam } from "../circuit/parts.ts";
import type { DcResult } from "../sim/dc.ts";

export type ThermalInput = { readonly ref: string; /** °C/W, junction (or body) to ambient. */ readonly thetaJA: number; /** °C; the report's ambient when omitted. */ readonly ambientC?: number };

export type PowerInput = {
  readonly doc: CircuitDoc;
  readonly dc: DcResult;
  readonly thermal?: ReadonlyArray<ThermalInput>;
  /** Default ambient for the thermal estimates, °C (default 25). */
  readonly ambientC?: number;
};

export type Rating = { readonly watts: number; readonly source: string };

export type ThermalEstimate =
  | { readonly ok: true; readonly thetaJA: number; readonly ambientC: number; readonly deltaT: number; readonly tempC: number; readonly label: string }
  | { readonly ok: false; readonly reason: string };

export type PartPower = {
  readonly id: string;
  readonly ref: string;
  readonly kind: string;
  /** Absorbed power, W; null when undetermined. */
  readonly p: number | null;
  readonly role: "delivering" | "absorbing" | "none";
  readonly rating: Rating | null;
  /** p / rating. */
  readonly ratio: number | null;
  readonly status: "ok" | "high" | "over" | "no-rating";
  readonly thermal?: ThermalEstimate;
};

export type PowerReport =
  | {
      readonly ok: true;
      readonly parts: ReadonlyArray<PartPower>;
      readonly supplied: number;
      readonly consumed: number;
      readonly balance: number;
      readonly relativeBalance: number;
      readonly notes: ReadonlyArray<string>;
    }
  | { readonly ok: false; readonly reason: string };

export const THERMAL_LABEL = "Lumped steady-state estimate (T = T_ambient + P·θ_JA), not a thermal simulation.";
export const HIGH_FRACTION = 0.5;
/** Powers below this fraction of the circuit's total are treated as zero when classifying delivering / absorbing. */
const IDLE_REL = 1e-12;

export function ratingOf(doc: CircuitDoc, ref: string): Rating | null {
  const p = doc.parts.find((x) => x.ref === ref);
  if (!p) return null;
  if (p.kind === "resistor") {
    const w = numParam(p, "power");
    return Number.isFinite(w) && w > 0 ? { watts: w, source: `${p.ref} power rating parameter` } : null;
  }
  const m = bjtModelOf(p) ?? mosModelOf(p);
  if (m?.ratings.pMax) return { watts: m.ratings.pMax, source: `${m.label} model rating (total dissipation at 25 °C ambient, not derated)` };
  return null;
}

export function powerReport(input: PowerInput): PowerReport {
  const { doc, dc } = input;
  if (!dc || !dc.ok) return { ok: false, reason: dc ? dc.diagnostics.filter((d) => d.severity === "error").map((d) => d.message).join(" ") || "The DC solve failed." : "No DC result." };
  const ambient = input.ambientC ?? 25;
  if (!Number.isFinite(ambient)) return { ok: false, reason: "The ambient temperature must be a finite number." };
  const thermal = new Map<string, ThermalInput>();
  for (const t of input.thermal ?? []) thermal.set(t.ref, t);
  const scale = dc.parts.reduce((s, x) => s + Math.abs(x.p ?? 0), 0);
  let supplied = 0;
  let consumed = 0;
  let balance = 0;
  const parts: PartPower[] = dc.parts.map((x) => {
    const p = x.p;
    if (p !== null) {
      balance += p;
      if (p > 0) consumed += p;
      else supplied -= p;
    }
    const role: PartPower["role"] = p === null || Math.abs(p) <= IDLE_REL * scale ? "none" : p < 0 ? "delivering" : "absorbing";
    const rating = ratingOf(doc, x.ref);
    const ratio = rating && p !== null ? Math.max(0, p) / rating.watts : null;
    const status: PartPower["status"] = ratio === null ? "no-rating" : ratio > 1 ? "over" : ratio > HIGH_FRACTION ? "high" : "ok";
    const t = thermal.get(x.ref);
    let th: ThermalEstimate | undefined;
    if (t) {
      const amb = t.ambientC ?? ambient;
      if (!(Number.isFinite(t.thetaJA) && t.thetaJA > 0)) th = { ok: false, reason: `θ_JA must be a positive number of °C/W (got ${String(t.thetaJA)}).` };
      else if (!Number.isFinite(amb)) th = { ok: false, reason: "The ambient temperature must be a finite number." };
      else if (p === null) th = { ok: false, reason: `${x.ref}'s power is undetermined.` };
      else {
        const dT = Math.max(0, p) * t.thetaJA;
        th = { ok: true, thetaJA: t.thetaJA, ambientC: amb, deltaT: dT, tempC: amb + dT, label: THERMAL_LABEL };
      }
    }
    return { id: x.id, ref: x.ref, kind: x.kind, p, role, rating, ratio, status, ...(th ? { thermal: th } : {}) };
  });
  const missing = [...thermal.keys()].filter((r) => !dc.parts.some((x) => x.ref === r));
  const notes = [
    "Absorbed power from the DC operating point: positive absorbs, negative delivers.",
    `Ratings: resistor power parameters and transistor model ratings only; "high" means above ${HIGH_FRACTION * 100} % of the rating (a common derating guideline), "over" above 100 %.`,
    ...(thermal.size ? [THERMAL_LABEL + " θ_JA values are the ones you entered; NEXUS has no thermal data of its own."] : []),
    ...(missing.length ? [`No part ${missing.join(", ")} in the result: no thermal estimate for ${missing.length === 1 ? "it" : "them"}.`] : []),
  ];
  const denom = Math.max(supplied, consumed);
  return { ok: true, parts, supplied, consumed, balance, relativeBalance: denom > 0 ? balance / denom : 0, notes };
}
