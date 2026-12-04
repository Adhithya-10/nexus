// Four-valued logic for the digital simulator. Pure TypeScript.
//
//   0  driven LOW
//   1  driven HIGH
//   X  unknown: an input of unknown value, a flip-flop that has not been initialised, an ambiguous clock edge, or
//      any gate whose output the known inputs do not decide
//   Z  high impedance: only a net with no driver (an unconnected input) is Z. Gates never output Z.
//
// Rules (an input that reads Z is treated as X, since an undriven CMOS input has no defined level):
//   NOT / BUF   0 → 1 / 0, 1 → 0 / 1, X or Z → X
//   AND         any input 0 → 0 (a controlling value decides it); else all 1 → 1; else X
//   OR          any input 1 → 1; else all 0 → 0; else X
//   NAND, NOR   NOT of AND, OR (so NAND with any 0 → 1, NOR with any 1 → 0)
//   XOR, XNOR   any X/Z → X (no controlling value); else odd parity → 1 (XNOR: even parity → 1)
// Multi-input XOR is the parity (odd number of 1s), as for the 74HC86 cascaded or a 3-input parity gate.

export type Logic = 0 | 1 | "X" | "Z";

export const LOGIC_VALUES: ReadonlyArray<Logic> = [0, 1, "X", "Z"];

export const isLogic = (v: unknown): v is Logic => v === 0 || v === 1 || v === "X" || v === "Z";

/** How a gate input reads a net value: Z reads as X. */
export const read = (v: Logic): 0 | 1 | "X" => (v === "Z" ? "X" : v);

export function lnot(a: Logic): 0 | 1 | "X" {
  const r = read(a);
  return r === "X" ? "X" : r === 1 ? 0 : 1;
}

export function lbuf(a: Logic): 0 | 1 | "X" {
  return read(a);
}

export function land(ins: ReadonlyArray<Logic>): 0 | 1 | "X" {
  let unknown = false;
  for (const v of ins) {
    const r = read(v);
    if (r === 0) return 0;
    if (r === "X") unknown = true;
  }
  return unknown ? "X" : 1;
}

export function lor(ins: ReadonlyArray<Logic>): 0 | 1 | "X" {
  let unknown = false;
  for (const v of ins) {
    const r = read(v);
    if (r === 1) return 1;
    if (r === "X") unknown = true;
  }
  return unknown ? "X" : 0;
}

export function lxor(ins: ReadonlyArray<Logic>): 0 | 1 | "X" {
  let p = 0;
  for (const v of ins) {
    const r = read(v);
    if (r === "X") return "X";
    p ^= r;
  }
  return p as 0 | 1;
}

export type GateKind = "not" | "buffer" | "and" | "or" | "nand" | "nor" | "xor" | "xnor";

/** Evaluates a combinational gate on its input values. */
export function evalGate(kind: GateKind, ins: ReadonlyArray<Logic>): 0 | 1 | "X" {
  switch (kind) {
    case "not": return lnot(ins[0] ?? "Z");
    case "buffer": return lbuf(ins[0] ?? "Z");
    case "and": return land(ins);
    case "or": return lor(ins);
    case "nand": return lnot(land(ins));
    case "nor": return lnot(lor(ins));
    case "xor": return lxor(ins);
    case "xnor": return lnot(lxor(ins));
  }
}

export const logicText = (v: Logic | undefined): string => (v === undefined ? "—" : String(v));
