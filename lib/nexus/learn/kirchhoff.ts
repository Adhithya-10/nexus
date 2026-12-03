// The Kirchhoff lesson's two-loop network, solved with the branch-current method (KCL + two KVL equations) by
// lib/nexus/circuit solveLinear. Pure TypeScript, no React, no DOM.
//
//        R1        A        R3
//   +---/\/\/---- o ----/\/\/---+
//   |             |             |
//  (+) V1         R2           (+) V2
//   |             |             |
//   +------------ o ------------+   (ground, 0 V)
//
// Branch currents, conventional direction, defined as:
//   I1 flows through R1 from V1's + terminal INTO node A;
//   I3 flows through R3 from V2's + terminal INTO node A;
//   I2 flows through R2 OUT of node A down to ground.
// A negative result means the current actually flows the other way.

import { loopSum, nodeSum, solveLinear } from "../circuit.ts";

export type TwoLoopInput = { readonly v1: number; readonly v2: number; readonly r1: number; readonly r2: number; readonly r3: number };

export type LoopTerm = { readonly label: string; readonly v: number };

export type TwoLoopSolution = {
  readonly i1: number;
  readonly i2: number;
  readonly i3: number;
  /** Node A voltage above ground, V. */
  readonly va: number;
  /** Left loop (V1, R1, R2), traversed clockwise: rises positive, drops negative. */
  readonly loop1: ReadonlyArray<LoopTerm>;
  /** Right loop (V2, R3, R2), traversed counter-clockwise: rises positive, drops negative. */
  readonly loop2: ReadonlyArray<LoopTerm>;
  readonly kvl1: number;
  readonly kvl2: number;
  /** Currents into node A (I1 + I3 − I2): should be 0. */
  readonly kcl: number;
  /** Power delivered by each source (negative = the source is absorbing power, being charged). */
  readonly p1: number;
  readonly p2: number;
  /** Power dissipated in the resistors. */
  readonly pr: number;
};

/** The matrix form the lesson shows: rows are KVL left, KVL right, KCL at A; unknowns [I1, I2, I3]. */
export function twoLoopSystem({ v1, v2, r1, r2, r3 }: TwoLoopInput): { A: number[][]; b: number[] } {
  return {
    A: [
      [r1, r2, 0],
      [0, r2, r3],
      [1, -1, 1],
    ],
    b: [v1, v2, 0],
  };
}

export function solveTwoLoop(input: TwoLoopInput): TwoLoopSolution | null {
  const { v1, v2, r1, r2, r3 } = input;
  if (!(r1 > 0 && r2 > 0 && r3 > 0) || !Number.isFinite(v1) || !Number.isFinite(v2)) return null;
  const { A, b } = twoLoopSystem(input);
  const x = solveLinear(A, b);
  if (!x) return null;
  const [i1, i2, i3] = x;
  const loop1: LoopTerm[] = [
    { label: "+V1", v: v1 },
    { label: "−I1·R1", v: -i1 * r1 },
    { label: "−I2·R2", v: -i2 * r2 },
  ];
  const loop2: LoopTerm[] = [
    { label: "+V2", v: v2 },
    { label: "−I3·R3", v: -i3 * r3 },
    { label: "−I2·R2", v: -i2 * r2 },
  ];
  return {
    i1,
    i2,
    i3,
    va: i2 * r2,
    loop1,
    loop2,
    kvl1: loopSum(loop1.map((t) => t.v)),
    kvl2: loopSum(loop2.map((t) => t.v)),
    kcl: nodeSum([i1, i3, -i2]),
    p1: v1 * i1,
    p2: v2 * i3,
    pr: i1 * i1 * r1 + i2 * i2 * r2 + i3 * i3 * r3,
  };
}
