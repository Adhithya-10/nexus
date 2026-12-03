// Undo/redo: a bounded stack of immutable document snapshots. Commands are pure (edit.ts), so a snapshot is exact and
// undo can never drift out of sync with the model. Structural sharing keeps snapshots cheap.

export type History<T> = { readonly past: ReadonlyArray<T>; readonly present: T; readonly future: ReadonlyArray<T> };

export const LIMIT = 200;

export const historyOf = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** Records a new state. No-op when the state is identical (same object). */
export function push<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h;
  const past = [...h.past, h.present];
  return { past: past.length > LIMIT ? past.slice(past.length - LIMIT) : past, present: next, future: [] };
}

/** Replaces the present without an undo step (e.g. the intermediate frames of a drag). */
export const replace = <T>(h: History<T>, next: T): History<T> => ({ ...h, present: next });

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

export const canUndo = <T>(h: History<T>) => h.past.length > 0;
export const canRedo = <T>(h: History<T>) => h.future.length > 0;
