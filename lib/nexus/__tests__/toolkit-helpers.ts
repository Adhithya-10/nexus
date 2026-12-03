// Shared helpers for the toolkit tests (not a test file itself).
import assert from "node:assert/strict";

import { calculatorDef } from "../toolkit/index.ts";
import type { CalculatorDef, ComputeOk, ComputeResult, SIInputs } from "../toolkit/index.ts";

export function def(id: string): CalculatorDef {
  const d = calculatorDef(id);
  assert.ok(d, `calculator ${id} is defined`);
  return d;
}

export function ok(r: ComputeResult): ComputeOk {
  if (!r.ok) assert.fail(`expected ok, got errors: ${JSON.stringify(r.errors)}`);
  return r;
}

/** Computes and returns one output's SI value. */
export function value(id: string, si: SIInputs, key: string): number {
  const r = ok(def(id).compute(si));
  const o = r.outputs.find((x) => x.key === key);
  assert.ok(o, `output ${key} exists on ${id}`);
  return o.value;
}

export function text(id: string, si: SIInputs, key: string): string | undefined {
  const r = ok(def(id).compute(si));
  return r.outputs.find((x) => x.key === key)?.text;
}

/** Asserts |a − b| ≤ tol (absolute) or relative when rel is true. */
export function near(actual: number, expected: number, tol: number, msg?: string) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ""} expected ${expected} ± ${tol}, got ${actual}`);
}

/** Expects a validation error, optionally on a given field and mentioning a phrase. */
export function fails(id: string, si: SIInputs, key?: string, phrase?: RegExp) {
  const r = def(id).compute(si);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(si)}`);
  if (r.ok) return;
  if (key) assert.ok(r.errors.some((e) => e.key === key), `error on ${key}: ${JSON.stringify(r.errors)}`);
  if (phrase) assert.ok(r.errors.some((e) => phrase.test(e.message)), `message matches ${phrase}: ${JSON.stringify(r.errors)}`);
}
