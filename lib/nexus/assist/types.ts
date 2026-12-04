// NEXUS engineering assistant: shared types.
//
// The assistant is a LOCAL, DETERMINISTIC RULE ENGINE. It is not a language model and does not "understand" anything:
// every finding and answer is computed from the circuit document (netlist, ERC) and the simulators' results (DC, AC,
// transient, digital), with fixed rules and closed-form engineering formulas on top. The same input always gives the
// same output. When a question is outside the implemented rules the answer says so (supported: false) instead of
// guessing. Nothing here is a safety assessment.
//
// certainty:
//   "confirmed"  follows from the circuit model with no assumptions (no ground, a source shorted by a wire, a solved
//                current above a rated maximum of the model, an invalid parameter).
//   "potential"  a design concern that may be intended (a reverse-biased diode, a narrow power margin, a pin pairing
//                whose levels differ in the component data).

import type { CircuitDoc, ParamValue } from "../circuit/model.ts";
import type { AcConfig, AcResult } from "../sim/ac.ts";
import type { DcResult } from "../sim/dc.ts";
import type { TranConfig, TranResult } from "../sim/transient.ts";
import type { LogicDoc } from "../digital/model.ts";

export type Level = "beginner" | "intermediate" | "professional";
export type Severity = "error" | "warning" | "info";
export type Certainty = "confirmed" | "potential";

/** Registry ids (lib/nexus/registry.ts): lesson slugs and component ids. Only ids that exist there are emitted. */
export type Refs = { readonly lessons: ReadonlyArray<string>; readonly components: ReadonlyArray<string> };

export type Evidence = {
  readonly label: string;
  /** Formatted value with unit, e.g. "585.1 mA". */
  readonly value: string;
  /** The formula the value comes from, when it is computed rather than read from a result. */
  readonly formula?: string;
};

/** One parameter edit. `from` must equal the part's current value when the change is applied (stale check). */
export type ParamEdit = {
  readonly part: string;
  readonly ref: string;
  readonly key: string;
  readonly from: ParamValue;
  readonly to: ParamValue;
};

/**
 * A structural edit that a parameter edit cannot express.
 *   insert-series-resistor  a new resistor between `pin` of `part` and everything that pin was wired to. `links` are the
 *                           ids of the wires touching that pin when the proposal was made (stale check). Offered only
 *                           when those are schematic/jumper wires, never breadboard seats.
 *   swap-pins               exchanges the connections of two pins of a part (e.g. a reversed LED's anode and cathode).
 *                           Offered only when no breadboard seat touches either pin.
 */
export type Rewire =
  | {
      readonly op: "insert-series-resistor";
      readonly part: string;
      readonly ref: string;
      readonly pin: string;
      readonly newRef: string;
      readonly resistance: number;
      readonly power: number;
      readonly links: ReadonlyArray<string>;
    }
  | { readonly op: "swap-pins"; readonly part: string; readonly ref: string; readonly pins: readonly [string, string]; readonly links: ReadonlyArray<string> };

export type ProposedChange = {
  /** Stable: derived from the edits, so the same proposal on the same circuit has the same id. */
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly edits: ReadonlyArray<ParamEdit>;
  readonly rewires?: ReadonlyArray<Rewire>;
};

export type Finding = {
  /** Stable: code + sorted part ids (+ nets when no parts). */
  readonly id: string;
  /** Solver/ERC codes are kept as they are (E-NOGND, W-OPEN…); the assistant's own computed checks start with "AS-". */
  readonly code: string;
  readonly severity: Severity;
  readonly certainty: Certainty;
  readonly title: string;
  /** Part ids. */
  readonly parts: ReadonlyArray<string>;
  /** Net names. */
  readonly nets: ReadonlyArray<string>;
  readonly explanation: string;
  readonly evidence: ReadonlyArray<Evidence>;
  readonly suggestion: string;
  readonly fix?: ProposedChange;
  readonly refs: Refs;
};

export type AcContext = {
  readonly config: AcConfig;
  readonly result: AcResult;
  /** Output net plotted (default: focus net, else "VOUT"). */
  readonly out?: string;
  readonly ref?: string;
};

export type TranContext = {
  readonly config: TranConfig;
  readonly result: TranResult;
  /** Net whose trace is being asked about (default: focus net, else the first non-input net). */
  readonly net?: string;
};

export type AssistContext = {
  readonly doc: CircuitDoc;
  /** A DC result for `doc`. Ignored (re-solved) when its key does not match the document. Solved when absent. */
  readonly dc?: DcResult;
  readonly ac?: AcContext;
  readonly tran?: TranContext;
  /** A digital-logic document: its validation diagnostics become findings. */
  readonly digital?: LogicDoc;
  /** The embedded board id in use (a registry component id), used only for references. */
  readonly board?: string;
  readonly meta?: { readonly name?: string; readonly [k: string]: unknown };
};

export type AnswerStep = { readonly text: string; readonly equation?: string; readonly value?: string };

export type Intent =
  | "led-not-on"
  | "simulation-fails"
  | "node-voltage"
  | "transistor-state"
  | "frequency-response"
  | "resistor-change"
  | "power-dissipation"
  | "waveform"
  | "unsupported";

export type Answer = {
  readonly intent: Intent;
  /** false: the question is outside what the local rule engine implements. */
  readonly supported: boolean;
  readonly summary: string;
  readonly steps: ReadonlyArray<AnswerStep>;
  readonly highlights: { readonly parts: ReadonlyArray<string>; readonly nets: ReadonlyArray<string> };
  readonly findings?: ReadonlyArray<Finding>;
  readonly refs: Refs;
};
