import { test } from "node:test";
import assert from "node:assert/strict";

import { solveTwoLoop, twoLoopSystem } from "../learn/kirchhoff.ts";

const close = (a: number, b: number, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test("two-loop example matches the hand solution", () => {
  // Node method by hand: (10 − VA)/1k + (5 − VA)/1k = VA/2k → 15 = 2.5·VA → VA = 6 V.
  // I1 = (10 − 6)/1k = 4 mA, I3 = (5 − 6)/1k = −1 mA, I2 = 6/2k = 3 mA.
  const s = solveTwoLoop({ v1: 10, v2: 5, r1: 1000, r2: 2000, r3: 1000 });
  assert.ok(s);
  close(s.i1, 4e-3);
  close(s.i2, 3e-3);
  close(s.i3, -1e-3);
  close(s.va, 6);
});

test("KVL sums ≈ 0 and KCL ≈ 0 for many networks", () => {
  for (const [v1, v2, r1, r2, r3] of [
    [10, 5, 1000, 2000, 1000],
    [12, 9, 470, 1000, 220],
    [5, 0, 100, 330, 680],
    [3.3, 24, 10e3, 4.7e3, 1e3],
  ]) {
    const s = solveTwoLoop({ v1, v2, r1, r2, r3 })!;
    close(s.kvl1, 0, 1e-9);
    close(s.kvl2, 0, 1e-9);
    close(s.kcl, 0, 1e-12);
    // Energy balance: the sources deliver what the resistors dissipate.
    close(s.p1 + s.p2, s.pr, 1e-9);
    // Node voltage agrees with Millman's theorem.
    const va = (v1 / r1 + v2 / r3) / (1 / r1 + 1 / r2 + 1 / r3);
    close(s.va, va, 1e-9);
  }
});

test("matrix form and invalid input", () => {
  const { A, b } = twoLoopSystem({ v1: 10, v2: 5, r1: 1000, r2: 2000, r3: 1000 });
  assert.deepEqual(A, [[1000, 2000, 0], [0, 2000, 1000], [1, -1, 1]]);
  assert.deepEqual(b, [10, 5, 0]);
  assert.equal(solveTwoLoop({ v1: 10, v2: 5, r1: 0, r2: 2000, r3: 1000 }), null);
  assert.equal(solveTwoLoop({ v1: Number.NaN, v2: 5, r1: 1, r2: 1, r3: 1 }), null);
});
