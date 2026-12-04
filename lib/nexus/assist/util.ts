// Shared helpers for the assistant: SI formatting, registry references, the DC result for a context (re-solved when
// stale), standard power ratings and the LED model's forward voltage. Pure TypeScript, deterministic.

import type { CircuitDoc, Part } from "../circuit/model.ts";
import { specOf, VT_27C, type DiodeModel } from "../circuit/parts.ts";
import { COMPONENT_IDS, LESSONS } from "../registry.ts";
import { electricalKey, solveDc, type DcResult } from "../sim/dc.ts";
import type { AssistContext, Level, Refs } from "./types.ts";

// ---------- Formatting ----------

const PREFIXES: ReadonlyArray<readonly [number, string]> = [
  [1e9, "G"],
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
];

/** Engineering notation with an SI prefix and `digits` significant figures: si(0.0102, "A") → "10.2 mA". */
export function si(v: number, unit: string, digits = 4): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return `0 ${unit}`.trim();
  const a = Math.abs(v);
  if (a < 1e-12 * (1 - 5e-13)) return `${v.toExponential(digits - 1)} ${unit}`.trim();
  const [scale, prefix] = PREFIXES.find(([s]) => a >= s * (1 - 5e-13)) ?? PREFIXES[PREFIXES.length - 1];
  return `${Number((v / scale).toPrecision(digits))} ${prefix}${unit}`.trim();
}

export const pct = (x: number, digits = 3) => `${Number((x * 100).toPrecision(digits))} %`;
export const num = (x: number, digits = 4) => String(Number(x.toPrecision(digits)));

/** Picks the wording for a level; the numbers passed in are the same for every level. */
export const say = (level: Level, w: { readonly beginner: string; readonly intermediate: string; readonly professional: string }) => w[level];

// ---------- References (only ids that exist in the registry) ----------

const LESSON_IDS = new Set(LESSONS.filter((l) => l.stage === "available").map((l) => l.slug));
const COMPONENTS = new Set<string>(COMPONENT_IDS);

export function refs(lessons: ReadonlyArray<string> = [], components: ReadonlyArray<string> = []): Refs {
  return { lessons: [...new Set(lessons.filter((l) => LESSON_IDS.has(l)))], components: [...new Set(components.filter((c) => COMPONENTS.has(c)))] };
}

export function mergeRefs(...rs: ReadonlyArray<Refs>): Refs {
  return refs(
    rs.flatMap((r) => r.lessons),
    rs.flatMap((r) => r.components),
  );
}

/** The registry component id a part kind links to, if any. */
export function componentOfKind(kind: string): string | undefined {
  const c = specOf(kind)?.component;
  return c && COMPONENTS.has(c) ? c : undefined;
}

export const componentsOf = (parts: ReadonlyArray<Part | undefined>): string[] => parts.map((p) => (p ? componentOfKind(p.kind) : undefined)).filter((c): c is string => !!c);

// ---------- DC result for a context ----------

const cache = new WeakMap<CircuitDoc, DcResult>();

/** The context's DC result if it belongs to this document (same electrical key), else a fresh solve (memoised per doc). */
export function dcOf(ctx: AssistContext): DcResult {
  if (ctx.dc && ctx.dc.key === electricalKey(ctx.doc)) return ctx.dc;
  const hit = cache.get(ctx.doc);
  if (hit) return hit;
  const r = solveDc(ctx.doc);
  cache.set(ctx.doc, r);
  return r;
}

// ---------- Ratings and device math ----------

/** Common resistor power ratings, W. */
export const POWER_RATINGS: ReadonlyArray<number> = [0.0625, 0.125, 0.25, 0.5, 1, 2, 3, 5, 10, 25, 50];

/** The smallest common rating ≥ margin·P, or null above 50 W. */
export const ratingFor = (p: number, margin = 2): number | null => POWER_RATINGS.find((r) => r >= margin * p * (1 - 1e-12)) ?? null;

/** Forward voltage of a diode model at current I (Shockley with series resistance): n·Vt·ln(I/Is + 1) + I·Rs. */
export const vfAt = (m: DiodeModel, i: number): number => m.n * VT_27C * Math.log1p(i / m.is) + i * m.rs;

/**
 * The current of a diode model in series with R across a fixed voltage V: the root of vfAt(I) + I·R = V (bisection,
 * monotonic). 0 when V ≤ 0.
 */
export function seriesDiodeCurrent(m: DiodeModel, r: number, v: number): number {
  if (!(v > 0)) return 0;
  let lo = 0;
  let hi = v / Math.max(r + m.rs, 1e-9);
  for (let k = 0; k < 200; k++) {
    const mid = 0.5 * (lo + hi);
    if (vfAt(m, mid) + mid * r > v) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

/** Natural sort for refs and net names (R2 before R10). */
export const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 } as const;
