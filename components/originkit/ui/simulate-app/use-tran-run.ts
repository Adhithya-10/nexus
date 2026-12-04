"use client";

// One transient run at a time, in a Web Worker: progress, Cancel (terminates the worker), cleanup on unmount, and a run
// gate so a late message from an older run never replaces a newer result. Without Worker support the run falls back to
// the page with the smaller point cap and a 1 s budget.

import { useCallback, useEffect, useRef, useState } from "react";

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { checkTranRequest, createRunGate, handleTranRequest, TRAN_RUN_LIMITS, type TranMessage } from "@/lib/nexus/sim/tran-run";
import type { TranConfig, TranResult } from "@/lib/nexus/sim/transient";

export type TranRunState =
  | { readonly status: "idle" }
  | { readonly status: "running"; readonly progress: number; readonly startedAt: number; readonly key: string }
  | { readonly status: "done"; readonly result: TranResult; readonly ms: number; readonly key: string; readonly budgetReached: boolean; readonly where: "worker" | "page" }
  | { readonly status: "cancelled"; readonly progress: number; readonly key: string }
  | { readonly status: "failed"; readonly message: string; readonly key: string };

// Set once a worker fails to start in this page (e.g. a host that rewrites the Worker constructor and drops the
// bundler's bootstrap URL); later runs go straight to the page.
let workerBroken = false;
export const workerSupported = () => typeof window !== "undefined" && typeof Worker !== "undefined" && !workerBroken;

export function useTranRun() {
  const [state, setState] = useState<TranRunState>({ status: "idle" });
  const gate = useRef(createRunGate());
  const worker = useRef<Worker | null>(null);
  const progress = useRef(0);
  // Read after mount so the server render and the first client render agree.
  const [inWorker, setInWorker] = useState(true);
  useEffect(() => setInWorker(workerSupported()), []);

  const kill = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  useEffect(() => () => {
    gate.current.end();
    kill();
  }, [kill]);

  const start = useCallback(
    (doc: CircuitDoc, config: TranConfig, key: string) => {
      // A new run supersedes any run in progress.
      kill();
      const id = gate.current.begin();
      progress.current = 0;
      setState({ status: "running", progress: 0, startedAt: performance.now(), key });

      const onMessage = (m: TranMessage, where: "worker" | "page") => {
        if (!gate.current.accepts(m.id)) return;
        if (m.type === "progress") {
          progress.current = m.fraction;
          setState((s) => (s.status === "running" ? { ...s, progress: m.fraction } : s));
          return;
        }
        gate.current.end(m.id);
        if (where === "worker") kill();
        if (m.type === "done") setState({ status: "done", result: m.result, ms: m.ms, key, budgetReached: m.budgetReached, where });
        else setState({ status: "failed", message: m.message, key });
      };

      const inPage = () => {
        const check = checkTranRequest(doc, config, false);
        if (!check.ok) {
          gate.current.end(id);
          setState({ status: "failed", message: `The background worker is unavailable in this browser, and in the page: ${check.errors.join(" ")}`, key });
          return;
        }
        // After the running state paints.
        window.setTimeout(() => {
          if (!gate.current.accepts(id)) return;
          handleTranRequest({ type: "run", id, doc, config, budgetMs: TRAN_RUN_LIMITS.mainBudgetMs }, (m) => onMessage(m, "page"));
        }, 30);
      };

      let w: Worker | null = null;
      let heard = false;
      if (workerSupported()) {
        try {
          w = new Worker(new URL("./tran.worker.ts", import.meta.url), { type: "module" });
        } catch {
          w = null;
        }
      }
      if (w) {
        worker.current = w;
        w.onmessage = (e: MessageEvent<TranMessage>) => {
          heard = true;
          onMessage(e.data, "worker");
        };
        w.onerror = (e) => {
          e.preventDefault();
          if (!gate.current.accepts(id)) return;
          kill();
          if (!heard) {
            // It never started: remember that and run this request in the page instead.
            workerBroken = true;
            setInWorker(false);
            inPage();
            return;
          }
          gate.current.end(id);
          setState({ status: "failed", message: `The simulation worker stopped with an error: ${e.message || "no details"}. No result was kept.`, key });
        };
        w.onmessageerror = () => {
          if (!gate.current.accepts(id)) return;
          gate.current.end(id);
          kill();
          setState({ status: "failed", message: "The simulation worker sent a result that could not be read.", key });
        };
        w.postMessage({ type: "run", id, doc, config, budgetMs: TRAN_RUN_LIMITS.workerBudgetMs });
        return;
      }
      inPage();
    },
    [kill],
  );

  const cancel = useCallback(() => {
    if (!gate.current.running) return;
    gate.current.end();
    kill();
    setState((s) => (s.status === "running" ? { status: "cancelled", progress: progress.current, key: s.key } : s));
  }, [kill]);

  return { state, start, cancel, inWorker };
}
