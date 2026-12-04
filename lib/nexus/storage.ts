// Versioned local persistence. Each store is { v: number, data: T } under one key. Reading is defensive: missing,
// unparsable, wrong-shaped or future-version data falls back to the default; older versions run through `migrate`.
// Pure logic is separated from the browser so it is testable under node (pass any Storage-like object).

import type { LessonProgress, ProgressDoc } from "./models.ts";

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type StoreSpec<T> = {
  readonly key: string;
  readonly version: number;
  readonly fallback: T;
  /** Validates and normalises the current version's data; return undefined to reject it. */
  readonly validate: (data: unknown) => T | undefined;
  /** Upgrades data saved by an older version; return undefined to discard. */
  readonly migrate?: (data: unknown, from: number) => T | undefined;
};

export function decode<T>(spec: StoreSpec<T>, raw: string | null): T {
  if (raw === null) return spec.fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return spec.fallback;
  }
  if (typeof parsed !== "object" || parsed === null || !("v" in parsed) || !("data" in parsed)) return spec.fallback;
  const { v, data } = parsed as { v: unknown; data: unknown };
  if (typeof v !== "number" || !Number.isInteger(v)) return spec.fallback;
  if (v === spec.version) return spec.validate(data) ?? spec.fallback;
  if (v < spec.version && spec.migrate) return spec.migrate(data, v) ?? spec.fallback;
  return spec.fallback;
}

export function encode<T>(spec: StoreSpec<T>, data: T): string {
  return JSON.stringify({ v: spec.version, data });
}

export function read<T>(spec: StoreSpec<T>, storage: StorageLike | undefined): T {
  if (!storage) return spec.fallback;
  try {
    return decode(spec, storage.getItem(spec.key));
  } catch {
    return spec.fallback;
  }
}

/** Suffix of the key that keeps a copy of stored data this app could not read, before it was replaced. */
export const DAMAGED_SUFFIX = ".damaged";

/** True when a stored string exists but can't be used as-is: not JSON, the wrong shape, rejected, or from a newer version. */
export function unreadable<T>(spec: StoreSpec<T>, raw: string | null): boolean {
  if (raw === null) return false;
  try {
    const p = JSON.parse(raw) as unknown;
    if (typeof p !== "object" || p === null || !("v" in p) || !("data" in p)) return true;
    const { v, data } = p as { v: unknown; data: unknown };
    if (typeof v !== "number" || !Number.isInteger(v) || v > spec.version) return true;
    if (v === spec.version) return spec.validate(data) === undefined;
    return !spec.migrate || spec.migrate(data, v) === undefined;
  } catch {
    return true;
  }
}

export function write<T>(spec: StoreSpec<T>, storage: StorageLike | undefined, data: T): void {
  if (!storage) return;
  try {
    // Never replace data we could not read without keeping it: the first unreadable copy goes to <key>.damaged.
    const prev = storage.getItem(spec.key);
    if (unreadable(spec, prev) && storage.getItem(spec.key + DAMAGED_SUFFIX) === null) storage.setItem(spec.key + DAMAGED_SUFFIX, prev!);
    storage.setItem(spec.key, encode(spec, data));
  } catch {
    // Quota or privacy mode: persistence is best-effort.
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

// ---------- Workspace preferences ----------

export type Prefs = {
  readonly sidebarCollapsed: boolean;
  readonly inspectorOpen: boolean;
  readonly showGrid: boolean;
  readonly reducedMotion: "system" | "on" | "off";
  readonly density: "comfortable" | "compact";
  /** Significant figures for numeric readouts. */
  readonly digits: 3 | 4 | 5;
  /** The workspace's getting-started guide was dismissed (Phase 14). Older stores without it read as false. */
  readonly introDismissed: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  sidebarCollapsed: false,
  inspectorOpen: true,
  showGrid: true,
  reducedMotion: "system",
  density: "comfortable",
  digits: 4,
  introDismissed: false,
};

export const PREFS: StoreSpec<Prefs> = {
  key: "nexus.prefs",
  version: 1,
  fallback: DEFAULT_PREFS,
  validate: (d) => {
    if (!isObj(d)) return undefined;
    const pick = <K extends keyof Prefs>(k: K, ok: (x: unknown) => boolean): Prefs[K] =>
      ok(d[k]) ? (d[k] as Prefs[K]) : DEFAULT_PREFS[k];
    const bool = (x: unknown) => typeof x === "boolean";
    return {
      sidebarCollapsed: pick("sidebarCollapsed", bool),
      inspectorOpen: pick("inspectorOpen", bool),
      showGrid: pick("showGrid", bool),
      reducedMotion: pick("reducedMotion", (x) => x === "system" || x === "on" || x === "off"),
      density: pick("density", (x) => x === "comfortable" || x === "compact"),
      digits: pick("digits", (x) => x === 3 || x === 4 || x === 5),
      introDismissed: pick("introDismissed", bool),
    };
  },
};

// ---------- Learning progress ----------

export const PROGRESS: StoreSpec<ProgressDoc> = {
  key: "nexus.progress",
  version: 1,
  fallback: { lessons: {} },
  validate: (d) => {
    if (!isObj(d) || !isObj(d.lessons)) return undefined;
    const lessons: Record<string, LessonProgress> = {};
    for (const [slug, p] of Object.entries(d.lessons)) {
      if (!isObj(p)) continue;
      const quiz = typeof p.quizBest === "number" && p.quizBest >= 0 && p.quizBest <= 1 ? p.quizBest : null;
      lessons[slug] = {
        visited: p.visited === true,
        parts: Array.isArray(p.parts) ? p.parts.filter((x): x is string => typeof x === "string") : [],
        quizBest: quiz,
        completed: p.completed === true,
        updatedAt: typeof p.updatedAt === "string" ? p.updatedAt : new Date(0).toISOString(),
      };
    }
    return { lessons };
  },
};

export function lessonProgress(doc: ProgressDoc, slug: string): LessonProgress {
  return doc.lessons[slug] ?? { visited: false, parts: [], quizBest: null, completed: false, updatedAt: new Date(0).toISOString() };
}

/** Returns a new doc with the lesson's progress merged (parts union, best quiz score kept). */
export function updateLesson(doc: ProgressDoc, slug: string, patch: Partial<LessonProgress>, now = new Date()): ProgressDoc {
  const prev = lessonProgress(doc, slug);
  const parts = Array.from(new Set([...prev.parts, ...(patch.parts ?? [])]));
  const quizBest =
    patch.quizBest === undefined || patch.quizBest === null ? prev.quizBest : Math.max(prev.quizBest ?? 0, patch.quizBest);
  const next: LessonProgress = {
    visited: prev.visited || patch.visited === true,
    parts,
    quizBest,
    completed: prev.completed || patch.completed === true,
    updatedAt: now.toISOString(),
  };
  return { lessons: { ...doc.lessons, [slug]: next } };
}

// ---------- Recent tools ----------

export type RecentItem = { readonly kind: "lesson" | "component" | "calculator" | "instrument" | "page"; readonly id: string; readonly title: string; readonly href: string; readonly at: string };

export const RECENT: StoreSpec<ReadonlyArray<RecentItem>> = {
  key: "nexus.recent",
  version: 1,
  fallback: [],
  validate: (d) =>
    Array.isArray(d)
      ? d
          .filter(
            (x): x is RecentItem =>
              isObj(x) && typeof x.id === "string" && typeof x.title === "string" && typeof x.href === "string" && typeof x.at === "string" &&
              (x.kind === "lesson" || x.kind === "component" || x.kind === "calculator" || x.kind === "instrument" || x.kind === "page") &&
              x.href.startsWith("/"),
          )
          .slice(0, 12)
      : undefined,
};

export function pushRecent(list: ReadonlyArray<RecentItem>, item: Omit<RecentItem, "at">, now = new Date()): RecentItem[] {
  return [{ ...item, at: now.toISOString() }, ...list.filter((x) => !(x.kind === item.kind && x.id === item.id))].slice(0, 12);
}
