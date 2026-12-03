"use client";

// Browser bindings for lib/nexus/storage: one in-memory copy per store, kept in step across tabs (storage event),
// read through useSyncExternalStore so server render and first client render agree (fallback first, saved after).

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type { ProgressDoc } from "@/lib/nexus/models";
import {
  PREFS,
  PROGRESS,
  RECENT,
  pushRecent,
  read,
  updateLesson,
  write,
  type Prefs,
  type RecentItem,
  type StoreSpec,
} from "@/lib/nexus/storage";

type Entry<T> = { value: T; loaded: boolean; listeners: Set<() => void> };
const entries = new Map<string, Entry<unknown>>();

function entry<T>(spec: StoreSpec<T>): Entry<T> {
  let e = entries.get(spec.key) as Entry<T> | undefined;
  if (!e) {
    e = { value: spec.fallback, loaded: false, listeners: new Set() };
    entries.set(spec.key, e as Entry<unknown>);
  }
  if (!e.loaded && typeof window !== "undefined") {
    e.value = read(spec, window.localStorage);
    e.loaded = true;
  }
  return e;
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (ev) => {
    for (const spec of [PREFS, PROGRESS, RECENT] as StoreSpec<unknown>[]) {
      if (ev.key !== spec.key) continue;
      const e = entry(spec);
      e.value = read(spec, window.localStorage);
      e.listeners.forEach((l) => l());
    }
  });
}

export function useStore<T>(spec: StoreSpec<T>): [T, (next: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (cb: () => void) => {
      const e = entry(spec);
      e.listeners.add(cb);
      return () => e.listeners.delete(cb);
    },
    [spec],
  );
  const value = useSyncExternalStore(
    subscribe,
    () => entry(spec).value,
    () => spec.fallback,
  );
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const e = entry(spec);
      e.value = typeof next === "function" ? (next as (p: T) => T)(e.value) : next;
      write(spec, window.localStorage, e.value);
      e.listeners.forEach((l) => l());
    },
    [spec],
  );
  return [value, set];
}

export const usePrefs = () => useStore<Prefs>(PREFS);
export const useProgress = () => useStore<ProgressDoc>(PROGRESS);
export const useRecent = () => useStore<ReadonlyArray<RecentItem>>(RECENT);

/** Marks part of a lesson reached / a quiz score / completion. */
export function useLessonProgress(slug: string) {
  const [doc, setDoc] = useProgress();
  const update = useCallback(
    (patch: Parameters<typeof updateLesson>[2]) => setDoc((d) => updateLesson(d, slug, patch)),
    [setDoc, slug],
  );
  return { progress: doc.lessons[slug], update };
}

/** Records a visit in the Recent list once per mount. */
export function useTrackRecent(item: Omit<RecentItem, "at"> | null) {
  const [, setRecent] = useRecent();
  const key = item ? `${item.kind}:${item.id}` : "";
  useEffect(() => {
    if (item) setRecent((list) => pushRecent(list, item));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** True when animation should be minimised: the setting, or the OS preference when the setting is "system". */
export function useReducedMotion(): boolean {
  const [prefs] = usePrefs();
  const [os, setOs] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setOs(mq.matches);
    const on = () => setOs(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return prefs.reducedMotion === "on" || (prefs.reducedMotion === "system" && os);
}
