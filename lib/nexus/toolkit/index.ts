// The Toolkit's 27 calculator definitions, keyed by the registry's permanent ids.

import { CALCULATORS } from "../registry.ts";
import { AC_CALCULATORS } from "./ac.ts";
import { CIRCUIT_CALCULATORS } from "./circuit.ts";
import { COMMS_CALCULATORS } from "./comms.ts";
import type { CalculatorDef } from "./types.ts";

export const CALCULATOR_DEFS: ReadonlyArray<CalculatorDef> = [...CIRCUIT_CALCULATORS, ...AC_CALCULATORS, ...COMMS_CALCULATORS];

const BY_ID: ReadonlyMap<string, CalculatorDef> = new Map(CALCULATOR_DEFS.map((d) => [d.id, d]));

export const calculatorDef = (id: string): CalculatorDef | undefined => BY_ID.get(id);

/** Registry ids without a definition (should be empty). */
export const missingCalculators = (): string[] => CALCULATORS.map((c) => c.id).filter((id) => !BY_ID.has(id));

export * from "./types.ts";
export {
  choicesOf,
  displayUnit,
  evaluate,
  exampleSI,
  formatOutput,
  fq,
  formulasFor,
  initialState,
  isActive,
  NO_PREFIX,
  parseState,
  splitValue,
  stateFromExample,
  sub,
  summarize,
  U,
  unitByLabel,
  baseSymbol,
  type ToolState,
} from "./framework.ts";
export { suggestedRating } from "./circuit.ts";
