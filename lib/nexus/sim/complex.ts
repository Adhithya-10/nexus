// Complex arithmetic and a dense complex LU solver for AC (phasor) analysis.
//
// A complex number is a plain readonly { re, im } record so results serialise to JSON unchanged. The solver mirrors
// linalg.ts: LU factorisation with partial (row) pivoting on |a_ik|, a relative pivot threshold (PIVOT_RTOL × the
// largest |a_ij|) below which the system is declared singular, and a final finiteness check. Matrices are stored as
// separate real and imaginary row arrays so the inner loop stays on Float64Array.

import { PIVOT_RTOL } from "./linalg.ts";

export type Complex = { readonly re: number; readonly im: number };

export const cx = (re: number, im = 0): Complex => ({ re, im });
export const ZERO: Complex = cx(0, 0);
export const ONE: Complex = cx(1, 0);
export const J: Complex = cx(0, 1);

export const cadd = (a: Complex, b: Complex): Complex => cx(a.re + b.re, a.im + b.im);
export const csub = (a: Complex, b: Complex): Complex => cx(a.re - b.re, a.im - b.im);
export const cmul = (a: Complex, b: Complex): Complex => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export const cscale = (a: Complex, k: number): Complex => cx(a.re * k, a.im * k);
export const cneg = (a: Complex): Complex => cx(-a.re, -a.im);
export const cconj = (a: Complex): Complex => cx(a.re, -a.im);

/** a / b with Smith's algorithm (no overflow for large |b|). Division by 0 gives non-finite parts. */
export function cdiv(a: Complex, b: Complex): Complex {
  if (Math.abs(b.re) >= Math.abs(b.im)) {
    if (b.re === 0) return cx(a.re / 0, a.im / 0);
    const r = b.im / b.re;
    const d = b.re + b.im * r;
    return cx((a.re + a.im * r) / d, (a.im - a.re * r) / d);
  }
  const r = b.re / b.im;
  const d = b.re * r + b.im;
  return cx((a.re * r + a.im) / d, (a.im * r - a.re) / d);
}

export const cinv = (a: Complex): Complex => cdiv(ONE, a);
/** |a| */
export const cabs = (a: Complex): number => Math.hypot(a.re, a.im);
/** arg(a) in radians, (−π, π]. */
export const carg = (a: Complex): number => Math.atan2(a.im, a.re);
/** r·e^{jθ} */
export const fromPolar = (r: number, theta: number): Complex => cx(r * Math.cos(theta), r * Math.sin(theta));
export const cIsFinite = (a: Complex): boolean => Number.isFinite(a.re) && Number.isFinite(a.im);
/** |a − b| ≤ max(abs, rel·max(|a|, |b|)) */
export const cclose = (a: Complex, b: Complex, rel = 1e-9, abs = 1e-12): boolean => cabs(csub(a, b)) <= Math.max(abs, rel * Math.max(cabs(a), cabs(b)));
export const cstr = (a: Complex, digits = 6): string => `${a.re.toPrecision(digits)}${a.im < 0 ? "−" : "+"}j${Math.abs(a.im).toPrecision(digits)}`;

// ---------- Dense complex linear systems ----------

/** n×n complex matrix as separate real and imaginary row-major rows. */
export type CMatrix = { readonly re: Float64Array[]; readonly im: Float64Array[] };
export type CVector = { readonly re: Float64Array; readonly im: Float64Array };

export const cmatrix = (n: number): CMatrix => ({
  re: Array.from({ length: n }, () => new Float64Array(n)),
  im: Array.from({ length: n }, () => new Float64Array(n)),
});
export const cvector = (n: number): CVector => ({ re: new Float64Array(n), im: new Float64Array(n) });

/** A[i][j] += z */
export function cstamp(A: CMatrix, i: number, j: number, re: number, im: number) {
  A.re[i][j] += re;
  A.im[i][j] += im;
}

export type CLuResult =
  | { readonly ok: true; readonly x: CVector; readonly minPivot: number; readonly scale: number }
  | { readonly ok: false; readonly row: number; readonly minPivot: number; readonly scale: number };

/** Solves A·x = b for complex A (n×n) and b. A and b are not modified. */
export function solveComplexDense(A: CMatrix, b: CVector): CLuResult {
  const n = b.re.length;
  const Mr = A.re.map((r) => Float64Array.from(r));
  const Mi = A.im.map((r) => Float64Array.from(r));
  const yr = Float64Array.from(b.re);
  const yi = Float64Array.from(b.im);
  let scale = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.hypot(Mr[i][j], Mi[i][j]));
  if (n === 0) return { ok: true, x: cvector(0), minPivot: Infinity, scale };
  if (scale === 0) return { ok: false, row: 0, minPivot: 0, scale };
  let minPivot = Infinity;
  for (let k = 0; k < n; k++) {
    // Partial pivoting: the largest modulus in column k at or below the diagonal.
    let p = k;
    let best = Math.hypot(Mr[k][k], Mi[k][k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.hypot(Mr[i][k], Mi[i][k]);
      if (v > best) {
        best = v;
        p = i;
      }
    }
    minPivot = Math.min(minPivot, best);
    if (best <= PIVOT_RTOL * scale) return { ok: false, row: k, minPivot: best, scale };
    if (p !== k) {
      [Mr[p], Mr[k]] = [Mr[k], Mr[p]];
      [Mi[p], Mi[k]] = [Mi[k], Mi[p]];
      [yr[p], yr[k]] = [yr[k], yr[p]];
      [yi[p], yi[k]] = [yi[k], yi[p]];
    }
    // 1 / pivot
    const pr = Mr[k][k];
    const pi = Mi[k][k];
    const d = pr * pr + pi * pi;
    const ir = pr / d;
    const ii = -pi / d;
    const Rkr = Mr[k];
    const Rki = Mi[k];
    for (let i = k + 1; i < n; i++) {
      const ar = Mr[i][k];
      const ai = Mi[i][k];
      if (ar === 0 && ai === 0) continue;
      // f = a_ik / a_kk
      const fr = ar * ir - ai * ii;
      const fi = ar * ii + ai * ir;
      const Rir = Mr[i];
      const Rii = Mi[i];
      for (let j = k; j < n; j++) {
        const br = Rkr[j];
        const bi = Rki[j];
        Rir[j] -= fr * br - fi * bi;
        Rii[j] -= fr * bi + fi * br;
      }
      const br = yr[k];
      const bi = yi[k];
      yr[i] -= fr * br - fi * bi;
      yi[i] -= fr * bi + fi * br;
    }
  }
  const xr = new Float64Array(n);
  const xi = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sr = yr[i];
    let si = yi[i];
    const Rr = Mr[i];
    const Ri = Mi[i];
    for (let j = i + 1; j < n; j++) {
      sr -= Rr[j] * xr[j] - Ri[j] * xi[j];
      si -= Rr[j] * xi[j] + Ri[j] * xr[j];
    }
    const q = cdiv(cx(sr, si), cx(Rr[i], Ri[i]));
    xr[i] = q.re;
    xi[i] = q.im;
  }
  for (let i = 0; i < n; i++) if (!Number.isFinite(xr[i]) || !Number.isFinite(xi[i])) return { ok: false, row: i, minPivot, scale };
  return { ok: true, x: { re: xr, im: xi }, minPivot, scale };
}

/** ‖A·x − b‖∞ (modulus of each row's residual). */
export function complexResidual(A: CMatrix, x: CVector, b: CVector): number {
  let r = 0;
  const n = b.re.length;
  for (let i = 0; i < n; i++) {
    let sr = -b.re[i];
    let si = -b.im[i];
    for (let j = 0; j < n; j++) {
      sr += A.re[i][j] * x.re[j] - A.im[i][j] * x.im[j];
      si += A.re[i][j] * x.im[j] + A.im[i][j] * x.re[j];
    }
    r = Math.max(r, Math.hypot(sr, si));
  }
  return r;
}
