"use client";

// Simulate → Analysis: parameter sweeps, tolerance (corners + samples), seeded Monte Carlo, sensitivity, standard-value
// optimisation and a power/thermal summary, all on one circuit (an example or the Build autosave) and all computed by
// the real DC/AC/transient solvers (lib/nexus/analysis). Multi-run jobs run in a Web Worker with progress and Cancel.
// Nothing here edits a circuit: a chosen optimisation result goes to Build as a proposal that Build asks to confirm.

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";

import {
  listSweepable,
  metricLabel,
  monteCarloCsv,
  powerReport,
  sweepCsv,
  toleranceCsv,
  type AnalysisJob,
  type AnalysisSetup,
  type Metric,
  type MonteCarloResult,
  type ParamRef,
  type SensitivityResult,
  type StandardSearchResult,
  type Stats,
  type SweepResult,
  type ToleranceResult,
  type ToleranceSpec,
} from "@/lib/nexus/analysis";
import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { buildNetlist } from "@/lib/nexus/circuit/nets";
import { specOf } from "@/lib/nexus/circuit/parts";
import { TEMPLATES } from "@/lib/nexus/circuit/templates";
import { AC_TEMPLATES } from "@/lib/nexus/circuit/templates-ac";
import { TRAN_TEMPLATES } from "@/lib/nexus/circuit/templates-tran";
import type { ESeries } from "@/lib/nexus/eseries";
import { solveDc } from "@/lib/nexus/sim/dc";
import { OriginBadge } from "@/components/originkit/ui/shell/controls";
import { download, fileSafe, panelBtn } from "@/components/originkit/ui/build/editor/ui";
import { MY_BUILD, Panel, SourcePicker, fmt, useBuildCircuit, useResolvedSource, type SourceOption } from "../common";
import { HistogramPlot, LinePlot, RankedBars, ScatterPlot, ramp } from "./plots";
import { useAnalysisRun } from "./use-analysis-run";

const OPTIONS: ReadonlyArray<SourceOption> = [
  ...TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build })),
  ...AC_TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build })),
  ...TRAN_TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build })),
];

type Kind = "sweep" | "tolerance" | "montecarlo" | "sensitivity" | "optimize" | "power";
const KINDS: ReadonlyArray<{ v: Kind; label: string }> = [
  { v: "sweep", label: "Parameter sweep" },
  { v: "tolerance", label: "Tolerance" },
  { v: "montecarlo", label: "Monte Carlo" },
  { v: "sensitivity", label: "Sensitivity" },
  { v: "optimize", label: "Optimise" },
  { v: "power", label: "Power & thermal" },
];

const field = "h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)] outline-none focus-visible:border-[var(--accent)]";
const primary = "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-transparent bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-fg)] hover:bg-[#67e8f9] disabled:opacity-50";
const th = "px-2 py-1.5 text-left font-normal text-[var(--muted)]";
const td = "whitespace-nowrap px-2 py-1.5 font-[family-name:var(--font-mono)] tabular-nums";

function setupFor(doc: CircuitDoc, template: string | null): AnalysisSetup {
  const ac = AC_TEMPLATES.find((t) => t.id === template);
  if (ac) return { ac: ac.analysis };
  const tr = TRAN_TEMPLATES.find((t) => t.id === template);
  if (tr) return { tran: tr.analysis };
  const v = doc.parts.find((p) => p.kind === "vsource");
  return v ? { ac: { sweep: { kind: "log", start: 1, stop: 1e6, points: 20 }, stimulus: [{ sourceRef: v.ref, magnitude: 1, phaseDeg: 0 }] } } : {};
}

type MetricOpt = { id: string; label: string; metric: Metric };
function metricOptions(doc: CircuitDoc, setup: AnalysisSetup, acF: number, template: string | null): MetricOpt[] {
  const nl = buildNetlist(doc);
  const nets = nl.nets.filter((n) => !n.ground).map((n) => n.name);
  const named = nets.filter((n) => !/^N\d+$/.test(n));
  const out: MetricOpt[] = [];
  const add = (m: Metric) => out.push({ id: JSON.stringify(m), label: metricLabel(m), metric: m });
  for (const n of [...named, ...nets.filter((x) => !named.includes(x))]) add({ kind: "dc-voltage", net: n });
  for (const p of doc.parts) {
    const s = specOf(p.kind);
    if (!s || s.sim !== "supported" || p.kind === "ground" || p.kind === "label") continue;
    add({ kind: "dc-current", part: p.ref });
    if (p.kind !== "vsource" && p.kind !== "isource") add({ kind: "dc-power", part: p.ref });
  }
  if (setup.ac && setup.ac.sweep.kind !== "point") {
    for (const n of named.length ? named : nets) {
      add({ kind: "ac-cutoff", out: n, refine: true });
      add({ kind: "ac-peak-freq", out: n });
      add({ kind: "ac-mag-db", out: n, f: acF });
      add({ kind: "ac-phase", out: n, f: acF });
    }
  }
  if (setup.tran) {
    const plot = TRAN_TEMPLATES.find((t) => t.id === template)?.plot ?? named;
    for (const n of plot) {
      add({ kind: "tran-final", signal: { kind: "v", net: n } });
      add({ kind: "tran-vpp", signal: { kind: "v", net: n } });
      add({ kind: "tran-rise", signal: { kind: "v", net: n } });
      add({ kind: "tran-value", signal: { kind: "v", net: n }, t: setup.tran.tStop / 5 });
    }
  }
  return out;
}

// Blank means missing (Number("") would silently read as 0).
const parseNum = (s: string) => {
  if (!s.trim()) return NaN;
  const v = Number(s.replace(/,/g, "."));
  return Number.isFinite(v) ? v : NaN;
};

// ---------- Saved configurations ----------

type Saved = { name: string; kind: Kind; source: string; at: string; config: Record<string, unknown> };
const SAVED_KEY = "nexus.analysis.saved";
const readSaved = (): Saved[] => {
  try {
    const o = JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? "null") as { v?: number; data?: Saved[] } | null;
    return o?.v === 1 && Array.isArray(o.data) ? o.data.filter((x) => x && typeof x.name === "string" && typeof x.kind === "string") : [];
  } catch {
    return [];
  }
};

export default function AnalysisLab({ example, onExample }: { example: string | null; onExample: (id: string) => void }) {
  const build = useBuildCircuit();
  const source = useResolvedSource(OPTIONS, example ?? "divider", build);
  return (
    <div className="@container min-w-0"><div className="grid min-w-0 gap-[var(--space-4)] @5xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
        <SourcePicker options={OPTIONS} value={source.template ?? MY_BUILD} onChange={onExample} source={source} build={build} editable={(id) => OPTIONS.some((o) => o.id === id)} />
      </div>
      {source.doc ? (
        <Workspace key={source.key} doc={source.doc} template={source.template} name={source.name} myBuild={!source.template} />
      ) : (
        <Panel title="Analysis">
          <p className="m-0 text-[13px] text-[var(--muted)]">Choose a circuit to analyse.</p>
        </Panel>
      )}
    </div></div>
  );
}

function Workspace({ doc, template, name, myBuild }: { doc: CircuitDoc; template: string | null; name: string; myBuild: boolean }) {
  const [kind, setKind] = useState<Kind>("sweep");
  const setup = useMemo(() => setupFor(doc, template), [doc, template]);
  const [acF, setAcF] = useState(1000);
  const metricOpts = useMemo(() => metricOptions(doc, setup, acF, template), [doc, setup, acF, template]);
  const defaultMetric = useMemo(() => {
    const ac = AC_TEMPLATES.find((t) => t.id === template);
    if (ac) return JSON.stringify({ kind: "ac-cutoff", out: ac.plot.out, refine: true });
    const tr = TRAN_TEMPLATES.find((t) => t.id === template);
    if (tr) return JSON.stringify({ kind: "tran-final", signal: { kind: "v", net: tr.plot[tr.plot.length - 1] } }); // the response, not the source
    return metricOpts[0]?.id ?? "";
  }, [template, metricOpts]);
  const [metricIds, setMetricIds] = useState<string[]>(() => (defaultMetric ? [defaultMetric] : []));
  const metrics = metricIds.map((id) => metricOpts.find((m) => m.id === id)?.metric).filter((m): m is Metric => !!m);
  const params = useMemo(() => listSweepable(doc, setup), [doc, setup]);
  const run = useAnalysisRun();
  const [saved, setSaved] = useState<Saved[]>([]);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  useEffect(() => setSaved(readSaved()), []);

  // Per-kind settings
  const firstR = params.find((p) => p.param.kind === "part" && p.param.key === "resistance") ?? params[0];
  const [sw, setSw] = useState({ param: firstR ? firstR.id : "", scale: "log" as "lin" | "log", start: firstR ? String(firstR.value / 2) : "1", stop: firstR ? String(firstR.value * 2) : "10", count: "9", bode: true });
  const tolDefault = useMemo(() => Object.fromEntries(params.filter((p) => p.param.kind === "part" && ["resistance", "capacitance", "inductance"].includes(p.param.key)).map((p) => [p.id, { on: true, value: p.param.kind === "part" && p.param.key === "resistance" ? "5" : "10", unit: "percent" as "percent" | "absolute", dist: "uniform" as "uniform" | "normal" }])), [params]);
  const [tol, setTol] = useState<Record<string, { on: boolean; value: string; unit: "percent" | "absolute"; dist: "uniform" | "normal" }>>(tolDefault);
  const [tolOpts, setTolOpts] = useState({ corners: true, samples: "200", seed: "1" });
  // Transient runs cost ~5,000 points each, so the default stays under the 2,000,000-point job limit.
  const [mc, setMc] = useState({ samples: TRAN_TEMPLATES.some((t) => t.id === template) ? "200" : "1000", seed: "2026", lo: "", hi: "" });
  const [sens, setSens] = useState<Record<string, boolean>>(() => Object.fromEntries(params.filter((p) => p.param.kind === "part").map((p) => [p.id, true])));
  const [opt, setOpt] = useState({ param: firstR ? firstR.id : "", series: "E24" as ESeries, min: firstR ? String(firstR.value / 10) : "10", max: firstR ? String(firstR.value * 10) : "1e6", objective: "target" as "target" | "min" | "max", target: "" });
  const [thetas, setThetas] = useState<Record<string, string>>({});

  const pRef = (id: string): ParamRef | undefined => params.find((p) => p.id === id)?.param;
  const tolSpecs: ToleranceSpec[] = Object.entries(tol)
    .filter(([, t]) => t.on)
    .map(([id, t]) => ({ param: pRef(id)!, tol: { kind: t.unit, value: parseNum(t.value) }, dist: t.dist }))
    .filter((t) => !!t.param);

  const job = (): AnalysisJob | string => {
    if (!metrics.length && kind !== "optimize") return "Choose at least one output to measure.";
    if (kind === "sweep") {
      const p = pRef(sw.param);
      if (!p) return "Choose a parameter to sweep.";
      const bodeOut = setup.ac && sw.bode ? metrics.find((m) => m.kind.startsWith("ac-")) : undefined;
      return { kind: "sweep", doc, setup, sweep: { param: p, scale: sw.scale, start: parseNum(sw.start), stop: parseNum(sw.stop), count: Math.round(parseNum(sw.count)) }, metrics, ...(bodeOut && "out" in bodeOut ? { bode: { out: bodeOut.out } } : {}) };
    }
    if (kind === "tolerance") {
      if (!tolSpecs.length) return "Give at least one component a tolerance.";
      return { kind: "tolerance", doc, setup, metrics, tolerances: tolSpecs, corners: tolOpts.corners, samples: Math.round(parseNum(tolOpts.samples)) || 0, seed: Math.round(parseNum(tolOpts.seed)) };
    }
    if (kind === "montecarlo") {
      if (!tolSpecs.length) return "Give at least one component a tolerance (Tolerance table below).";
      const lo = mc.lo.trim() ? parseNum(mc.lo) : undefined;
      const hi = mc.hi.trim() ? parseNum(mc.hi) : undefined;
      return { kind: "montecarlo", doc, setup, metrics, tolerances: tolSpecs, samples: Math.round(parseNum(mc.samples)), seed: Math.round(parseNum(mc.seed)), ...(lo !== undefined || hi !== undefined ? { limits: [{ metric: 0, lo, hi }] } : {}) };
    }
    if (kind === "sensitivity") {
      const ps = Object.entries(sens).filter(([, on]) => on).map(([id]) => pRef(id)).filter((x): x is ParamRef => !!x);
      if (!ps.length) return "Choose at least one parameter.";
      return { kind: "sensitivity", doc, setup, metrics, params: ps };
    }
    const p = pRef(opt.param);
    if (!p) return "Choose the component value to optimise.";
    if (!metrics[0]) return "Choose the output to optimise (first selected output).";
    if (opt.objective === "target" && !Number.isFinite(parseNum(opt.target))) return `Enter the target value for ${metricLabel(metrics[0])}.`;
    const objective = opt.objective === "target" ? { kind: "target" as const, target: parseNum(opt.target) } : { kind: opt.objective };
    return { kind: "optimize", problem: "standard-value", input: { doc, setup, param: p, series: opt.series, min: parseNum(opt.min), max: parseNum(opt.max), metric: metrics[0], objective, top: 10 } };
  };

  const configOf = (): Record<string, unknown> => ({ metrics: metricIds, acF, sw, tol, tolOpts, mc, sens, opt, thetas });
  const applyConfig = (c: Record<string, unknown>) => {
    if (Array.isArray(c.metrics)) setMetricIds(c.metrics.filter((x): x is string => typeof x === "string"));
    if (typeof c.acF === "number") setAcF(c.acF);
    if (c.sw) setSw(c.sw as typeof sw);
    if (c.tol) setTol(c.tol as typeof tol);
    if (c.tolOpts) setTolOpts(c.tolOpts as typeof tolOpts);
    if (c.mc) setMc(c.mc as typeof mc);
    if (c.sens) setSens(c.sens as typeof sens);
    if (c.opt) setOpt(c.opt as typeof opt);
    if (c.thetas) setThetas(c.thetas as typeof thetas);
  };

  const st = run.state;
  const busy = st.status === "running";
  const plan = kind === "power" ? null : job();

  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
      <Panel title="Analysis" aside={<OriginBadge origin="circuit-simulation" />}>
        <div role="tablist" aria-label="Analysis type" className="flex flex-wrap gap-1">
          {KINDS.map((k) => (
            <button key={k.v} type="button" role="tab" aria-selected={kind === k.v} onClick={() => setKind(k.v)} className="h-8 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-3 text-[12.5px] text-[var(--muted)] hover:text-[var(--fg)] aria-selected:border-[var(--accent)]/60 aria-selected:bg-[rgba(34,211,238,0.1)] aria-selected:text-[var(--fg)]">
              {k.label}
            </button>
          ))}
        </div>

        {kind !== "power" && (
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="mb-1 text-[12px] text-[var(--muted)]">{kind === "optimize" ? "Output to optimise (the first one selected)" : "Outputs to measure"}</legend>
            <div className="flex max-h-[150px] flex-wrap gap-1.5 overflow-y-auto">
              {metricOpts.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border)] px-2 py-1 text-[12px] text-[var(--fg)] has-[:checked]:border-[var(--accent)]/60 has-[:checked]:bg-[rgba(34,211,238,0.06)]">
                  <input type="checkbox" checked={metricIds.includes(m.id)} onChange={(e) => setMetricIds((ids) => (e.target.checked ? [...ids, m.id] : ids.filter((x) => x !== m.id)))} />
                  {m.label}
                </label>
              ))}
            </div>
            {setup.ac && (
              <label className="flex w-[220px] items-center gap-2 text-[12px] text-[var(--muted)]">
                f for |H| and phase (Hz)
                <input className={`${field} w-[90px]`} defaultValue={acF} onBlur={(e) => { const v = parseNum(e.target.value); if (v > 0) setAcF(v); }} />
              </label>
            )}
          </fieldset>
        )}

        {kind === "sweep" && (
          <div className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-6">
            <label className="col-span-2 flex flex-col gap-1 text-[12px] text-[var(--muted)]">
              Parameter
              <select className={field} value={sw.param} onChange={(e) => { const p = params.find((x) => x.id === e.target.value); setSw({ ...sw, param: e.target.value, start: p ? String(p.value / 2) : sw.start, stop: p ? String(p.value * 2) : sw.stop }); }}>
                {params.map((p) => <option key={p.id} value={p.id}>{p.label} ({fmt(p.value, p.unit)})</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Spacing<select className={field} value={sw.scale} onChange={(e) => setSw({ ...sw, scale: e.target.value as "lin" | "log" })}><option value="lin">Linear</option><option value="log">Logarithmic</option></select></label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Start<input className={field} value={sw.start} onChange={(e) => setSw({ ...sw, start: e.target.value })} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Stop<input className={field} value={sw.stop} onChange={(e) => setSw({ ...sw, stop: e.target.value })} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Samples<input className={field} value={sw.count} inputMode="numeric" onChange={(e) => setSw({ ...sw, count: e.target.value })} /></label>
            {setup.ac && <label className="col-span-2 flex items-center gap-2 text-[12px] text-[var(--muted)]"><input type="checkbox" checked={sw.bode} onChange={(e) => setSw({ ...sw, bode: e.target.checked })} /> Keep each run&rsquo;s Bode curve (overlay)</label>}
          </div>
        )}

        {(kind === "tolerance" || kind === "montecarlo") && (
          <div className="flex flex-col gap-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] border-collapse text-[12.5px]">
                <caption className="sr-only">Component tolerances</caption>
                <thead><tr><th className={th}>Vary</th><th className={th}>Parameter (nominal)</th><th className={th}>Tolerance</th><th className={th}>Type</th><th className={th}>Distribution</th></tr></thead>
                <tbody>
                  {params.filter((p) => p.param.kind === "part").map((p) => {
                    const t = tol[p.id] ?? { on: false, value: "5", unit: "percent" as const, dist: "uniform" as const };
                    const up = (patch: Partial<typeof t>) => setTol((s) => ({ ...s, [p.id]: { ...t, ...patch } }));
                    return (
                      <tr key={p.id} className="border-t border-[var(--border)]">
                        <td className="px-2"><input type="checkbox" aria-label={`Vary ${p.label}`} checked={t.on} onChange={(e) => up({ on: e.target.checked })} /></td>
                        <td className="px-2 py-1 text-[var(--fg)]">{p.label} <span className="text-[var(--muted)]">({fmt(p.value, p.unit)})</span></td>
                        <td className="px-2 py-1"><input aria-label={`${p.label} tolerance`} className={`${field} w-[80px]`} value={t.value} onChange={(e) => up({ value: e.target.value })} /></td>
                        <td className="px-2 py-1"><select aria-label={`${p.label} tolerance type`} className={`${field} min-w-[104px] pr-7`} value={t.unit} onChange={(e) => up({ unit: e.target.value as "percent" | "absolute" })}><option value="percent">± %</option><option value="absolute">± {p.unit || "abs"}</option></select></td>
                        <td className="px-2 py-1"><select aria-label={`${p.label} distribution`} className={`${field} w-[150px]`} value={t.dist} onChange={(e) => up({ dist: e.target.value as "uniform" | "normal" })}><option value="uniform">Uniform</option><option value="normal">Normal (±3σ, truncated)</option></select></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {kind === "tolerance" ? (
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex items-center gap-2 text-[12px] text-[var(--muted)]"><input type="checkbox" checked={tolOpts.corners} onChange={(e) => setTolOpts({ ...tolOpts, corners: e.target.checked })} /> Enumerate all corners (≤ 10 parameters)</label>
                <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Random samples<input className={`${field} w-[100px]`} value={tolOpts.samples} onChange={(e) => setTolOpts({ ...tolOpts, samples: e.target.value })} /></label>
                <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Seed<input className={`${field} w-[100px]`} value={tolOpts.seed} onChange={(e) => setTolOpts({ ...tolOpts, seed: e.target.value })} /></label>
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Samples (≤ 10 000)<input className={`${field} w-[110px]`} value={mc.samples} onChange={(e) => setMc({ ...mc, samples: e.target.value })} /></label>
                <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Seed<input className={`${field} w-[110px]`} value={mc.seed} onChange={(e) => setMc({ ...mc, seed: e.target.value })} /></label>
                <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Lower limit ({metrics[0] ? metricLabel(metrics[0]) : "output 1"})<input className={`${field} w-[130px]`} value={mc.lo} placeholder="none" onChange={(e) => setMc({ ...mc, lo: e.target.value })} /></label>
                <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Upper limit<input className={`${field} w-[130px]`} value={mc.hi} placeholder="none" onChange={(e) => setMc({ ...mc, hi: e.target.value })} /></label>
              </div>
            )}
          </div>
        )}

        {kind === "sensitivity" && (
          <div className="flex flex-wrap gap-1.5">
            {params.filter((p) => p.param.kind === "part").map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--border)] px-2 py-1 text-[12px] text-[var(--fg)]">
                <input type="checkbox" checked={!!sens[p.id]} onChange={(e) => setSens((s) => ({ ...s, [p.id]: e.target.checked }))} />
                {p.label}
              </label>
            ))}
          </div>
        )}

        {kind === "optimize" && (
          <div className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-6">
            <label className="col-span-2 flex flex-col gap-1 text-[12px] text-[var(--muted)]">Component value
              <select className={field} value={opt.param} onChange={(e) => setOpt({ ...opt, param: e.target.value })}>
                {params.filter((p) => p.param.kind === "part" && ["resistance", "capacitance", "inductance"].includes(p.param.key)).map((p) => <option key={p.id} value={p.id}>{p.label} ({fmt(p.value, p.unit)})</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Series<select className={field} value={opt.series} onChange={(e) => setOpt({ ...opt, series: e.target.value as ESeries })}>{(["E6", "E12", "E24", "E96"] as const).map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">From<input className={field} value={opt.min} onChange={(e) => setOpt({ ...opt, min: e.target.value })} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">To<input className={field} value={opt.max} onChange={(e) => setOpt({ ...opt, max: e.target.value })} /></label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Objective<select className={field} value={opt.objective} onChange={(e) => setOpt({ ...opt, objective: e.target.value as "target" | "min" | "max" })}><option value="target">Hit a target</option><option value="min">Minimise</option><option value="max">Maximise</option></select></label>
            {opt.objective === "target" && <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Target ({metrics[0] ? metricLabel(metrics[0]) : "output"})<input className={field} value={opt.target} placeholder="e.g. 3.3" onChange={(e) => setOpt({ ...opt, target: e.target.value })} /></label>}
          </div>
        )}

        {kind !== "power" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
            <button type="button" className={primary} disabled={busy || typeof plan === "string"} onClick={() => typeof plan !== "string" && plan && run.start(plan)}>
              {busy ? "Running…" : "Run analysis"}
            </button>
            {busy && <button type="button" className={panelBtn} onClick={run.cancel}>Cancel</button>}
            {typeof plan === "string" && <span className="text-[12.5px] text-[var(--gold)]">{plan}</span>}
            <span className="ml-auto flex flex-wrap gap-2">
              <button type="button" className={panelBtn} onClick={() => { const n = window.prompt("Name this configuration", `${KINDS.find((k) => k.v === kind)!.label} · ${name}`); if (!n) return; const next = [{ name: n, kind, source: template ?? MY_BUILD, at: new Date().toISOString(), config: configOf() }, ...readSaved()].slice(0, 30); try { window.localStorage.setItem(SAVED_KEY, JSON.stringify({ v: 1, data: next })); setSaved(next); setSaveProblem(null); } catch (err) { setSaveProblem(`The configuration could not be saved in this browser (${(err as Error).message}). Download it instead.`); } }}>Save configuration</button>
              <button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-${kind}-config.json`, JSON.stringify({ schema: "nexus.analysis-config", version: 1, kind, source: template ?? MY_BUILD, config: configOf() }, null, 2), "application/json")}>Download configuration</button>
            </span>
            {saveProblem && <p className="m-0 basis-full text-[12.5px] text-[#ff9aa2]" role="alert">{saveProblem}</p>}
          </div>
        )}
        {saved.filter((s) => s.source === (template ?? MY_BUILD)).length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--muted)]">
            Saved:
            {saved.filter((s) => s.source === (template ?? MY_BUILD)).map((s, i) => (
              <button key={`${s.at}-${i}`} type="button" className="h-7 cursor-pointer rounded-full border border-[var(--border)] bg-transparent px-2.5 text-[11.5px] text-[var(--fg)] hover:border-[var(--accent)]/50" onClick={() => { setKind(s.kind); applyConfig(s.config); }}>
                {s.name}
              </button>
            ))}
          </div>
        )}
        {busy && st.status === "running" && (
          <div className="flex flex-col gap-1" role="status" aria-live="polite">
            <div className="h-1.5 overflow-hidden rounded-full bg-[rgba(242,245,250,0.06)]"><div className="h-full bg-[var(--accent)]" style={{ width: `${Math.round(st.progress * 100)}%` }} /></div>
            <span className="font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">{st.done} / {st.total} runs · {Math.round(st.progress * 100)} %</span>
          </div>
        )}
        {st.status === "cancelled" && <p className="m-0 text-[12.5px] text-[var(--gold)]" role="status">Cancelled at {Math.round(st.progress * 100)} %. No partial result is kept from a cancelled run.</p>}
        {st.status === "failed" && <p className="m-0 text-[12.5px] text-[#ff9aa2]" role="alert">{st.message}</p>}
      </Panel>

      {kind === "power" ? (
        <PowerView doc={doc} thetas={thetas} setThetas={setThetas} />
      ) : st.status === "done" && st.job.kind === (kind === "optimize" ? "optimize" : kind) ? (
        <Results state={st} name={name} myBuild={myBuild} />
      ) : null}
    </div>
  );
}

// ---------- Results ----------

function Meta({ ms, where, partial, budgetReached, solverCalls }: { ms: number; where: string; partial: boolean; budgetReached: boolean; solverCalls: number }) {
  return (
    <p className="m-0 font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">
      {solverCalls.toLocaleString("en")} solver calls · {ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(2)} s`} · {where === "worker" ? "background worker" : "in the page"}
      {partial && <span className="text-[var(--gold)]"> · partial result{budgetReached ? " (compute budget reached)" : ""}</span>}
    </p>
  );
}

function StatsTable({ stats, cols }: { stats: ReadonlyArray<Stats>; cols: ReadonlyArray<{ label: string; unit: string }> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
        <caption className="sr-only">Statistics</caption>
        <thead><tr><th className={th}>Output</th><th className={th}>n</th><th className={th}>Failed</th><th className={th}>Observed min</th><th className={th}>Observed max</th><th className={th}>Mean</th><th className={th}>Std dev</th><th className={th}>p5 / p50 / p95</th></tr></thead>
        <tbody>
          {stats.map((s, k) => (
            <tr key={k} className="border-t border-[var(--border)]">
              <td className="px-2 py-1.5 text-[var(--fg)]">{cols[k].label}</td>
              <td className={td}>{s.n}</td>
              <td className={td}>{s.failed}</td>
              <td className={td}>{fmt(s.min, cols[k].unit, 6)}</td>
              <td className={td}>{fmt(s.max, cols[k].unit, 6)}</td>
              <td className={td}>{fmt(s.mean, cols[k].unit, 6)}</td>
              <td className={td}>{fmt(s.std, cols[k].unit, 4)}</td>
              <td className={td}>{s.percentiles ? `${fmt(s.percentiles.p5, cols[k].unit)} / ${fmt(s.percentiles.p50, cols[k].unit)} / ${fmt(s.percentiles.p95, cols[k].unit)}` : <span className="text-[var(--muted)]" title={s.percentilesReason}>n &lt; 20</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Results({ state, name, myBuild }: { state: Extract<ReturnType<typeof useAnalysisRun>["state"], { status: "done" }>; name: string; myBuild: boolean }) {
  const r = state.result;
  const meta = <Meta ms={state.ms} where={state.where} partial={state.partial} budgetReached={state.budgetReached} solverCalls={(r as { solverCalls: number }).solverCalls} />;
  const [runIdx, setRunIdx] = useState(0);
  if (r.kind === "sweep") {
    const s = r as SweepResult;
    const log = state.job.kind === "sweep" && state.job.sweep.scale === "log";
    const overlays = s.runs.filter((x) => x.bode);
    const cols = ramp(overlays.length);
    const one = s.runs[Math.min(runIdx, s.runs.length - 1)];
    return (
      <Panel title="Sweep results" aside={<button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-sweep.csv`, sweepCsv(s), "text/csv")}>Download CSV</button>}>
        {meta}
        <p className="m-0 text-[12.5px] text-[var(--muted)]">{s.counts.ok} of {s.completed} runs solved{s.counts.solverFailed ? ` · ${s.counts.solverFailed} solver failures` : ""}{s.counts.metricFailed ? ` · ${s.counts.metricFailed} without a value` : ""}.</p>
        {s.metrics.map((m, k) => (
          <LinePlot key={m.id} title={`${m.label} against ${s.param.label}`} series={[{ label: m.label, x: s.values, y: s.runs.map((x) => (x.outputs[k]?.ok ? (x.outputs[k] as { value: number }).value : null)), colour: "#22d3ee", markers: true }]} xLabel={`${s.param.label} (${s.param.unit})`} xUnit={s.param.unit} yLabel={`${m.label} (${m.unit})`} yUnit={m.unit} xLog={log} />
        ))}
        {overlays.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="label">Overlaid response, |H| (dB)</span>
            <LinePlot title="Overlaid Bode magnitudes" series={overlays.map((x, i) => ({ label: `${s.param.label} = ${fmt(x.params[0], s.param.unit)}`, x: x.bode!.f, y: x.bode!.magDb, colour: cols[i] }))} xLabel="Frequency (Hz)" xUnit="Hz" yLabel="|H| (dB)" yUnit="dB" xLog hLines={[]} />
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-[var(--muted)]">{overlays.map((x, i) => <span key={i} className="flex items-center gap-1"><span className="inline-block h-0.5 w-4" style={{ background: cols[i] }} />{fmt(x.params[0], s.param.unit)}</span>)}</div>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">Inspect run
            <select className={`${field} w-[220px]`} value={runIdx} onChange={(e) => setRunIdx(Number(e.target.value))}>{s.runs.map((x, i) => <option key={i} value={i}>#{i + 1} · {fmt(x.params[0], s.param.unit)}</option>)}</select>
          </label>
        </div>
        {one && (
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px]">
            <dt className="text-[var(--muted)]">{s.param.label}</dt><dd className="m-0 font-[family-name:var(--font-mono)]">{fmt(one.params[0], s.param.unit, 6)}</dd>
            {s.metrics.map((m, k) => (<Fragment key={k}><dt className="text-[var(--muted)]">{m.label}</dt><dd className="m-0 font-[family-name:var(--font-mono)]">{one.outputs[k]?.ok ? fmt((one.outputs[k] as { value: number }).value, m.unit, 7) : <span className="text-[var(--gold)]">{(one.outputs[k] as { reason: string })?.reason}</span>}</dd></Fragment>))}
            <dt className="text-[var(--muted)]">Status</dt><dd className="m-0">{one.status}{one.message ? ` · ${one.message}` : ""}</dd>
          </dl>
        )}
      </Panel>
    );
  }
  if (r.kind === "tolerance") {
    const t = r as ToleranceResult;
    return (
      <Panel title="Tolerance results" aside={<button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-tolerance.csv`, toleranceCsv(t), "text/csv")}>Download CSV</button>}>
        {meta}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-[12.5px]">
            <caption className="sr-only">Nominal and corner extremes</caption>
            <thead><tr><th className={th}>Output</th><th className={th}>Nominal</th><th className={th}>Lowest corner</th><th className={th}>Highest corner</th></tr></thead>
            <tbody>
              {t.metrics.map((m, k) => (
                <tr key={m.id} className="border-t border-[var(--border)]">
                  <td className="px-2 py-1.5 text-[var(--fg)]">{m.label}</td>
                  <td className={td}>{t.nominal?.outputs[k]?.ok ? fmt((t.nominal.outputs[k] as { value: number }).value, m.unit, 6) : "—"}</td>
                  <td className={td}>{t.corners.extremes[k] ? fmt(t.corners.extremes[k]!.min, m.unit, 6) : "—"}</td>
                  <td className={td}>{t.corners.extremes[k] ? fmt(t.corners.extremes[k]!.max, m.unit, 6) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="m-0 text-[12px] leading-[1.55] text-[var(--muted)]">{t.corners.enumerated ? `${t.corners.runs.length} corners. ` : `Corners not enumerated: ${t.corners.reason}. `}{t.corners.note}</p>
        {t.sampled && (
          <>
            <StatsTable stats={t.sampled.stats} cols={t.metrics} />
            {t.sampled.stats[0]?.histogram && <HistogramPlot title={`Distribution of ${t.metrics[0].label}`} edges={t.sampled.stats[0].histogram.edges} counts={t.sampled.stats[0].histogram.counts} unit={t.metrics[0].unit} label={`${t.metrics[0].label} (${t.metrics[0].unit})`} nominal={t.nominal?.outputs[0]?.ok ? (t.nominal.outputs[0] as { value: number }).value : null} />}
            <p className="m-0 text-[12px] text-[var(--muted)]">{t.sampled.note} Seed {t.sampled.seed}.</p>
          </>
        )}
        <Assumptions list={t.assumptions} />
      </Panel>
    );
  }
  if (r.kind === "montecarlo") {
    const m = r as MonteCarloResult;
    const s0 = m.stats[0];
    const lim = state.job.kind === "montecarlo" ? state.job.limits?.[0] : undefined;
    const okRuns = m.runs.filter((x) => x.outputs[0]?.ok);
    return (
      <Panel title="Monte Carlo results" aside={<button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-montecarlo-seed${m.seed}.csv`, monteCarloCsv(m), "text/csv")}>Download samples (CSV)</button>}>
        {meta}
        <p className="m-0 text-[12.5px] text-[var(--muted)]">Seed {m.seed} · {m.completed} of {m.samples} samples · {m.counts.ok} solved{m.counts.solverFailed ? `, ${m.counts.solverFailed} solver failures` : ""}{m.counts.metricFailed ? `, ${m.counts.metricFailed} without a value` : ""}. The same seed and settings reproduce these numbers exactly.</p>
        {m.yield && (
          <div className="rounded-[var(--radius-sm)] border border-[var(--accent)]/30 bg-[rgba(34,211,238,0.05)] px-3 py-2.5">
            <span className="label">Estimated yield</span>
            <p className="m-0 mt-1 font-[family-name:var(--font-mono)] text-[15px] text-[var(--fg)]">{m.yield.estimate === null ? "—" : `${(m.yield.estimate * 100).toFixed(2)} %`}{m.yield.interval95 && <span className="text-[12px] text-[var(--muted)]"> (95 % interval {(m.yield.interval95[0] * 100).toFixed(2)}–{(m.yield.interval95[1] * 100).toFixed(2)} %)</span>}</p>
            <p className="m-0 mt-1 text-[12px] text-[var(--muted)]">{m.yield.pass} pass · {m.yield.specFail} outside limits · {m.yield.solverFail} solver failures · {m.yield.metricFail} unmeasurable. {m.yield.note}</p>
          </div>
        )}
        <StatsTable stats={m.stats} cols={m.metrics} />
        {s0?.histogram && <HistogramPlot title={`Histogram of ${m.metrics[0].label}`} edges={s0.histogram.edges} counts={s0.histogram.counts} unit={m.metrics[0].unit} label={`${m.metrics[0].label} (${m.metrics[0].unit})`} limits={[...(lim?.lo !== undefined ? [{ v: lim.lo, label: "lower limit" }] : []), ...(lim?.hi !== undefined ? [{ v: lim.hi, label: "upper limit" }] : [])]} />}
        {m.params[0] && okRuns.length > 0 && <ScatterPlot title={`${m.metrics[0].label} against ${m.params[0].label}`} x={okRuns.map((x) => x.params[0])} y={okRuns.map((x) => (x.outputs[0] as { value: number }).value)} xUnit={m.params[0].unit} yUnit={m.metrics[0].unit} xLabel={`${m.params[0].label} (${m.params[0].unit})`} yLabel={`${m.metrics[0].label} (${m.metrics[0].unit})`} colours={okRuns.map((x) => (x.pass === false ? "rgba(212,166,74,0.85)" : "rgba(34,211,238,0.7)"))} />}
        <p className="m-0 text-[12px] leading-[1.55] text-[var(--muted)]">{m.note}</p>
        <Assumptions list={m.assumptions} />
      </Panel>
    );
  }
  if (r.kind === "sensitivity") {
    const s = r as SensitivityResult;
    return (
      <Panel title="Sensitivity results" aside={<button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-sensitivity.csv`, sensCsv(s), "text/csv")}>Download CSV</button>}>
        {meta}
        {s.metrics.map((m, k) => (
          <div key={m.id} className="flex flex-col gap-2">
            <span className="label">{m.label} = {s.nominal[k]?.ok ? fmt((s.nominal[k] as { value: number }).value, m.unit, 6) : "—"}</span>
            <RankedBars title={`Normalised sensitivity of ${m.label}`} rows={s.table[k].map((e) => ({ label: e.param.label, value: e.normalized, note: e.normalizedReason ? "n/a" : "—" }))} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-[12px]">
                <caption className="sr-only">Sensitivities of {m.label}</caption>
                <thead><tr><th className={th}>Rank</th><th className={th}>Parameter</th><th className={th}>Value</th><th className={th}>dY/dX</th><th className={th}>S = (X/Y)·dY/dX</th><th className={th}>Check</th></tr></thead>
                <tbody>
                  {s.table[k].map((e) => (
                    <tr key={e.param.id} className="border-t border-[var(--border)]">
                      <td className={td}>{e.rank}</td>
                      <td className="px-2 py-1.5 text-[var(--fg)]">{e.param.label}</td>
                      <td className={td}>{fmt(e.x, e.param.unit)}</td>
                      <td className={td}>{e.dydx === null ? "—" : e.dydx.toPrecision(5)} <span className="text-[var(--muted)]">{m.unit}/{e.param.unit || "1"}</span></td>
                      <td className={td}>{e.normalized === null ? <span className="text-[var(--muted)]" title={e.normalizedReason}>n/a</span> : e.normalized.toPrecision(5)}</td>
                      <td className="px-2 py-1.5 text-[11.5px]">{e.stable ? <span className="text-[var(--accent)]">stable ({e.method})</span> : <span className="text-[var(--gold)]">{e.reason ?? "unstable"}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        <p className="m-0 text-[12px] leading-[1.55] text-[var(--muted)]">{s.note} Step h = {s.h} (relative), checked against h/10 to {s.agreeTol}.</p>
      </Panel>
    );
  }
  const o = r as StandardSearchResult;
  const job = state.job.kind === "optimize" && state.job.problem === "standard-value" ? state.job.input : null;
  const target = job?.objective.kind === "target" ? job.objective.target : null;
  const pref = job?.param.kind === "part" ? job.param : null;
  return (
    <Panel title="Optimisation results" aside={<button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-optimise.csv`, optCsv(o), "text/csv")}>Download CSV</button>}>
      {meta}
      <p className="m-0 text-[12.5px] leading-[1.55] text-[var(--fg)]">{o.statement}</p>
      <LinePlot title={`${o.metric.label} for every ${o.param} value searched`} series={[{ label: o.metric.label, x: o.all.map((c) => c.value), y: o.all.map((c) => c.y), colour: "#22d3ee", markers: true }]} xLabel={o.param} xUnit="" yLabel={`${o.metric.label} (${o.metric.unit})`} yUnit={o.metric.unit} xLog hLines={target !== null ? [{ y: target, label: "target", colour: "#d4a64a" }] : []} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-[12.5px]">
          <caption className="sr-only">Best candidates</caption>
          <thead><tr><th className={th}>#</th><th className={th}>Value</th><th className={th}>{o.metric.label}</th><th className={th}>Residual</th><th className={th}>{myBuild && pref ? "Apply" : ""}</th></tr></thead>
          <tbody>
            {o.candidates.map((c, i) => (
              <tr key={c.value} className="border-t border-[var(--border)]">
                <td className={td}>{i + 1}</td>
                <td className={td}>{c.value.toPrecision(4)}</td>
                <td className={td}>{fmt(c.y, o.metric.unit, 6)}</td>
                <td className={td}>{c.residual === null ? "—" : c.residual.toPrecision(4)}</td>
                <td className="px-2 py-1">
                  {myBuild && pref && (
                    <button type="button" className={panelBtn} onClick={() => proposeInBuild(pref.ref, pref.key, c.value, `${pref.ref} ${pref.key} → ${c.value.toPrecision(4)} (${o.metric.label} ${fmt(c.y, o.metric.unit)})`)}>
                      Apply in Build…
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!myBuild && <p className="m-0 text-[12px] text-[var(--muted)]">Results for an example are for reading; to apply one, open the example in Build, then run the analysis on “My Build circuit”.</p>}
    </Panel>
  );
}

/** Hands a change to Build, which asks the user to confirm it and records it as one undo step. */
function proposeInBuild(ref: string, key: string, to: number, title: string) {
  if (!window.confirm(`Open Build and propose: ${title}?\n\nBuild will ask you to confirm before changing your circuit, and the change can be undone.`)) return;
  window.sessionStorage.setItem("nexus.build.pending", JSON.stringify({ v: 1, title, from: "Simulate · Optimise", edits: [{ ref, key, to }] }));
  window.location.href = "/build";
}

function Assumptions({ list }: { list: ReadonlyArray<string> }) {
  return (
    <details className="text-[12px] text-[var(--muted)]">
      <summary className="cursor-pointer hover:text-[var(--fg)]">Assumptions ({list.length})</summary>
      <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5">{list.map((a) => <li key={a}>{a}</li>)}</ul>
    </details>
  );
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function sensCsv(s: SensitivityResult): string {
  const rows = [["metric", "rank", "parameter", "x", "y", "dY/dX", "dY/dX (h/10)", "normalized", "stable", "reason"]];
  s.metrics.forEach((m, k) => s.table[k].forEach((e) => rows.push([m.label, String(e.rank), e.param.label, String(e.x), String(e.y ?? ""), String(e.dydx ?? ""), String(e.dydxCheck ?? ""), String(e.normalized ?? ""), String(e.stable), e.reason ?? e.normalizedReason ?? ""])));
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
function optCsv(o: StandardSearchResult): string {
  const rows = [["value", o.metric.label, "residual", "feasible", "reason"], ...o.all.map((c) => [String(c.value), String(c.y ?? ""), String(c.residual ?? ""), String(c.feasible), c.reason ?? ""])];
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------- Power ----------

function PowerView({ doc, thetas, setThetas }: { doc: CircuitDoc; thetas: Record<string, string>; setThetas: (f: (t: Record<string, string>) => Record<string, string>) => void }) {
  const dc = useMemo(() => solveDc(doc), [doc]);
  const thermal = Object.entries(thetas).map(([ref, v]) => ({ ref, thetaJA: parseNum(v) })).filter((t) => t.thetaJA > 0);
  const rep = useMemo(() => (dc.ok ? powerReport({ doc, dc, thermal }) : null), [doc, dc, thermal.map((t) => `${t.ref}:${t.thetaJA}`).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!dc.ok) return <Panel title="Power and thermal"><p className="m-0 text-[13px] text-[var(--gold)]">The DC solution failed, so no power figures are shown: {dc.diagnostics.find((d) => d.severity === "error")?.message}</p></Panel>;
  if (!rep || !rep.ok) return <Panel title="Power and thermal"><p className="m-0 text-[13px] text-[var(--gold)]">{rep && !rep.ok ? rep.reason : "—"}</p></Panel>;
  return (
    <Panel title="Power and thermal" aside={<OriginBadge origin="circuit-simulation" />}>
      <dl className="m-0 flex flex-wrap gap-6 font-[family-name:var(--font-mono)] text-[12.5px]">
        <div><dt className="text-[11px] text-[var(--muted)]">Supplied</dt><dd className="m-0 text-[var(--fg)]">{fmt(rep.supplied, "W", 5)}</dd></div>
        <div><dt className="text-[11px] text-[var(--muted)]">Consumed</dt><dd className="m-0 text-[var(--fg)]">{fmt(rep.consumed, "W", 5)}</dd></div>
        <div><dt className="text-[11px] text-[var(--muted)]">Balance</dt><dd className="m-0 text-[var(--accent)]">{rep.balance.toExponential(2)} W ({rep.relativeBalance.toExponential(1)} rel.)</dd></div>
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-[12.5px]">
          <caption className="sr-only">Per-part power</caption>
          <thead><tr><th className={th}>Part</th><th className={th}>Power</th><th className={th}>Role</th><th className={th}>Rating</th><th className={th}>Use</th><th className={th}>θ (°C/W)</th><th className={th}>Estimate</th></tr></thead>
          <tbody>
            {rep.parts.map((p) => (
              <tr key={p.id} className="border-t border-[var(--border)]">
                <td className="px-2 py-1.5 text-[var(--fg)]">{p.ref}</td>
                <td className={td}>{fmt(p.p, "W", 5)}</td>
                <td className="px-2 py-1.5 text-[var(--muted)]">{p.role}</td>
                <td className={td} title={p.rating?.source}>{p.rating ? fmt(p.rating.watts, "W", 3) : "—"}</td>
                <td className={`${td} ${p.status === "over" ? "text-[#ff9aa2]" : p.status === "high" ? "text-[var(--gold)]" : ""}`}>{p.ratio === null ? "—" : `${(p.ratio * 100).toFixed(1)} %`}</td>
                <td className="px-2 py-1">{p.role === "absorbing" && <input aria-label={`${p.ref} thermal resistance in °C per watt`} className={`${field} w-[80px]`} placeholder="—" value={thetas[p.ref] ?? ""} onChange={(e) => setThetas((t) => ({ ...t, [p.ref]: e.target.value }))} />}</td>
                <td className={td}>{p.thermal ? (p.thermal.ok ? `ΔT ${p.thermal.deltaT.toFixed(1)} °C → ${p.thermal.tempC.toFixed(1)} °C` : <span className="text-[var(--muted)]">{p.thermal.reason}</span>) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[12px] text-[var(--muted)]">
        {rep.notes.map((n) => <li key={n}>{n}</li>)}
        <li>Temperatures are a lumped steady-state estimate (T = T_ambient + P·θ) from the θ you enter; there is no thermal simulation.</li>
      </ul>
      <Link href="/build" className="text-[12.5px] text-[var(--accent)] hover:underline">Edit the circuit in Build →</Link>
    </Panel>
  );
}
