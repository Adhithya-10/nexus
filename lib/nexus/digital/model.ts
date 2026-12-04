// The digital logic document (schema "nexus.logic", version 1) and the pins of each element kind. Pure TypeScript,
// JSON-serialisable, so a LogicDoc can live inside a project file. No React, no DOM.
//
// Connectivity: a wire joins two pins. Pins joined by wires (transitively) form one net. A net may have at most one
// driver (an output pin); every other pin on it is a sink (an input pin). Positions are schematic coordinates used only
// by views; they never affect simulation.

import type { Logic } from "./logic.ts";

export const LOGIC_SCHEMA = "nexus.logic";
export const LOGIC_VERSION = 1;

export type LogicKind =
  | "input"
  | "const0"
  | "const1"
  | "clock"
  | "output"
  | "not"
  | "buffer"
  | "and"
  | "or"
  | "nand"
  | "nor"
  | "xor"
  | "xnor"
  | "dff";

export const LOGIC_KINDS: ReadonlyArray<LogicKind> = ["input", "const0", "const1", "clock", "output", "not", "buffer", "and", "or", "nand", "nor", "xor", "xnor", "dff"];

export const isLogicKind = (k: unknown): k is LogicKind => typeof k === "string" && (LOGIC_KINDS as ReadonlyArray<string>).includes(k);

/** Gates whose input count is a parameter (2–4). */
export const MULTI_INPUT: ReadonlyArray<LogicKind> = ["and", "or", "nand", "nor", "xor", "xnor"];

export type LogicParams = {
  /** Number of inputs for and/or/nand/nor/xor/xnor: 2, 3 or 4 (default 2). */
  readonly inputs?: number;
  /** Propagation delay in ticks for gates and the DFF (clock-to-Q), integer ≥ 1 (default 1). */
  readonly delay?: number;
  /** Input element: its value at t = 0 (default 0). */
  readonly value?: Logic;
  /** Clock: period in ticks, integer ≥ 2. */
  readonly period?: number;
  /** Clock: the tick of the first rising edge, modulo the period (default 0). */
  readonly phase?: number;
  /** Clock: fraction of the period spent HIGH, 0–1 (default 0.5); the HIGH time is rounded and kept in [1, period − 1]. */
  readonly duty?: number;
  /**
   * DFF: stored state at t = 0, as after a power-on reset (default "X": a real flip-flop powers up unknown).
   * Gates: an initial condition for the output at t = 0 (like SPICE .ic), held until an input changes; used to start a
   * loop such as a ring oscillator from a known state. Default: none (the output starts X and is evaluated at t = 0).
   */
  readonly init?: Logic;
  /** DFF: has an asynchronous, active-HIGH clear pin CLR. */
  readonly clr?: boolean;
  /** DFF: has an asynchronous, active-HIGH preset pin PRE. */
  readonly pre?: boolean;
};

export type LogicPoint = { readonly x: number; readonly y: number };

export type LogicElement = {
  readonly id: string;
  /** Kept as a string so unknown kinds survive a round trip and are reported as unsupported. */
  readonly kind: LogicKind | (string & {});
  /** The designator shown to people, e.g. "A", "U1", "Q0". */
  readonly ref: string;
  readonly params?: LogicParams;
  readonly pos: LogicPoint;
};

export type PinRef = { readonly el: string; readonly pin: string };

export type LogicWire = {
  readonly id: string;
  readonly a: PinRef;
  readonly b: PinRef;
  /** Optional schematic corner points for drawing (views only). */
  readonly via?: ReadonlyArray<LogicPoint>;
};

export type LogicDoc = {
  readonly schema: typeof LOGIC_SCHEMA;
  readonly version: typeof LOGIC_VERSION;
  readonly id: string;
  readonly name: string;
  readonly elements: ReadonlyArray<LogicElement>;
  readonly wires: ReadonlyArray<LogicWire>;
};

export type PinDir = "in" | "out";
export type PinDef = { readonly id: string; readonly dir: PinDir };

const IN_NAMES = ["A", "B", "C", "D"];

/** Number of inputs of a multi-input gate, or NaN when the parameter is invalid. */
export function gateInputs(el: LogicElement): number {
  const n = el.params?.inputs ?? 2;
  return Number.isInteger(n) && n >= 2 && n <= 4 ? n : NaN;
}

/** The pins of an element, inputs first. Unknown kinds have no pins. */
export function pinsOf(el: LogicElement): ReadonlyArray<PinDef> {
  switch (el.kind) {
    case "input":
    case "const0":
    case "const1":
    case "clock":
      return [{ id: "Y", dir: "out" }];
    case "output":
      return [{ id: "A", dir: "in" }];
    case "not":
    case "buffer":
      return [{ id: "A", dir: "in" }, { id: "Y", dir: "out" }];
    case "and":
    case "or":
    case "nand":
    case "nor":
    case "xor":
    case "xnor": {
      const n = gateInputs(el);
      const k = Number.isNaN(n) ? 2 : n;
      return [...IN_NAMES.slice(0, k).map((id) => ({ id, dir: "in" as const })), { id: "Y", dir: "out" }];
    }
    case "dff": {
      const pins: PinDef[] = [{ id: "D", dir: "in" }, { id: "CLK", dir: "in" }];
      if (el.params?.clr) pins.push({ id: "CLR", dir: "in" });
      if (el.params?.pre) pins.push({ id: "PRE", dir: "in" });
      pins.push({ id: "Q", dir: "out" }, { id: "QN", dir: "out" });
      return pins;
    }
    default:
      return [];
  }
}

export const pinKey = (p: PinRef) => `${p.el}.${p.pin}`;

/** Human names for kinds. */
export const KIND_NAME: Readonly<Record<LogicKind, string>> = {
  input: "Input",
  const0: "Constant 0",
  const1: "Constant 1",
  clock: "Clock",
  output: "Output",
  not: "NOT",
  buffer: "Buffer",
  and: "AND",
  or: "OR",
  nand: "NAND",
  nor: "NOR",
  xor: "XOR",
  xnor: "XNOR",
  dff: "D flip-flop",
};

// ---------- Serialisation ----------

export function serializeLogic(doc: LogicDoc): string {
  return JSON.stringify(doc, null, 2);
}

export type ParseResult = { readonly ok: true; readonly doc: LogicDoc } | { readonly ok: false; readonly error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isPoint = (v: unknown): v is LogicPoint => isObj(v) && Number.isFinite(v.x) && Number.isFinite(v.y);
const isPin = (v: unknown): v is PinRef => isObj(v) && typeof v.el === "string" && typeof v.pin === "string";

/**
 * Reads a LogicDoc from JSON text or a parsed value. Checks the shape only (schema, version, element and wire
 * structure); electrical rules are checked by validateLogic. Unknown kinds are kept and reported there.
 */
export function parseLogic(input: string | unknown): ParseResult {
  let v: unknown = input;
  if (typeof input === "string") {
    try {
      v = JSON.parse(input);
    } catch {
      return { ok: false, error: "Not valid JSON." };
    }
  }
  if (!isObj(v)) return { ok: false, error: "Not a logic document." };
  if (v.schema !== LOGIC_SCHEMA) return { ok: false, error: `Expected schema "${LOGIC_SCHEMA}".` };
  if (v.version !== LOGIC_VERSION) return { ok: false, error: typeof v.version === "number" && v.version > LOGIC_VERSION ? "This logic document is from a newer version." : "Unsupported logic document version." };
  if (typeof v.id !== "string" || typeof v.name !== "string") return { ok: false, error: "Missing id or name." };
  if (!Array.isArray(v.elements) || !Array.isArray(v.wires)) return { ok: false, error: "Missing elements or wires." };
  for (const e of v.elements) {
    if (!isObj(e) || typeof e.id !== "string" || typeof e.kind !== "string" || typeof e.ref !== "string" || !isPoint(e.pos)) return { ok: false, error: "An element is malformed." };
    if (e.params !== undefined && !isObj(e.params)) return { ok: false, error: `Element ${e.id} has malformed params.` };
  }
  for (const w of v.wires) {
    if (!isObj(w) || typeof w.id !== "string" || !isPin(w.a) || !isPin(w.b)) return { ok: false, error: "A wire is malformed." };
    if (w.via !== undefined && !(Array.isArray(w.via) && w.via.every(isPoint))) return { ok: false, error: `Wire ${w.id} has malformed corner points.` };
  }
  return { ok: true, doc: v as unknown as LogicDoc };
}
