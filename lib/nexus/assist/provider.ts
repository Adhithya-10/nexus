// Answer providers. NEXUS ships exactly one: LOCAL_PROVIDER, the deterministic rule engine in this folder, which runs
// entirely on the device, needs no network and no API key, and never sends the circuit anywhere.
//
// The "language-model" kind is RESERVED for a possible future provider. None is implemented or configured, no API
// keys are read or stored, and nothing in NEXUS calls a remote model. If one is ever added it must declare
// kind "language-model" so the UI can label its answers as such and keep them apart from computed findings.

import { ask } from "./explain.ts";
import type { Answer, AssistContext, Level } from "./types.ts";

export type ProviderKind = "local-rules" | "language-model";

export interface AssistProvider {
  readonly id: string;
  readonly label: string;
  readonly kind: ProviderKind;
  /** Whether the provider can answer now (the local engine always can). */
  available(): boolean;
  answer(question: string, ctx: AssistContext, level: Level): Promise<Answer>;
}

export const LOCAL_PROVIDER: AssistProvider = {
  id: "local-rules",
  label: "Local engineering assistant (deterministic rules)",
  kind: "local-rules",
  available: () => true,
  answer: (question, ctx, level) => Promise.resolve(ask(question, ctx, level)),
};

/** Every provider NEXUS knows. Only the local rule engine: no language-model provider is configured. */
export const PROVIDERS: ReadonlyArray<AssistProvider> = [LOCAL_PROVIDER];

export const providerById = (id: string): AssistProvider | undefined => PROVIDERS.find((p) => p.id === id);
