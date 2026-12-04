"use client";

// State for the Project Hub: the library view (re-read from storage after every action, when another tab writes, and
// when the page becomes visible again, e.g. after saving in Build), toasts and load notices.

import { useCallback, useEffect, useRef, useState } from "react";

import { LIBRARY } from "@/lib/nexus/circuit/project";
import { loadLibrary, type LibraryView, type ProjectStore, type Result } from "@/lib/nexus/projects/library";
import type { HubToast } from "./primitives";

export const hubStorage = (): ProjectStore | undefined => {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export function useHub() {
  const [view, setView] = useState<LibraryView | null>(null);
  const [toasts, setToasts] = useState<HubToast[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [available, setAvailable] = useState(true);
  const tid = useRef(0);

  const reload = useCallback(() => {
    const s = hubStorage();
    setAvailable(s !== undefined);
    const v = loadLibrary(s);
    setView(v);
    if (v.notices.length) setNotices((n) => [...n, ...v.notices.filter((x) => !n.includes(x))]);
  }, []);

  useEffect(() => {
    reload();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("nexus.projects.") || e.key === LIBRARY.key) reload();
    };
    const onVisible = () => document.visibilityState === "visible" && reload();
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const notify = useCallback(
    (message: string, tone: HubToast["tone"] = "info", action?: HubToast["action"]) => {
      const id = ++tid.current;
      setToasts((t) => [...t.slice(-3), { id, message, tone, action }]);
      window.setTimeout(() => dismiss(id), action ? 10000 : tone === "error" ? 9000 : 5000);
    },
    [dismiss],
  );

  /** Runs a library action, reloads, and reports its error or notes. Returns the value on success. */
  const run = useCallback(
    <T>(fn: (s: ProjectStore | undefined) => Result<T>, success?: (v: T) => string | null, action?: (v: T) => HubToast["action"]): T | null => {
      const r = fn(hubStorage());
      reload();
      if (!r.ok) {
        notify(r.error, "error");
        return null;
      }
      const msg = success?.(r.value);
      if (msg) notify(msg, "info", action?.(r.value));
      for (const n of r.notes) notify(n, "warn");
      return r.value;
    },
    [reload, notify],
  );

  return { view, available, reload, toasts, dismiss, notify, run, notices, clearNotices: () => setNotices([]) };
}

export type Hub = ReturnType<typeof useHub>;
