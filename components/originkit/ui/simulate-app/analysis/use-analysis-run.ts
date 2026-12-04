"use client";

// One analysis job at a time in a Web Worker: limits checked before anything is sent, progress, Cancel (terminates the
// worker; the job's runs so far are discarded), a run gate so a late message from an older job is ignored, cleanup on
// unmount, and an in-page fallback (smaller compute budget) when a worker cannot start.

import { useCallback, useEffect, useRef, useState } from "react";

import { ANALYSIS_LIMITS, checkAnalysisJob, createRunGate, handleAnalysisRequest, type AnalysisCost, type AnalysisJob, type AnalysisMessage, type AnalysisResult } from "@/lib/nexus/analysis/run";

export type AnalysisRunState =
  | { readonly status: "idle" }
  | { readonly status: "running"; readonly progress: number; readonly done: number; readonly total: number; readonly startedAt: number }
  | { readonly status: "done"; readonly result: AnalysisResult; readonly ms: number; readonly cost: AnalysisCost; readonly partial: boolean; readonly budgetReached: boolean; readonly where: "worker" | "page"; readonly job: AnalysisJob }
  | { readonly status: "cancelled"; readonly progress: number }
  | { readonly status: "failed"; readonly message: string; readonly errors: ReadonlyArray<string> };

let workerBroken = false;

export function useAnalysisRun() {
  const [state, setState] = useState<AnalysisRunState>({ status: "idle" });
  const gate = useRef(createRunGate());
  const worker = useRef<Worker | null>(null);
  const progress = useRef(0);

  const kill = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);
  useEffect(
    () => () => {
      gate.current.end();
      kill();
    },
    [kill],
  );

  const start = useCallback(
    (job: AnalysisJob) => {
      kill();
      const check = checkAnalysisJob(job);
      if (!check.ok) {
        setState({ status: "failed", message: check.errors.join(" "), errors: check.errors });
        return;
      }
      const id = gate.current.begin();
      progress.current = 0;
      setState({ status: "running", progress: 0, done: 0, total: check.cost.runs, startedAt: performance.now() });
      const onMessage = (m: AnalysisMessage, where: "worker" | "page") => {
        if (!gate.current.accepts(m.id)) return;
        if (m.type === "progress") {
          progress.current = m.fraction;
          setState((s) => (s.status === "running" ? { ...s, progress: m.fraction, done: m.done, total: m.total } : s));
          return;
        }
        gate.current.end(m.id);
        if (where === "worker") kill();
        if (m.type === "done") setState({ status: "done", result: m.result, ms: m.ms, cost: m.cost, partial: m.partial, budgetReached: m.budgetReached, where, job });
        else setState({ status: "failed", message: m.message, errors: m.errors });
      };
      const inPage = () =>
        window.setTimeout(() => {
          if (!gate.current.accepts(id)) return;
          handleAnalysisRequest({ type: "run", id, job, budgetMs: ANALYSIS_LIMITS.mainBudgetMs }, (m) => onMessage(m, "page"));
        }, 30);
      let w: Worker | null = null;
      let heard = false;
      if (typeof Worker !== "undefined" && !workerBroken) {
        try {
          w = new Worker(new URL("./analysis.worker.ts", import.meta.url), { type: "module" });
        } catch {
          w = null;
        }
      }
      if (!w) return void inPage();
      worker.current = w;
      w.onmessage = (e: MessageEvent<AnalysisMessage>) => {
        heard = true;
        onMessage(e.data, "worker");
      };
      w.onerror = (e) => {
        e.preventDefault();
        if (!gate.current.accepts(id)) return;
        kill();
        if (!heard) {
          workerBroken = true;
          inPage();
          return;
        }
        gate.current.end(id);
        setState({ status: "failed", message: `The analysis worker stopped with an error: ${e.message || "no details"}. No result was kept.`, errors: [] });
      };
      w.postMessage({ type: "run", id, job, budgetMs: ANALYSIS_LIMITS.workerBudgetMs });
    },
    [kill],
  );

  const cancel = useCallback(() => {
    if (!gate.current.running) return;
    gate.current.end();
    kill();
    setState((s) => (s.status === "running" ? { status: "cancelled", progress: progress.current } : s));
  }, [kill]);

  return { state, start, cancel };
}
