"use client";

// Transient analysis: settings (tStop, tStep, BE/trapezoidal, initial conditions), a waveform editor per independent
// source (DC, step, pulse, sine), Run, then the circuit-driven stored-trace oscilloscope.
//
// The solver runs on the main thread, so a run is bounded twice: at most UI_MAX_POINTS output points (checked before
// starting), and a compute budget of BUDGET_MS enforced through solveTransient's abort signal. A run that hits the
// budget comes back with complete = false and is drawn as a partial trace, marked at the time it stopped.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { TRAN_TEMPLATES } from "@/lib/nexus/circuit/templates-tran";
import { solveTransient, type TranConfig, type TranResult, type Waveform } from "@/lib/nexus/sim/transient";
import { primaryBtn } from "@/components/originkit/ui/build/editor/ui";
import { Diagnostics, MY_BUILD, Panel, QField, Select, SourcePicker, fmt, useBuildCircuit, useResolvedSource, type SourceOption } from "./common";
import TraceScope from "./trace-scope";

const OPTIONS: ReadonlyArray<SourceOption> = TRAN_TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build }));
export const UI_MAX_POINTS = 100_000;
const BUDGET_MS = 1000;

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
  const [result, setResult] = useState<{ r: TranResult; key: string; ms: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const cfgKey = JSON.stringify(cfg);
  const points = cfg.tStop / cfg.tStep;
  const tooMany = !(points <= UI_MAX_POINTS);
  const badTimes = !(cfg.tStop > 0 && cfg.tStep > 0 && cfg.tStep <= cfg.tStop);

  const run = useCallback(() => {
    if (tooMany || badTimes) return;
    setBusy(true);
    setFailure(null);
    // Let the "Computing" state paint before the synchronous solve.
    window.setTimeout(() => {
      const t0 = performance.now();
      const signal = {
        get aborted() {
          return performance.now() - t0 > BUDGET_MS;
        },
      };
      const config: TranConfig = { tStop: cfg.tStop, tStep: cfg.tStep, method: cfg.method, initial: cfg.initial, ...(cfg.initial === "uic" && tpl?.analysis.ic ? { ic: tpl.analysis.ic } : {}), sources: cfg.sources, ...(tpl?.analysis.switchEvents ? { switchEvents: tpl.analysis.switchEvents } : {}) };
      let r: TranResult;
      try {
        r = solveTransient(doc, config, { signal });
      } catch (e) {
        setBusy(false);
        setResult(null);
        setFailure((e as Error).message);
        return;
      }
      setResult({ r, key: cfgKey, ms: performance.now() - t0 });
      setBusy(false);
    }, 30);
  }, [cfg, cfgKey, doc, tpl, tooMany, badTimes]);

  // Templates run once on arrival so a deep link opens on a trace.
  const ran = useRef(false);
  useEffect(() => {
    if (!ran.current && tpl) {
      ran.current = true;
      run();
    }
  }, [run, tpl]);

  const setW = (ref: string, w: Waveform) => setCfg((c) => ({ ...c, sources: { ...c.sources, [ref]: w } }));
  const stale = result && result.key !== cfgKey;
  const r = result?.r;

  return (
    <>
      <Panel
        title="Transient settings"
        aside={
          <button type="button" className={primaryBtn} onClick={run} disabled={busy || tooMany || badTimes} aria-busy={busy}>
            {busy ? "Computing…" : "Run"}
          </button>
        }
      >
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-[var(--space-3)]">
          <QField label="Stop time" value={cfg.tStop} unit="s" min={1e-12} onValue={(v) => setCfg((c) => ({ ...c, tStop: v }))} />
          <QField label="Time step" value={cfg.tStep} unit="s" min={1e-15} onValue={(v) => setCfg((c) => ({ ...c, tStep: v }))} hint={Number.isFinite(points) ? `${Math.round(points).toLocaleString()} points` : undefined} />
          <Select label="Integration" value={cfg.method} onChange={(v) => setCfg((c) => ({ ...c, method: v }))} options={[{ v: "trap", label: "Trapezoidal" }, { v: "be", label: "Backward Euler" }]} />
          <Select
            label="Initial conditions"
            value={cfg.initial}
            onChange={(v) => setCfg((c) => ({ ...c, initial: v }))}
            options={[{ v: "op", label: "DC operating point" }, { v: "zero", label: "All zero" }, ...(tpl?.analysis.ic ? [{ v: "uic" as const, label: `Example ICs (${Object.entries(tpl.analysis.ic).map(([k, v]) => `${k} = ${v}`).join(", ")})` }] : [])]}
          />
        </div>
        {tooMany && <p className="m-0 text-[13px] text-[var(--gold)]">{Number.isFinite(points) ? `${Math.round(points).toLocaleString()} points` : "Too many points"}: the in-page limit is {UI_MAX_POINTS.toLocaleString()}. Raise the time step or shorten the stop time.</p>}
        {badTimes && <p className="m-0 text-[13px] text-[var(--gold)]">Stop time and time step must be positive, with the step no longer than the stop time.</p>}
        {srcParts.length > 0 && (
          <div className="flex flex-col gap-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-3)]">
            <span className="text-[12px] text-[var(--muted)]">Source waveforms (a DC source keeps its part value)</span>
            {srcParts.map((p) => (
              <WaveEditor key={p.ref} refName={p.ref} unit={p.kind === "isource" ? "A" : "V"} w={cfg.sources[p.ref] ?? { kind: "dc" }} onChange={(w) => setW(p.ref, w)} />
            ))}
          </div>
        )}
        <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">
          Runs in this page: up to {UI_MAX_POINTS.toLocaleString()} points and a {BUDGET_MS / 1000} s compute budget. A run that reaches the budget is shown as a partial trace. No step-size error control: keep the step at or below a twentieth of the fastest time constant.
        </p>
      </Panel>
      <Panel title="Oscilloscope · circuit-driven" className="xl:col-span-2" aside={stale ? <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--gold)]">Settings changed: Run again</span> : undefined}>
        {busy && (
          <p role="status" className="m-0 text-[13px] text-[var(--accent)]">
            Computing the transient…
          </p>
        )}
        {failure && <p role="alert" className="m-0 text-[13px] text-[var(--gold)]">The transient solver stopped with an internal error: {failure}</p>}
        {r && (
          <>
            <Diagnostics items={r.diagnostics} />
            {r.time.length > 1 ? (
              <TraceScope key={`${result!.key}|${result!.ms}`} result={r} defaults={tpl?.plot ?? []} name={name} />
            ) : (
              <p className="m-0 text-[13px] text-[var(--muted)]">No trace: the analysis could not start.</p>
            )}
            <p className="m-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
              {r.stats.points.toLocaleString()} points · {r.stats.steps.toLocaleString()} steps ({r.stats.startupSteps} BE start-up, {r.stats.rejected} rejected) · {r.stats.newtonIterations.toLocaleString()} Newton iterations · {fmt(result!.ms / 1000, "s", 3)} compute
            </p>
          </>
        )}
        {!r && !busy && !failure && <p className="m-0 text-[13px] text-[var(--muted)]">Press Run to simulate. The scope shows the solved node voltages; nothing is drawn before a run.</p>}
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
