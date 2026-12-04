// Circuit health: a summary of diagnose() for a status badge. The status describes what the implemented checks found;
// it is never a statement that a circuit is safe, correct or complete.

import { LESSONS } from "../registry.ts";
import { diagnose } from "./diagnose.ts";
import type { AssistContext, Finding } from "./types.ts";

export type Health = {
  readonly status: "errors" | "warnings" | "notes" | "clear";
  /** e.g. "No issues found by the implemented checks". Never "safe". */
  readonly statusText: string;
  readonly counts: { readonly error: number; readonly warning: number; readonly info: number };
  readonly certainty: { readonly confirmed: number; readonly potential: number };
  readonly findings: ReadonlyArray<Finding>;
  /** Registry lesson slugs that cover the findings, most relevant first. */
  readonly lessons: ReadonlyArray<string>;
  readonly disclaimer: string;
};

export const HEALTH_DISCLAIMER =
  "Results of a fixed set of rule checks and simulations of idealised models on this circuit. Not a safety assessment: real parts have tolerances, ratings and failure modes the models leave out.";

/**
 * Lesson slugs referenced by the findings, most relevant first: each finding lists its lessons primary first, so a
 * finding's k-th lesson scores 1/(k+1). Ties fall back to registry order.
 */
export function lessonsFor(findings: ReadonlyArray<Finding>): string[] {
  const order = new Map(LESSONS.map((l, i) => [l.slug, i]));
  const count = new Map<string, number>();
  for (const f of findings) f.refs.lessons.forEach((l, k) => order.has(l) && count.set(l, (count.get(l) ?? 0) + 1 / (k + 1)));
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || order.get(a)! - order.get(b)!);
}

export function circuitHealth(ctx: AssistContext, findings: ReadonlyArray<Finding> = diagnose(ctx)): Health {
  const counts = { error: 0, warning: 0, info: 0 };
  const certainty = { confirmed: 0, potential: 0 };
  for (const f of findings) {
    counts[f.severity]++;
    certainty[f.certainty]++;
  }
  const status = counts.error ? "errors" : counts.warning ? "warnings" : counts.info ? "notes" : "clear";
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const statusText =
    status === "errors"
      ? `${n(counts.error, "error")} found by the implemented checks`
      : status === "warnings"
        ? `${n(counts.warning, "warning")} found by the implemented checks`
        : status === "notes"
          ? `Only informational notes (${counts.info}) from the implemented checks`
          : "No issues found by the implemented checks";
  return { status, statusText, counts, certainty, findings, lessons: lessonsFor(findings), disclaimer: HEALTH_DISCLAIMER };
}
