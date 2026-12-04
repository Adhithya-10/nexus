// The calculator framework: authoring helpers (inputs, units, define), generic validation, the step formatter, and
// the state helpers a UI uses (initial state, presets, parsing typed text to SI, the plain-text copy summary).

import type { BandColour } from "../colour-code.ts";
import type { CalculatorGroup } from "../registry.ts";
import { formatSI, parseQuantity, unitOptions, UNITS, type Quantity, type UnitOption } from "../units.ts";
import type {
  BandsInput,
  CalculatorDef,
  ChoiceInput,
  Choices,
  ComputeOk,
  ComputeOptions,
  ComputeResult,
  Example,
  FieldError,
  FieldValue,
  InputSpec,
  ListInput,
  Note,
  NumberInput,
  Output,
  SIInputs,
  SIValue,
  Step,
} from "./types.ts";

// ---------- Display units ----------

const opt = (label: string, factor: number): UnitOption => ({ label, factor });

export const U = {
  voltage: unitOptions("voltage", ["k", "", "m", "u"]),
  current: unitOptions("current", ["", "m", "u", "n"]),
  resistance: unitOptions("resistance", ["m", "", "k", "M"]),
  power: unitOptions("power", ["k", "", "m", "u"]),
  capacitance: unitOptions("capacitance", ["", "m", "u", "n", "p"]),
  inductance: unitOptions("inductance", ["", "m", "u", "n"]),
  frequency: unitOptions("frequency", ["", "k", "M", "G"]),
  time: unitOptions("time", ["", "m", "u", "n"]),
  length: [opt("km", 1e3), opt("m", 1), opt("cm", 1e-2), opt("mm", 1e-3)] as UnitOption[],
  ratio: [opt("×", 1)] as UnitOption[],
  db: [opt("dB", 1)] as UnitOption[],
  dbi: [opt("dBi", 1)] as UnitOption[],
  dbm: [opt("dBm", 1)] as UnitOption[],
  bitrate: [opt("bit/s", 1), opt("kbit/s", 1e3), opt("Mbit/s", 1e6), opt("Gbit/s", 1e9)] as UnitOption[],
} as const;

/** A plain number takes the unit selector's factor; text that carries its own prefix or unit ("20 mA", "4k7", "10 kΩ")
 *  is already converted by parseQuantity, so the selector must not scale it again. */
export function unitFactor(text: string, u: UnitOption | undefined): number {
  return /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(text) ? (u?.factor ?? 1) : 1;
}

/** Splits "4.7 kΩ" into text "4.7" and the matching unit label "kΩ" (the longest label that ends the string). */
export function splitValue(s: string, units: ReadonlyArray<UnitOption>): FieldValue {
  const t = s.trim();
  const sorted = [...units].filter((u) => u.label !== "").sort((a, b) => b.label.length - a.label.length);
  for (const u of sorted) {
    if (t.endsWith(u.label)) {
      const text = t.slice(0, -u.label.length).trim();
      if (text !== "" && /[\d.]$/.test(text)) return { text, unit: u.label };
    }
  }
  const base = units.find((u) => u.factor === 1) ?? units[0];
  return { text: t, unit: base ? base.label : "" };
}

/** The unit option with this label (or the base unit). */
export function unitByLabel(units: ReadonlyArray<UnitOption>, label: string): UnitOption | undefined {
  return units.find((u) => u.label === label) ?? units.find((u) => u.factor === 1) ?? units[0];
}

/** The SI unit to show a number input's value in: its base symbol, or its only unit ("dBi"). */
export function displayUnit(i: { readonly quantity: Quantity; readonly units: ReadonlyArray<UnitOption> }): string {
  if (i.units.length === 1) return i.units[0].label === "×" ? "" : i.units[0].label;
  return baseSymbol(i.quantity);
}

/** The base symbol a field's text may carry ("Ω" in "470Ω"). */
export function baseSymbol(q: Quantity): string {
  return UNITS[q].symbol;
}

// ---------- Input authoring ----------

type NumOpts = Partial<Pick<NumberInput, "allowNegative" | "allowZero" | "optional" | "hint" | "zeroMessage" | "negativeMessage" | "when" | "units">>;

const UNITS_FOR: Partial<Record<Quantity, ReadonlyArray<UnitOption>>> = {
  voltage: U.voltage,
  current: U.current,
  resistance: U.resistance,
  power: U.power,
  capacitance: U.capacitance,
  inductance: U.inductance,
  frequency: U.frequency,
  time: U.time,
  length: U.length,
  ratio: U.ratio,
  dimensionless: U.ratio,
  "gain-db": U.db,
  "power-dbm": U.dbm,
  bitrate: U.bitrate,
};

/** A number input. `def` is typed text with its unit, e.g. "4.7 kΩ"; "" for a blank optional field. */
export function num(key: string, label: string, symbol: string, quantity: Quantity, def: string, o: NumOpts = {}): NumberInput {
  const units = o.units ?? UNITS_FOR[quantity] ?? U.ratio;
  return { kind: "number", key, label, symbol, quantity, units, default: splitValue(def, units), ...o };
}

export function list(key: string, label: string, itemSymbol: string, quantity: Quantity, defs: ReadonlyArray<string>, o: { minItems?: number; maxItems?: number; allowZero?: boolean; zeroMessage?: string } = {}): ListInput {
  const units = UNITS_FOR[quantity] ?? U.ratio;
  return {
    kind: "list",
    key,
    label,
    itemSymbol,
    quantity,
    units,
    default: defs.map((d) => splitValue(d, units)),
    minItems: o.minItems ?? 1,
    maxItems: o.maxItems ?? 12,
    allowZero: o.allowZero,
    zeroMessage: o.zeroMessage,
  };
}

export function choice(key: string, label: string, options: ReadonlyArray<readonly [string, string]>, def?: string): ChoiceInput {
  return { kind: "choice", key, label, options: options.map(([value, l]) => ({ value, label: l })), default: def ?? options[0][0] };
}

export function bands(key: string, label: string, def: ReadonlyArray<BandColour>): BandsInput {
  return { kind: "bands", key, label, default: def };
}

// ---------- Values inside solve ----------

/** Typed accessors for SI inputs (validation has already run). */
export function reader(si: SIInputs, c: Choices) {
  return {
    n: (k: string): number => si[k] as number,
    opt: (k: string): number | undefined => (typeof si[k] === "number" && Number.isFinite(si[k] as number) ? (si[k] as number) : undefined),
    list: (k: string): number[] => [...((si[k] as ReadonlyArray<number>) ?? [])],
    choice: (k: string): string => c[k],
  };
}

export type Reader = ReturnType<typeof reader>;

/** Formats a value for a working step: "12 V", "25.53 mA". */
export function fq(v: number, unit: string, digits = 4): string {
  if (v === Number.POSITIVE_INFINITY) return `∞ ${unit}`.trim();
  return formatSI(v, unit, digits, { trim: true, prefix: !NO_PREFIX.has(unit) }).text;
}

/** Units that never take an engineering prefix (levels, angles, compound ratios). */
export const NO_PREFIX: ReadonlySet<string> = new Set(["", "dB", "dBm", "dBi", "dBW", "°", "%", "ppm/K", "bit/s/Hz", "×"]);

/** A number in an expression: plain, with sign, no unit ("0.0213", "−3"). */
export function fn(v: number, digits = 4): string {
  return formatSI(v, "", digits, { trim: true }).text;
}

export type Ctx = Reader & {
  digits: number;
  q: (v: number, unit: string) => string;
  x: (v: number) => string;
  steps: Step[];
  notes: Note[];
  step: (text: string, expr: string, result: string) => void;
  note: (text: string, tone?: Note["tone"]) => void;
};

export type SolveReturn = ComputeResult | { outputs: Output[]; bands?: ReadonlyArray<BandColour> };

export type CalculatorSpec = Omit<CalculatorDef, "compute"> & {
  readonly solve: (ctx: Ctx) => SolveReturn;
};

export const err = (key: string, message: string): ComputeResult => ({ ok: false, errors: [{ key, message }] });
export const errs = (list: FieldError[]): ComputeResult => ({ ok: false, errors: list });

const LIMIT_HI = 1e21;
const LIMIT_LO = 1e-21;

function magnitudeError(v: number): string | null {
  if (!Number.isFinite(v)) return "Too large to compute (overflow). Use a smaller value.";
  const a = Math.abs(v);
  if (a > LIMIT_HI) return "Outside the supported range (|value| ≤ 10²¹ in SI units).";
  if (a !== 0 && a < LIMIT_LO) return "Too small to compute reliably (|value| ≥ 10⁻²¹ in SI units).";
  return null;
}

/** The choices for a calculator: given strings when valid, else defaults. Bands default to their joined colours. */
export function choicesOf(inputs: ReadonlyArray<InputSpec>, si: SIInputs): Choices {
  const c: Record<string, string> = {};
  for (const i of inputs) {
    if (i.kind === "choice") {
      const v = si[i.key];
      c[i.key] = typeof v === "string" && i.options.some((o) => o.value === v) ? v : i.default;
    } else if (i.kind === "bands") {
      const v = si[i.key];
      c[i.key] = typeof v === "string" && v !== "" ? v : i.default.join(",");
    }
  }
  return c;
}

export const isActive = (i: InputSpec, c: Choices): boolean => (i.when ? i.when(c) : true);

/** Generic checks every calculator gets from its input specs. */
export function validateInputs(inputs: ReadonlyArray<InputSpec>, si: SIInputs, c: Choices): FieldError[] {
  const out: FieldError[] = [];
  for (const i of inputs) {
    if (!isActive(i, c)) continue;
    if (i.kind === "number") {
      const v: SIValue = si[i.key];
      if (v === undefined || (typeof v === "number" && Number.isNaN(v) && i.optional)) {
        if (!i.optional) out.push({ key: i.key, message: "Enter a value" });
        continue;
      }
      if (typeof v !== "number" || Number.isNaN(v)) {
        out.push({ key: i.key, message: "Not a number" });
        continue;
      }
      const m = magnitudeError(v);
      if (m) out.push({ key: i.key, message: m });
      else if (v < 0 && !i.allowNegative) out.push({ key: i.key, message: i.negativeMessage ?? `${i.label} cannot be negative` });
      else if (v === 0 && !i.allowZero) out.push({ key: i.key, message: i.zeroMessage ?? `${i.label} must be greater than zero` });
    } else if (i.kind === "list") {
      const v = si[i.key];
      const arr = Array.isArray(v) ? (v as ReadonlyArray<number>) : [];
      if (arr.length < i.minItems) {
        out.push({ key: i.key, message: arr.length === 0 ? `Add at least ${i.minItems} value${i.minItems > 1 ? "s" : ""}` : `Needs at least ${i.minItems} values` });
        continue;
      }
      if (arr.length > i.maxItems) out.push({ key: i.key, message: `At most ${i.maxItems} values` });
      arr.forEach((x, k) => {
        const key = `${i.key}.${k}`;
        const sym = `${i.itemSymbol}${sub(k + 1)}`;
        if (typeof x !== "number" || Number.isNaN(x)) out.push({ key, message: "Not a number" });
        else {
          const m = magnitudeError(x);
          if (m) out.push({ key, message: m });
          else if (x < 0) out.push({ key, message: `${sym} cannot be negative` });
          else if (x === 0 && !i.allowZero) out.push({ key, message: i.zeroMessage ? `${sym}: ${i.zeroMessage}` : `${sym} must be greater than zero` });
        }
      });
    }
  }
  return out;
}

/** Subscript digits: 12 → "₁₂". */
export function sub(n: number): string {
  return String(n).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
}

/** Builds a calculator: generic validation, the calculator's own solve, and an overflow check on every output. */
export function define(spec: CalculatorSpec): CalculatorDef {
  const { solve, ...meta } = spec;
  const compute = (si: SIInputs, opts: ComputeOptions = {}): ComputeResult => {
    const digits = opts.digits ?? 4;
    const c = choicesOf(spec.inputs, si);
    const generic = validateInputs(spec.inputs, si, c);
    if (generic.length > 0) return { ok: false, errors: generic };
    const steps: Step[] = [];
    const notes: Note[] = [];
    const ctx: Ctx = {
      ...reader(si, c),
      digits,
      q: (v, unit) => fq(v, unit, digits),
      x: (v) => fn(v, digits),
      steps,
      notes,
      step: (text, expr, result) => steps.push({ text, expr, result }),
      note: (text, tone = "info") => notes.push({ tone, text }),
    };
    let r: SolveReturn;
    try {
      r = solve(ctx);
    } catch {
      return err("result", "This combination of values has no answer. Check the inputs.");
    }
    if ("ok" in r) {
      if (!r.ok) return r;
      return r;
    }
    const bad = r.outputs.find((o) => o.text === undefined && !o.allowInfinite && !Number.isFinite(o.value));
    if (bad) return err("result", `${bad.label} is not a finite number (overflow or an undefined division). Check the magnitudes of the inputs.`);
    const ok: ComputeOk = { ok: true, outputs: r.outputs, steps, notes, bands: r.bands };
    return ok;
  };
  return { ...meta, compute };
}

// ---------- UI state helpers (pure) ----------

export type ToolState = {
  readonly fields: Readonly<Record<string, FieldValue>>;
  readonly lists: Readonly<Record<string, ReadonlyArray<FieldValue>>>;
  /** Choice values and band strings ("yellow,violet,red,gold"). */
  readonly choices: Readonly<Record<string, string>>;
};

export function initialState(def: CalculatorDef): ToolState {
  const fields: Record<string, FieldValue> = {};
  const lists: Record<string, ReadonlyArray<FieldValue>> = {};
  const choices: Record<string, string> = {};
  for (const i of def.inputs) {
    if (i.kind === "number") fields[i.key] = i.default;
    else if (i.kind === "list") lists[i.key] = i.default;
    else if (i.kind === "choice") choices[i.key] = i.default;
    else choices[i.key] = i.default.join(",");
  }
  return { fields, lists, choices };
}

/** The state an example preset sets: unspecified inputs go back to their defaults. */
export function stateFromExample(def: CalculatorDef, ex: Example): ToolState {
  const base = initialState(def);
  const fields: Record<string, FieldValue> = { ...base.fields };
  const lists: Record<string, ReadonlyArray<FieldValue>> = { ...base.lists };
  const choices: Record<string, string> = { ...base.choices };
  for (const i of def.inputs) {
    const v = ex.values[i.key];
    if (v === undefined) continue;
    if (i.kind === "number" && typeof v === "string") fields[i.key] = splitValue(v, i.units);
    else if (i.kind === "list" && Array.isArray(v)) lists[i.key] = (v as ReadonlyArray<string>).map((s) => splitValue(s, i.units));
    else if ((i.kind === "choice" || i.kind === "bands") && typeof v === "string") choices[i.key] = v;
    else if (i.kind === "bands" && Array.isArray(v)) choices[i.key] = (v as ReadonlyArray<string>).join(",");
  }
  return { fields, lists, choices };
}

/** Parses typed text to SI. Parse errors are returned per field ("rs.1" for a list row). */
export function parseState(def: CalculatorDef, st: ToolState): { si: Record<string, SIValue>; errors: FieldError[] } {
  const si: Record<string, SIValue> = {};
  const errors: FieldError[] = [];
  for (const [k, v] of Object.entries(st.choices)) si[k] = v;
  const c = choicesOf(def.inputs, si);
  for (const i of def.inputs) {
    if (i.kind === "number") {
      const fv = st.fields[i.key] ?? i.default;
      if (fv.text.trim() === "" && i.optional) {
        si[i.key] = undefined;
        continue;
      }
      const u = unitByLabel(i.units, fv.unit);
      const r = parseQuantity(fv.text, baseSymbol(i.quantity));
      if (r.ok) si[i.key] = r.value * unitFactor(fv.text, u);
      else {
        si[i.key] = Number.NaN;
        if (isActive(i, c)) errors.push({ key: i.key, message: r.error });
      }
    } else if (i.kind === "list") {
      const rows = st.lists[i.key] ?? i.default;
      si[i.key] = rows.map((fv, k) => {
        const u = unitByLabel(i.units, fv.unit);
        const r = parseQuantity(fv.text, baseSymbol(i.quantity));
        if (r.ok) return r.value * unitFactor(fv.text, u);
        errors.push({ key: `${i.key}.${k}`, message: r.error });
        return Number.NaN;
      });
    }
  }
  return { si, errors };
}

/** Parse, then compute. Parse errors win (nothing is computed from a half-typed value). */
export function evaluate(def: CalculatorDef, st: ToolState, opts?: ComputeOptions): { si: SIInputs; result: ComputeResult } {
  const { si, errors } = parseState(def, st);
  if (errors.length > 0) return { si, result: { ok: false, errors } };
  return { si, result: def.compute(si, opts) };
}

/** The input values in SI for an example preset (for tests and the inspector). */
export function exampleSI(def: CalculatorDef, index: number): SIInputs {
  return parseState(def, stateFromExample(def, def.examples[index])).si;
}

/** The formulas for the current choices. */
export function formulasFor(def: CalculatorDef, si: SIInputs): ReadonlyArray<string> {
  return def.formulaFor ? def.formulaFor(choicesOf(def.inputs, si)) : def.formula;
}

/** Formats an output for display: its text, or the number with an engineering prefix. */
export function formatOutput(o: Output, digits = 4): string {
  if (o.text !== undefined) return o.text;
  if (o.value === Number.POSITIVE_INFINITY) return `∞ ${o.unit}`.trim();
  return formatSI(o.value, o.unit, digits, { prefix: !NO_PREFIX.has(o.unit) }).text;
}

/** A plain-text summary to copy: inputs, results with units, formula and steps. */
export function summarize(def: CalculatorDef, si: SIInputs, result: ComputeResult, digits = 4): string {
  const c = choicesOf(def.inputs, si);
  const lines: string[] = [`NEXUS Toolkit · ${def.title}`];
  const ins: string[] = [];
  for (const i of def.inputs) {
    if (!isActive(i, c)) continue;
    if (i.kind === "number") {
      const v = si[i.key];
      if (typeof v === "number" && Number.isFinite(v)) ins.push(`${i.symbol} = ${fq(v, displayUnit(i), digits)}`);
    } else if (i.kind === "list") {
      const v = (si[i.key] as ReadonlyArray<number>) ?? [];
      v.forEach((x, k) => ins.push(`${i.itemSymbol}${sub(k + 1)} = ${fq(x, baseSymbol(i.quantity), digits)}`));
    } else if (i.kind === "choice") {
      ins.push(`${i.label}: ${i.options.find((o) => o.value === c[i.key])?.label ?? c[i.key]}`);
    } else {
      ins.push(`${i.label}: ${c[i.key].split(",").join(" – ")}`);
    }
  }
  lines.push(`Inputs: ${ins.join("; ")}`);
  if (result.ok) {
    lines.push("Results:");
    for (const o of result.outputs) lines.push(`  ${o.label} = ${formatOutput(o, digits)}`);
    if (result.bands) lines.push(`  Bands: ${result.bands.join(" – ")}`);
    lines.push(`Formula: ${formulasFor(def, si).join("; ")}`);
    if (result.steps.length > 0) {
      lines.push("Working:");
      result.steps.forEach((s, k) => lines.push(`  ${k + 1}. ${s.expr} = ${s.result}`));
    }
    for (const n of result.notes) lines.push(`Note: ${n.text}`);
  } else {
    lines.push(`Not computed: ${result.errors.map((e) => e.message).join("; ")}`);
  }
  return lines.join("\n");
}

export type { CalculatorGroup };
