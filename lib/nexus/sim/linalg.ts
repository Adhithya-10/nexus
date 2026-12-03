// Dense linear algebra for the circuit solver: LU factorisation with partial (row) pivoting.
// Circuits in the editor are small (tens to a few hundred unknowns), so a dense O(n³) factorisation is exact enough
// and fast. The interface is narrow so a sparse solver can replace it later without touching the MNA code.

export type LuResult =
  | { readonly ok: true; readonly x: Float64Array; readonly minPivot: number; readonly scale: number }
  | { readonly ok: false; readonly row: number; readonly minPivot: number; readonly scale: number };

/** Relative pivot threshold below which the system is declared singular. */
export const PIVOT_RTOL = 1e-13;

/** Solves A·x = b. A is row-major n×n and is not modified. */
export function solveDense(A: ReadonlyArray<Float64Array>, b: Float64Array): LuResult {
  const n = b.length;
  const M = A.map((r) => Float64Array.from(r));
  const y = Float64Array.from(b);
  let scale = 0;
  for (const r of M) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(r[j]));
  if (n === 0) return { ok: true, x: new Float64Array(0), minPivot: Infinity, scale };
  if (scale === 0) return { ok: false, row: 0, minPivot: 0, scale };
  let minPivot = Infinity;
  for (let k = 0; k < n; k++) {
    // Partial pivoting: the largest magnitude in column k at or below the diagonal.
    let p = k;
    let best = Math.abs(M[k][k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(M[i][k]);
      if (v > best) {
        best = v;
        p = i;
      }
    }
    minPivot = Math.min(minPivot, best);
    if (best <= PIVOT_RTOL * scale) return { ok: false, row: k, minPivot: best, scale };
    if (p !== k) {
      [M[p], M[k]] = [M[k], M[p]];
      [y[p], y[k]] = [y[k], y[p]];
    }
    const piv = M[k][k];
    for (let i = k + 1; i < n; i++) {
      const f = M[i][k] / piv;
      if (f === 0) continue;
      const Ri = M[i];
      const Rk = M[k];
      for (let j = k; j < n; j++) Ri[j] -= f * Rk[j];
      y[i] -= f * y[k];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    const Ri = M[i];
    for (let j = i + 1; j < n; j++) s -= Ri[j] * x[j];
    x[i] = s / Ri[i];
  }
  for (let i = 0; i < n; i++) if (!Number.isFinite(x[i])) return { ok: false, row: i, minPivot, scale };
  return { ok: true, x, minPivot, scale };
}

/** ‖A·x − b‖∞ */
export function residual(A: ReadonlyArray<Float64Array>, x: Float64Array, b: Float64Array): number {
  let r = 0;
  for (let i = 0; i < b.length; i++) {
    let s = -b[i];
    for (let j = 0; j < x.length; j++) s += A[i][j] * x[j];
    r = Math.max(r, Math.abs(s));
  }
  return r;
}
