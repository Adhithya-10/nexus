// NEXUS engineering assistant: a local, deterministic rule engine over the circuit model and the simulators' results.
// Not a language model. See types.ts for the vocabulary (findings, certainty, proposals, answers).

export * from "./types.ts";
export { diagnose, LED_TARGET_CURRENT, LED_TARGET_RANGE } from "./diagnose.ts";
export { ask, classify, suggestQuestions, SUPPORTED_QUESTIONS, UNSUPPORTED_MESSAGE, type Focus } from "./explain.ts";
export {
  ledResistor,
  voltageDivider,
  rcFilter,
  rcTiming,
  npnSwitch,
  powerDissipation,
  pullResistor,
  type Calc,
  type CalcErr,
  type CalcOk,
  type StandardChoice,
  type Target,
  type LedResistorInput,
  type LedResistorResult,
  type DividerInput,
  type DividerResult,
  type RcFilterInput,
  type RcFilterResult,
  type RcTimingInput,
  type RcTimingResult,
  type NpnSwitchInput,
  type NpnSwitchResult,
  type PowerInput,
  type PowerResult,
  type PullInput,
  type PullResult,
} from "./recommend.ts";
export { applyChange, describeValue, insertResistorChange, makeChange, paramChange, previewChange, swapPinsChange, type ApplyResult, type Effect, type Preview } from "./change.ts";
export { LOCAL_PROVIDER, PROVIDERS, providerById, type AssistProvider, type ProviderKind } from "./provider.ts";
export { circuitHealth, lessonsFor, HEALTH_DISCLAIMER, type Health } from "./health.ts";
export { si, refs, dcOf, POWER_RATINGS, ratingFor, vfAt, seriesDiodeCurrent } from "./util.ts";
