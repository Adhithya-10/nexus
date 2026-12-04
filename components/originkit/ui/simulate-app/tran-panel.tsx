"use client";

// Transient analysis: settings (tStop, tStep, BE/trapezoidal, initial conditions), a waveform editor per independent
// source (DC, step, pulse, sine), Run, then the circuit-driven stored-trace oscilloscope.
//
// The solve runs in a Web Worker (use-tran-run.ts) with live progress and Cancel; a newer run always supersedes an
// older one. Requests are checked first against the point and memory limits (lib/nexus/sim/tran-run.ts). Without
// Worker support it runs in the page with a smaller point cap and a 1 s budget. A run that reaches its compute budget
// is drawn as a partial trace, marked at the time it stopped.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { TRAN_TEMPLATES } from "@/lib/nexus/circuit/templates-tran";
import { checkTranRequest, TRAN_RUN_LIMITS } from "@/lib/nexus/sim/tran-run";
import type { TranConfig, Waveform } from "@/lib/nexus/sim/transient";
import { primaryBtn } from "@/components/originkit/ui/build/editor/ui";
import { Diagnostics, MY_BUILD, Panel, QField, Select, SourcePicker, fmt, useBuildCircuit, useResolvedSource, type SourceOption } from "./common";
import TraceScope from "./trace-scope";
import { useTranRun } from "./use-tran-run";

const OPTIONS: ReadonlyArray<SourceOption> = TRAN_TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build }));

type WKind = Waveform["kind"];
type Cfg = { tStop: number; tStep: number; method: "be" | "trap"; initial: "op" | "zero" | "uic"; sources: Record<string, Waveform> };

const fresh = (kind: WKind, unitVal: number): Waveform => {
  switch (kind) {
    case "step":
      return { kind, v0: 0, v1: unitVal || 5, tDelay: 0, tRise: 0 };
    case "pulse":
      return { kind, v1: 0, v2: unitVal || 5, td: 0, tr: 1e-6, tf: 1e-6, pw: 499e-6, per: 1e-3 };
    case "sine":
      return { kind, vo: 0, va: unitVal || 1, freq: 1e3, td: 0, phaseDeg: 0 };
    case "pwl":
      return { kind, points: [[0, 0]] };
    default:
      return { kind: "dc" };
  }
};

export default function TranPanel({ example, onExample }: { example: string | null; onExample: (id: string) => void }) {
  const build = useBuildCircuit();
  const source = useResolvedSource(OPTIONS, example, build);
  const tpl = TRAN_TEMPLATES.find((t) => t.id === source.template);
  return (
    <div className="grid min-w-0 gap-[var(--space-4)] xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
        <SourcePicker
          options={OPTIONS}
          value={source.template ?? MY_BUILD}
          onChange={onExample}
          source={source}
          build={build}
          editable={() => false}
          footer={tpl && <p className="m-0 border-t border-[var(--border)] pt-[var(--space-3)] text-[12.5px] leading-[1.55] text-[var(--muted)]">Expected: {tpl.expect}</p>}
        />
      </div>
      {source.doc ? (
        <TranAnalysis key={source.key} doc={source.doc} template={source.template} name={source.name} />
      ) : (
        <Panel title="Transient">
          <p className="m-0 text-[13px] text-[var(--muted)]">Choose a circuit to simulate.</p>
        </Panel>
      )}
    </div>
  );
}

function TranAnalysis({ doc, template, name }: { doc: CircuitDoc; template: string | null; name: string }) {
  const tpl = TRAN_TEMPLATES.find((t) => t.id === template);
  const srcParts = useMemo(() => doc.parts.filter((p) => p.kind === "vsource" || p.kind === "isource"), [doc]);
  const [cfg, setCfg] = useState<Cfg>(() => {
    const a = tpl?.analysis;
    const sources: Record<string, Waveform> = {};
    for (const p of srcParts) sources[p.ref] = a?.sources?.[p.ref] ?? { kind: "dc" };
    return { tStop: a?.tStop ?? 5e-3, tStep: a?.tStep ?? 1e-6, method: a?.method ?? "trap", initial: a?.initial ?? "op", sources };
  });
  const { state, start, cancel, inWorker } = useTranRun();
  const cfgKey = JSON.stringify(cfg);
  const check = useMemo(() => checkTranRequest(doc, cfg, inWorker), [doc, cfg, inWorker]);
  const busy = state.status === "running";

  const run = useCallback(() => {
    if (!check.ok) return;
    const config: TranConfig = { tStop: cfg.tStop, tStep: cfg.tStep, method: cfg.method, initial: cfg.initial, ...(cfg.initial === "uic" && tpl?.analysis.ic ? { ic: tpl.analysis.ic } : {}), sources: cfg.sources, ...(tpl?.analysis.switchEvents ? { switchEvents: tpl.analysis.switchEvents } : {}) };
    start(doc, config, cfgKey);
  }, [cfg, cfgKey, doc, tpl, check.ok, start]);

  // Templates run once on arrival so a deep link opens on a trace.
  // (A timer, cleared on cleanup, so a remount — React's development double mount — never strands a killed run.)
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (!tpl) return;
    const t = window.setTimeout(() => runRef.current(), 0);
    return () => window.clearTimeout(t);
  }, [tpl]);

  // The last completed result stays on screen while a newer run computes, flagged stale when settings differ.
  const [shown, setShown] = useState<Extract<typeof state, { status: "done" }> | null>(null);
  useEffect(() => {
    if (state.status === "done") setShown(state);
  }, [state]);
  const result = shown;
  const failure = state.status === "failed" ? state.message : null;

  const setW = (ref: string, w: Waveform) => setCfg((c) => ({ ...c, sources: { ...c.sources, [ref]: w } }));
  const stale = result && result.key !== cfgKey;
  const r = result?.result;

  return (
    <>
      <Panel
        title="Transient settings"
        aside={
          busy ? (
            <button type="button" className={primaryBtn} onClick={cancel}>
              Cancel
            </button>
          ) : (
            <button type="button" className={primaryBtn} onClick={run} disabled={!check.ok}>
              Run
            </button>
          )
        }
      >
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-[var(--space-3)]">
          <QField label="Stop time" value={cfg.tStop} unit="s" min={1e-12} onValue={(v) => setCfg((c) => ({ ...c, tStop: v }))} />
          <QField label="Time step" value={cfg.tStep} unit="s" min={1e-15} onValue={(v) => setCfg((c) => ({ ...c, tStep: v }))} hint={Number.isFinite(check.points) ? `${check.points.toLocaleString("en")} points` : undefined} />
          <Select label="Integration" value={cfg.method} onChange={(v) => setCfg((c) => ({ ...c, method: v }))} options={[{ v: "trap", label: "Trapezoidal" }, { v: "be", label: "Backward Euler" }]} />
          <Select
            label="Initial conditions"
            value={cfg.initial}
            onChange={(v) => setCfg((c) => ({ ...c, initial: v }))}
            options={[{ v: "op", label: "DC operating point" }, { v: "zero", label: "All zero" }, ...(tpl?.analysis.ic ? [{ v: "uic" as const, label: `Example ICs (${Object.entries(tpl.analysis.ic).map(([k, v]) => `${k} = ${v}`).join(", ")})` }] : [])]}
          />
        </div>
        {check.errors.map((e) => (
          <p key={e} className="m-0 text-[13px] text-[var(--gold)]">
            {e}
          </p>
        ))}
        {srcParts.length > 0 && (
          <div className="flex flex-col gap-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-3)]">
            <span className="text-[12px] text-[var(--muted)]">Source waveforms (a DC source keeps its part value)</span>
            {srcParts.map((p) => (
              <WaveEditor key={p.ref} refName={p.ref} unit={p.kind === "isource" ? "A" : "V"} w={cfg.sources[p.ref] ?? { kind: "dc" }} onChange={(w) => setW(p.ref, w)} />
            ))}
          </div>
        )}
        <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">
          {inWorker
            ? `Runs in a background worker: up to ${TRAN_RUN_LIMITS.workerMaxPoints.toLocaleString("en")} steps, ${TRAN_RUN_LIMITS.maxBytes / 1048576} MB of traces and a ${TRAN_RUN_LIMITS.workerBudgetMs / 1000} s compute budget. Cancel stops it at once and discards that run.`
            : `The background worker is not available here, so the run blocks the page: up to ${TRAN_RUN_LIMITS.mainMaxPoints.toLocaleString("en")} steps and a ${TRAN_RUN_LIMITS.mainBudgetMs / 1000} s compute budget.`}{" "}
          A run that reaches the budget is shown as a partial trace. No step-size error control: keep the step at or below a twentieth of the fastest time constant.
        </p>
      </Panel>
      <Panel title="Oscilloscope · circuit-driven" className="xl:col-span-2" aside={stale ? <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--gold)]">Settings changed: Run again</span> : undefined}>
        {busy && <RunProgress fraction={state.progress} onCancel={cancel} />}
        {state.status === "cancelled" && (
          <p role="status" className="m-0 text-[13px] text-[var(--gold)]">
            Cancelled at {Math.round(state.progress * 100)} %. That run was discarded{result ? "; the trace below is the previous completed run" : ""}.
          </p>
        )}
        {failure && (
          <p role="alert" className="m-0 text-[13px] text-[var(--gold)]">
            {failure}
          </p>
        )}
        {result?.budgetReached && !busy && (
          <p role="status" className="m-0 text-[13px] text-[var(--gold)]">
            The run reached its {(result.where === "worker" ? TRAN_RUN_LIMITS.workerBudgetMs : TRAN_RUN_LIMITS.mainBudgetMs) / 1000} s compute budget at t = {fmt(result.result.failedAt ?? 0, "s", 4)}: the trace is partial.
          </p>
        )}
        {r && (
          <>
            <Diagnostics items={r.diagnostics} />
            {r.time.length > 1 ? (
              <TraceScope key={`${result!.key}|${result!.ms}`} result={r} defaults={tpl?.plot ?? []} name={name} />
            ) : (
              <p className="m-0 text-[13px] text-[var(--muted)]">No trace: the analysis could not start.</p>
            )}
            <p className="m-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
              {r.stats.points.toLocaleString()} points · {r.stats.steps.toLocaleString()} steps ({r.stats.startupSteps} BE start-up, {r.stats.rejected} rejected) · {r.stats.newtonIterations.toLocaleString()} Newton iterations · {fmt(result!.ms / 1000, "s", 3)} compute {result!.where === "worker" ? "in a worker" : "in the page"}
            </p>
          </>
        )}
        {!r && !busy && !failure && state.status !== "cancelled" && <p className="m-0 text-[13px] text-[var(--muted)]">Press Run to simulate. The scope shows the solved node voltages; nothing is drawn before a run.</p>}
      </Panel>
    </>
  );
}

function WaveEditor({ refName, unit, w, onChange }: { refName: string; unit: "V" | "A"; w: Waveform; onChange: (w: Waveform) => void }) {
  const kinds: Array<{ v: WKind; label: string }> = [
    { v: "dc", label: "DC (part value)" },
    { v: "step", label: "Step" },
    { v: "pulse", label: "Pulse" },
    { v: "sine", label: "Sine" },
    ...(w.kind === "pwl" ? [{ v: "pwl" as const, label: "PWL (from example)" }] : []),
  ];
  const f = (label: string, key: string, u: string, min?: number) => (
    <QField key={key} label={label} value={(w as unknown as Record<string, number>)[key] ?? 0} unit={u} min={min} onValue={(v) => onChange({ ...w, [key]: v } as Waveform)} />
  );
  return (
    <fieldset className="m-0 grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,130px),1fr))] gap-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--border)] p-[var(--space-3)]">
      <legend className="px-1 font-[family-name:var(--font-mono)] text-[12px] text-[var(--fg)]">{refName}</legend>
      <Select label="Waveform" value={w.kind} onChange={(k) => onChange(fresh(k, 0))} options={kinds} />
      {w.kind === "step" && [f(`Before (${unit})`, "v0", unit), f(`After (${unit})`, "v1", unit), f("Delay", "tDelay", "s", 0), f("Rise", "tRise", "s", 0)]}
      {w.kind === "pulse" && [f(`Low (${unit})`, "v1", unit), f(`High (${unit})`, "v2", unit), f("Delay", "td", "s", 0), f("Rise", "tr", "s", 0), f("Fall", "tf", "s", 0), f("Width", "pw", "s", 0), f("Period", "per", "s", 0)]}
      {w.kind === "sine" && [f(`Offset (${unit})`, "vo", unit), f(`Amplitude (${unit})`, "va", unit), f("Frequency", "freq", "Hz", 0), f("Delay", "td", "s", 0), f("Phase (°)", "phaseDeg", "")]}
      {w.kind === "pwl" && <p className="col-span-full m-0 text-[12px] text-[var(--muted)]">{w.points.length} points from the example.</p>}
    </fieldset>
  );
}

function RunProgress({ fraction, onCancel }: { fraction: number; onCancel: () => void }) {
  const pct = Math.round(fraction * 100);
  return (
    <div className="flex flex-wrap items-center gap-[var(--space-3)]">
      <div role="progressbar" aria-label="Transient progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-[6px] min-w-[160px] flex-1 overflow-hidden rounded-full bg-[var(--border)]">
        <div className="h-full w-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-150 motion-reduce:transition-none" style={{ transform: `scaleX(${fraction})` }} />
      </div>
      <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--accent)]" aria-live="polite">
        Computing… {pct} % of simulated time
      </span>
      <button type="button" onClick={onCancel} className="min-h-[32px] cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] px-3 text-[12.5px] text-[var(--fg)] transition-colors duration-150 hover:border-[var(--gold)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
        Cancel run
      </button>
    </div>
  );
}
