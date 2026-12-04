"use client";

// State for the Digital Logic lab: the chosen example, its simulator (mutable; a version counter re-renders after
// each change), run/pause at a tick rate, and the probed nets. Clocked examples auto-run unless reduced motion is on.

import { useCallback, useEffect, useMemo, useState } from "react";

import { DIGITAL_EXAMPLES, exampleById, type DigitalExample } from "@/lib/nexus/digital/examples";
import type { Logic } from "@/lib/nexus/digital/logic";
import type { DigitalDiagnostic } from "@/lib/nexus/digital/netlist";
import { createSim, DigitalError, truthTable, type DigitalSim, type LogicTruthTable } from "@/lib/nexus/digital/sim";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";

/** Events allowed per user action before an oscillation is reported. */
export const UI_EVENT_CAP = 3000;
export const RATES = [1, 2, 5, 10, 25, 50] as const;
export const WINDOWS = [32, 64, 128, 256] as const;
const MAX_PROBES = 8;

export const hasClock = (ex: DigitalExample) => ex.doc.elements.some((e) => e.kind === "clock");
export const clockPeriod = (ex: DigitalExample) => ex.doc.elements.find((e) => e.kind === "clock")?.params?.period;

type Boot = { sim: DigitalSim; error: null } | { sim: null; error: ReadonlyArray<DigitalDiagnostic> };

function boot(ex: DigitalExample): Boot {
  try {
    const sim = createSim(ex.doc, { maxEvents: UI_EVENT_CAP });
    sim.settle();
    return { sim, error: null };
  } catch (e) {
    return { sim: null, error: e instanceof DigitalError ? e.diagnostics : [{ code: "unsupported", severity: "error", message: String(e) }] };
  }
}

function defaultProbes(sim: DigitalSim | null, ex: DigitalExample): string[] {
  if (!sim) return [];
  const ids = ex.probes.map((p) => sim.netOf(p)?.id).filter((x): x is string => !!x);
  return [...new Set(ids)];
}

export function useDigitalLab() {
  const reduced = useReducedMotion();
  const [exId, setExId] = useState(DIGITAL_EXAMPLES[0].id);
  const ex = exampleById(exId) ?? DIGITAL_EXAMPLES[0];
  const [state, setState] = useState<{ boot: Boot; key: number }>(() => ({ boot: boot(ex), key: 0 }));
  const sim = state.boot.sim;
  const [, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [probes, setProbes] = useState<string[]>(() => defaultProbes(state.boot.sim, ex));
  const [running, setRunning] = useState(false);
  const [rate, setRate] = useState<number>(10);
  const [windowTicks, setWindowTicks] = useState<number>(64);

  const load = useCallback((e: DigitalExample) => {
    const b = boot(e);
    setState((s) => ({ boot: b, key: s.key + 1 }));
    setProbes(defaultProbes(b.sim, e));
  }, []);

  const select = useCallback(
    (id: string) => {
      const e = exampleById(id);
      if (!e) return;
      setExId(id);
      load(e);
    },
    [load],
  );
  const reset = useCallback(() => load(ex), [load, ex]);

  // auto-run clocked examples, never when reduced motion is on
  useEffect(() => {
    setRunning(hasClock(ex) && !reduced);
  }, [ex, reduced, state.key]);

  useEffect(() => {
    if (!running || !sim) return;
    const hz = Math.min(rate, 25);
    const per = Math.max(1, Math.round(rate / hz));
    const id = window.setInterval(() => {
      if (document.hidden) return;
      sim.step(per);
      bump();
    }, 1000 / hz);
    return () => window.clearInterval(id);
  }, [running, rate, sim, bump]);

  /** After an input change: propagate. Paused or unclocked circuits settle (time advances as gates switch). */
  const propagate = useCallback(() => {
    if (!sim) return;
    if (!running) {
      const r = sim.settle(UI_EVENT_CAP);
      if (r.settled && !hasClock(ex)) sim.step(2); // a little idle time so each change is distinct in the analyser
    }
    bump();
  }, [sim, running, ex, bump]);

  const setInputs = useCallback(
    (values: ReadonlyArray<readonly [string, Logic]>) => {
      if (!sim) return;
      for (const [id, v] of values) sim.setInput(id, v);
      propagate();
    },
    [sim, propagate],
  );

  const toggle = useCallback((id: string) => sim && setInputs([[id, sim.inputValue(id) === 1 ? 0 : 1]]), [sim, setInputs]);

  const step = useCallback(
    (ticks: number) => {
      if (!sim) return;
      sim.step(ticks);
      bump();
    },
    [sim, bump],
  );

  const toggleProbe = useCallback((netId: string) => {
    setProbes((p) => (p.includes(netId) ? p.filter((x) => x !== netId) : p.length >= MAX_PROBES ? [...p.slice(1), netId] : [...p, netId]));
  }, []);

  const table = useMemo<{ table: LogicTruthTable | null; reason: string | null }>(() => {
    if (ex.kind !== "combinational") return { table: null, reason: "This circuit has state (a flip-flop, a clock or a feedback loop), so its outputs depend on history as well as on the inputs. A truth table does not apply." };
    try {
      return { table: truthTable(ex.doc, ex.inputs, ex.outputs), reason: null };
    } catch (e) {
      return { table: null, reason: e instanceof Error ? e.message : String(e) };
    }
  }, [ex]);

  return {
    ex,
    sim,
    bootError: state.boot.error,
    reduced,
    running,
    setRunning,
    rate,
    setRate,
    windowTicks,
    setWindowTicks,
    probes,
    setProbes,
    toggleProbe,
    select,
    reset,
    toggle,
    setInputs,
    step,
    table,
  };
}
