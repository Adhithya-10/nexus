// The Toolkit's calculator model, separate from any UI. A definition says what it takes (inputs with their units),
// what it shows (formula, examples, assumptions) and how it computes from SI inputs to SI outputs with a worked
// step-by-step breakdown. Pure TypeScript.

import type { BandColour } from "../colour-code.ts";
import type { CalculatorGroup } from "../registry.ts";
import type { Quantity, UnitOption } from "../units.ts";

/** What a person typed into a field and the display unit they chose (a UnitOption label). */
export type FieldValue = { readonly text: string; readonly unit: string };

/** The selected options of a calculator's choice inputs, by key. */
export type Choices = Readonly<Record<string, string>>;

type InputBase = {
  readonly key: string;
  readonly label: string;
  /** Shown only when this returns true for the current choices. */
  readonly when?: (c: Choices) => boolean;
};

export type NumberInput = InputBase & {
  readonly kind: "number";
  /** Short symbol used in steps and the copy summary, e.g. "V", "R₁". */
  readonly symbol: string;
  readonly quantity: Quantity;
  readonly units: ReadonlyArray<UnitOption>;
  readonly default: FieldValue;
  readonly allowNegative?: boolean;
  readonly allowZero?: boolean;
  /** Blank is allowed and means "not given". */
  readonly optional?: boolean;
  readonly hint?: string;
  readonly zeroMessage?: string;
  readonly negativeMessage?: string;
};

export type ListInput = InputBase & {
  readonly kind: "list";
  /** Item symbol prefix: "R" gives R₁, R₂, … */
  readonly itemSymbol: string;
  readonly quantity: Quantity;
  readonly units: ReadonlyArray<UnitOption>;
  readonly default: ReadonlyArray<FieldValue>;
  readonly minItems: number;
  readonly maxItems: number;
  readonly allowZero?: boolean;
  readonly zeroMessage?: string;
};

export type ChoiceInput = InputBase & {
  readonly kind: "choice";
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly default: string;
};

/** Resistor colour bands, left to right (4, 5 or 6 of them), passed to compute as a comma-separated string. */
export type BandsInput = InputBase & {
  readonly kind: "bands";
  readonly default: ReadonlyArray<BandColour>;
};

export type InputSpec = NumberInput | ListInput | ChoiceInput | BandsInput;

/** One input value in SI: a number, a list of numbers, a choice/band string, or undefined (blank optional field). */
export type SIValue = number | string | ReadonlyArray<number> | undefined;
export type SIInputs = Readonly<Record<string, SIValue>>;

export type Output = {
  readonly key: string;
  readonly label: string;
  /** SI value. */
  readonly value: number;
  /** Base unit symbol ("A", "Ω", "dB", "°", "" …). */
  readonly unit: string;
  readonly primary?: boolean;
  /** A text value shown instead of the number (e.g. "Inductive", "1/4 W"). */
  readonly text?: string;
  /** Infinity is a meaningful answer here (e.g. ideal input impedance). */
  readonly allowInfinite?: boolean;
};

export type Step = {
  /** What this step does. */
  readonly text: string;
  /** The formula with the actual numbers substituted. */
  readonly expr: string;
  /** The step's result, formatted with units. */
  readonly result: string;
};

export type Note = { readonly tone: "info" | "warn"; readonly text: string };
export type FieldError = { readonly key: string; readonly message: string };

export type ComputeOk = {
  readonly ok: true;
  readonly outputs: ReadonlyArray<Output>;
  readonly steps: ReadonlyArray<Step>;
  readonly notes: ReadonlyArray<Note>;
  /** Colour bands to draw (colour-code calculators). */
  readonly bands?: ReadonlyArray<BandColour>;
};
export type ComputeErr = { readonly ok: false; readonly errors: ReadonlyArray<FieldError> };
export type ComputeResult = ComputeOk | ComputeErr;

export type ComputeOptions = { readonly digits?: number };

/** A preset: values as typed, e.g. { v: "12 V", r: "4.7 kΩ", rs: ["100 Ω", "220 Ω"], mode: "VR" }. */
export type Example = { readonly label: string; readonly values: Readonly<Record<string, string | ReadonlyArray<string>>> };

export type CalculatorDef = {
  readonly id: string;
  readonly title: string;
  readonly group: CalculatorGroup;
  /** One line on what it answers. */
  readonly summary: string;
  /** The governing formulas, as display strings. */
  readonly formula: ReadonlyArray<string>;
  /** Formulas for the current choices, when they differ by mode. */
  readonly formulaFor?: (c: Choices) => ReadonlyArray<string>;
  readonly inputs: ReadonlyArray<InputSpec>;
  readonly examples: ReadonlyArray<Example>;
  readonly assumptions: ReadonlyArray<string>;
  /** Validates (generic checks from the input specs, then the calculator's own) and computes. */
  readonly compute: (si: SIInputs, opts?: ComputeOptions) => ComputeResult;
};
