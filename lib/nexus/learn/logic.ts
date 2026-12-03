// Combinational logic for the logic-gates lesson: gate evaluation, truth tables, Boolean expressions and real input
// thresholds. Pure TypeScript, no React, no DOM.

export type Bit = 0 | 1;
export type GateId = "and" | "or" | "not" | "nand" | "nor" | "xor" | "xnor";

export type GateDef = {
  readonly id: GateId;
  readonly name: string;
  readonly inputs: 1 | 2;
  /** Boolean expression with A, B and Y. */
  readonly expression: string;
  /** In words. */
  readonly rule: string;
};

export const GATES: ReadonlyArray<GateDef> = [
  { id: "and", name: "AND", inputs: 2, expression: "Y = A · B", rule: "HIGH only when every input is HIGH." },
  { id: "or", name: "OR", inputs: 2, expression: "Y = A + B", rule: "HIGH when at least one input is HIGH." },
  { id: "not", name: "NOT", inputs: 1, expression: "Y = Ā", rule: "The output is the opposite of the input." },
  { id: "nand", name: "NAND", inputs: 2, expression: "Y = ¬(A · B)", rule: "LOW only when every input is HIGH." },
  { id: "nor", name: "NOR", inputs: 2, expression: "Y = ¬(A + B)", rule: "HIGH only when every input is LOW." },
  { id: "xor", name: "XOR", inputs: 2, expression: "Y = A ⊕ B", rule: "HIGH when the inputs differ." },
  { id: "xnor", name: "XNOR", inputs: 2, expression: "Y = ¬(A ⊕ B)", rule: "HIGH when the inputs are equal." },
];

export const gateById = (id: GateId): GateDef => GATES.find((g) => g.id === id) ?? GATES[0];

/** Evaluates a gate. NOT ignores B. */
export function evaluateGate(id: GateId, a: Bit, b: Bit = 0): Bit {
  switch (id) {
    case "and": return (a & b) as Bit;
    case "or": return (a | b) as Bit;
    case "not": return (a ? 0 : 1) as Bit;
    case "nand": return (a & b ? 0 : 1) as Bit;
    case "nor": return (a | b ? 0 : 1) as Bit;
    case "xor": return (a ^ b) as Bit;
    case "xnor": return (a ^ b ? 0 : 1) as Bit;
  }
}

export type TruthRow = { readonly inputs: ReadonlyArray<Bit>; readonly out: Bit };

/** Truth table rows in binary counting order (A is the most significant input). */
export function truthTable(id: GateId): TruthRow[] {
  const g = gateById(id);
  if (g.inputs === 1) return ([0, 1] as Bit[]).map((a) => ({ inputs: [a], out: evaluateGate(id, a) }));
  const rows: TruthRow[] = [];
  for (const a of [0, 1] as Bit[]) for (const b of [0, 1] as Bit[]) rows.push({ inputs: [a, b], out: evaluateGate(id, a, b) });
  return rows;
}

/** The truth table's output column as a bit string, e.g. AND → "0001". */
export const outputColumn = (id: GateId): string => truthTable(id).map((r) => r.out).join("");

// ---------- Building every gate from NAND (universality) ----------

const nand = (a: Bit, b: Bit): Bit => evaluateGate("nand", a, b);

/** Each gate built only from 2-input NAND gates, and how many NANDs it takes. */
export const FROM_NAND: Readonly<Record<GateId, { count: number; build: (a: Bit, b: Bit) => Bit }>> = {
  not: { count: 1, build: (a) => nand(a, a) },
  and: { count: 2, build: (a, b) => { const n = nand(a, b); return nand(n, n); } },
  or: { count: 3, build: (a, b) => nand(nand(a, a), nand(b, b)) },
  nand: { count: 1, build: (a, b) => nand(a, b) },
  nor: { count: 4, build: (a, b) => { const o = nand(nand(a, a), nand(b, b)); return nand(o, o); } },
  xor: { count: 4, build: (a, b) => { const n = nand(a, b); return nand(nand(a, n), nand(b, n)); } },
  xnor: { count: 5, build: (a, b) => { const n = nand(a, b); const x = nand(nand(a, n), nand(b, n)); return nand(x, x); } },
};

// ---------- Logic levels ----------

export type LogicLevels = {
  readonly family: string;
  readonly vcc: number;
  /** Minimum input voltage guaranteed to read HIGH, V. */
  readonly vihMin: number;
  /** Maximum input voltage guaranteed to read LOW, V. */
  readonly vilMax: number;
  readonly note: string;
};

/**
 * 74HC CMOS input thresholds at VCC = 5 V. TI SN74HC00 (SCLS181H, §6.3 Recommended Operating Conditions) specifies
 * VIH ≥ 3.15 V / VIL ≤ 1.35 V at VCC = 4.5 V and 4.2 V / 1.8 V at 6 V, i.e. 0.7·VCC and 0.3·VCC; at 5 V that is
 * 3.5 V and 1.5 V. https://www.ti.com/lit/ds/symlink/sn74hc00.pdf
 */
export const HC74_5V: LogicLevels = {
  family: "74HC (CMOS)",
  vcc: 5,
  vihMin: 3.5,
  vilMax: 1.5,
  note: "0.7·VCC and 0.3·VCC at VCC = 5 V, as TI's SN74HC00 datasheet specifies (3.15 V / 1.35 V at 4.5 V). Check the datasheet of the exact part and supply voltage.",
};

export type InputReading = "low" | "high" | "undefined";

/** How a CMOS input reads a voltage: LOW at or below VIL(max), HIGH at or above VIH(min), otherwise not guaranteed. */
export function classifyInput(v: number, levels: LogicLevels = HC74_5V): InputReading {
  if (v <= levels.vilMax) return "low";
  if (v >= levels.vihMin) return "high";
  return "undefined";
}
