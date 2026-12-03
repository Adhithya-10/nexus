// DC circuit relations, SI in and out. Ideal components unless stated. Pure functions: no React, no DOM.
// Functions return NaN (never throw) for inputs that have no physical answer; callers validate first with the
// `check*` helpers and show the reason.

export type Check = { readonly ok: true } | { readonly ok: false; readonly error: string };
const OK: Check = { ok: true };
const fail = (error: string): Check => ({ ok: false, error });

export function checkFinite(name: string, v: number): Check {
  return Number.isFinite(v) ? OK : fail(`${name} must be a number`);
}
export function checkPositive(name: string, v: number): Check {
  if (!Number.isFinite(v)) return fail(`${name} must be a number`);
  return v > 0 ? OK : fail(`${name} must be greater than zero`);
}
export function checkNonNegative(name: string, v: number): Check {
  if (!Number.isFinite(v)) return fail(`${name} must be a number`);
  return v >= 0 ? OK : fail(`${name} cannot be negative`);
}
/** First failing check, or OK. */
export function all(...checks: Check[]): Check {
  return checks.find((c) => !c.ok) ?? OK;
}

// ---------- Ohm's law and power ----------

/** I = V / R */
export const currentFrom = (v: number, r: number): number => (r === 0 ? Number.NaN : v / r);
/** V = I · R */
export const voltageFrom = (i: number, r: number): number => i * r;
/** R = V / I */
export const resistanceFrom = (v: number, i: number): number => (i === 0 ? Number.NaN : v / i);

export type OhmKnown = "VI" | "VR" | "IR" | "PV" | "PI" | "PR";

/** Solves V, I, R and P from any two of them (resistive load, DC). */
export function solveOhm(known: OhmKnown, a: number, b: number): { v: number; i: number; r: number; p: number } {
  let v = Number.NaN, i = Number.NaN, r = Number.NaN;
  switch (known) {
    case "VI": v = a; i = b; r = i === 0 ? Number.NaN : v / i; break;
    case "VR": v = a; r = b; i = r === 0 ? Number.NaN : v / r; break;
    case "IR": i = a; r = b; v = i * r; break;
    case "PV": { const p = a; v = b; i = v === 0 ? Number.NaN : p / v; r = i === 0 ? Number.NaN : v / i; break; }
    case "PI": { const p = a; i = b; v = i === 0 ? Number.NaN : p / i; r = i === 0 ? Number.NaN : p / (i * i); break; }
    case "PR": { const p = a; r = b; i = r <= 0 || p < 0 ? Number.NaN : Math.sqrt(p / r); v = i * r; break; }
  }
  return { v, i, r, p: v * i };
}

/** P = V · I */
export const power = (v: number, i: number): number => v * i;
/** P = I² · R */
export const powerIR = (i: number, r: number): number => i * i * r;
/** P = V² / R */
export const powerVR = (v: number, r: number): number => (r === 0 ? Number.NaN : (v * v) / r);

// ---------- Combinations ----------

/** Rs = R1 + R2 + … */
export const seriesResistance = (rs: ReadonlyArray<number>): number => (rs.length === 0 ? Number.NaN : rs.reduce((s, r) => s + r, 0));

/**
 * 1/Rp = Σ 1/Ri. A zero-ohm branch shorts the combination (Rp = 0). Negative values are rejected (NaN).
 */
export function parallelResistance(rs: ReadonlyArray<number>): number {
  if (rs.length === 0 || rs.some((r) => !(r >= 0))) return Number.NaN;
  if (rs.some((r) => r === 0)) return 0;
  return 1 / rs.reduce((s, r) => s + 1 / r, 0);
}

/** Capacitors in series combine like resistors in parallel. */
export function seriesCapacitance(cs: ReadonlyArray<number>): number {
  if (cs.length === 0 || cs.some((c) => !(c > 0))) return Number.NaN;
  return 1 / cs.reduce((s, c) => s + 1 / c, 0);
}
/** Capacitors in parallel add. */
export const parallelCapacitance = (cs: ReadonlyArray<number>): number =>
  cs.length === 0 || cs.some((c) => !(c >= 0)) ? Number.NaN : cs.reduce((s, c) => s + c, 0);

/** Inductors (no mutual coupling) combine like resistors. */
export const seriesInductance = seriesResistance;
export const parallelInductance = parallelResistance;

// ---------- Dividers ----------

export type DividerResult = { vout: number; ratio: number; i: number; p: number; r2eff: number };

/** Vout = Vin · R2‖RL / (R1 + R2‖RL). RL undefined = unloaded. */
export function voltageDivider(vin: number, r1: number, r2: number, rl?: number): DividerResult {
  const r2eff = rl === undefined ? r2 : parallelResistance([r2, rl]);
  const total = r1 + r2eff;
  if (!(total > 0)) return { vout: Number.NaN, ratio: Number.NaN, i: Number.NaN, p: Number.NaN, r2eff };
  const ratio = r2eff / total;
  const i = vin / total;
  return { vout: vin * ratio, ratio, i, p: vin * i, r2eff };
}

/** Branch currents of parallel resistors fed by a total current: Ik = It · Rp / Rk. */
export function currentDivider(itotal: number, rs: ReadonlyArray<number>): { rp: number; v: number; branches: number[] } {
  const rp = parallelResistance(rs);
  if (!(rp > 0)) return { rp, v: Number.NaN, branches: rs.map(() => Number.NaN) };
  const v = itotal * rp;
  return { rp, v, branches: rs.map((r) => v / r) };
}

// ---------- Kirchhoff ----------

/** Sum of signed voltages around a loop (KVL: should be 0). */
export const loopSum = (vs: ReadonlyArray<number>): number => vs.reduce((s, v) => s + v, 0);
/** Sum of currents into a node, entering positive (KCL: should be 0). */
export const nodeSum = (is: ReadonlyArray<number>): number => is.reduce((s, i) => s + i, 0);

/**
 * Solves a dense linear system A·x = b by Gaussian elimination with partial pivoting. Returns null when singular.
 * The seed of the future nodal-analysis (MNA) engine; used by the Kirchhoff lesson's two-loop solver.
 */
export function solveLinear(A: ReadonlyArray<ReadonlyArray<number>>, b: ReadonlyArray<number>): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-15) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

// ---------- Semiconductors ----------

/** Thermal voltage kT/q at temperature T (K). 25.85 mV at 300 K. */
export const thermalVoltage = (tKelvin = 300): number => (1.380649e-23 * tKelvin) / 1.602176634e-19;

/** Shockley diode equation: I = Is · (exp(V / (n·Vt)) − 1). Educational model; ignores series resistance and breakdown. */
export const shockley = (v: number, is = 1e-12, n = 1.8, vt = thermalVoltage()): number => is * Math.expm1(v / (n * vt));

/** Series resistor for an LED: R = (Vs − Vf) / If. NaN when Vs ≤ Vf or If ≤ 0. */
export function ledSeriesResistor(vs: number, vf: number, iF: number): number {
  if (!(iF > 0) || !(vs > vf)) return Number.NaN;
  return (vs - vf) / iF;
}

// ---------- Standard values ----------

export const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2] as const;
export const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1] as const;

/** The smallest value in a series at or above r (safe for current limiting). */
export function seriesAtOrAbove(r: number, series: ReadonlyArray<number> = E12): number {
  if (!(r > 0) || !Number.isFinite(r)) return Number.NaN;
  const tol = 1e-9;
  let exp = Math.floor(Math.log10(r));
  let mant = r / 10 ** exp;
  if (mant >= 10 * (1 - tol)) { exp += 1; mant = r / 10 ** exp; }
  if (mant < 1 - tol) { exp -= 1; mant = r / 10 ** exp; }
  const step = series.find((e) => e >= mant * (1 - tol));
  return Number((step === undefined ? 10 ** (exp + 1) : step * 10 ** exp).toPrecision(3));
}

/** The nearest value in a series (log distance). */
export function seriesNearest(r: number, series: ReadonlyArray<number> = E12): number {
  if (!(r > 0) || !Number.isFinite(r)) return Number.NaN;
  const exp = Math.floor(Math.log10(r));
  const cands = [...series.map((e) => e * 10 ** (exp - 1)), ...series.map((e) => e * 10 ** exp), 10 ** (exp + 1)];
  let best = cands[0];
  for (const c of cands) if (Math.abs(Math.log(c / r)) < Math.abs(Math.log(best / r))) best = c;
  return Number(best.toPrecision(3));
}
