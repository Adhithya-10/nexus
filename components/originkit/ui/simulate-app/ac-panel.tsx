"use client";

// AC sweep: solveAc on the selected circuit with the chosen stimulus, then a Bode plot (|H| in dB and unwrapped phase
// in degrees) of H = (V(out) − V(ref)) / stimulus on a log-frequency axis with a decade grid. Markers: every −3 dB
// crossing (3.0103 dB below the largest magnitude in the sweep, findCrossings) and a resonance peak (findPeak) when the
// maximum is not at the edge of the sweep. A cursor follows the pointer or the arrow keys. No plot when the solver errs.

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";

import { AC_TEMPLATES } from "@/lib/nexus/circuit/templates-ac";
import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { AC_LIMITS, bode, findCrossings, findPeak, solveAc, sweepFrequencies, type AcConfig } from "@/lib/nexus/sim/ac";
import { bodeCsv, decadeTicks } from "@/lib/nexus/sim/measure";
import { OriginBadge } from "@/components/originkit/ui/shell/controls";
import { download, fileSafe, panelBtn } from "@/components/originkit/ui/build/editor/ui";
import { TRACE } from "@/components/originkit/ui/instruments/core";
import { Diagnostics, MY_BUILD, Panel, QField, Select, SourcePicker, fmt, netNames, useBuildCircuit, useResolvedSource, useWidth, type SourceOption } from "./common";

const OPTIONS: ReadonlyArray<SourceOption> = AC_TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build }));
const GOLD = "#d4a64a";

type Cfg = { kind: "lin" | "log"; start: number; stop: number; points: number; source: string; out: string; ref: string };

function defaults(doc: CircuitDoc | null, template: string | null): Cfg {
  const t = AC_TEMPLATES.find((x) => x.id === template);
  if (t) {
    const s = t.analysis.sweep;
    return { kind: s.kind === "lin" ? "lin" : "log", start: s.start, stop: s.stop, points: s.points, source: t.analysis.stimulus[0]?.sourceRef ?? "V1", out: t.plot.out, ref: t.plot.ref ?? "0" };
  }
  const srcs = (doc?.parts ?? []).filter((p) => p.kind === "vsource" || p.kind === "isource").map((p) => p.ref);
  const nets = netNames(doc).filter((n) => n !== "0");
  return { kind: "log", start: 1, stop: 100e3, points: 20, source: srcs[0] ?? "", out: nets.find((n) => /out/i.test(n)) ?? nets[nets.length - 1] ?? "", ref: "0" };
}

export default function AcPanel({ example, onExample }: { example: string | null; onExample: (id: string) => void }) {
  const build = useBuildCircuit();
  const source = useResolvedSource(OPTIONS, example, build);
  const tpl = AC_TEMPLATES.find((t) => t.id === source.template);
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
      {source.doc ? <AcAnalysis key={source.key} doc={source.doc} template={source.template} name={source.name} /> : <Panel title="AC sweep"><p className="m-0 text-[13px] text-[var(--muted)]">Choose a circuit to sweep.</p></Panel>}
    </div>
  );
}

function AcAnalysis({ doc, template, name }: { doc: CircuitDoc; template: string | null; name: string }) {
  const [cfg, setCfg] = useState<Cfg>(() => defaults(doc, template));
  const set = <K extends keyof Cfg>(k: K, v: Cfg[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const nets = useMemo(() => netNames(doc), [doc]);
  const srcs = useMemo(() => doc.parts.filter((p) => p.kind === "vsource" || p.kind === "isource").map((p) => p.ref), [doc]);

  const config: AcConfig = useMemo(
    () => ({ sweep: { kind: cfg.kind, start: cfg.start, stop: cfg.stop, points: cfg.points }, stimulus: cfg.source ? [{ sourceRef: cfg.source, magnitude: 1, phaseDeg: 0 }] : [] }),
    [cfg],
  );
  const sweepErr = useMemo(() => {
    const s = sweepFrequencies(config.sweep);
    return s.ok ? null : s.errors.join(" ");
  }, [config.sweep]);
  const result = useMemo(() => (sweepErr || !cfg.source ? null : solveAc(doc, config)), [doc, config, sweepErr, cfg.source]);
  const data = useMemo(() => {
    if (!result?.ok || !cfg.out || cfg.out === cfg.ref) return null;
    const b = bode(result, cfg.out, cfg.ref, cfg.source);
    if (!b) return null;
    const keep = b.f.map((f, i) => f > 0 && Number.isFinite(b.magDb[i]));
    return { f: b.f.filter((_, i) => keep[i]), magDb: b.magDb.filter((_, i) => keep[i]), phaseDeg: b.phaseDeg.filter((_, i) => keep[i]) };
  }, [result, cfg.out, cfg.ref, cfg.source]);
  const hasErrors = !!result && (!result.ok || result.diagnostics.some((d) => d.severity === "error"));
  const label = cfg.ref === "0" ? `V(${cfg.out})` : `V(${cfg.out},${cfg.ref})`;

  return (
    <>
      <Panel title="Sweep">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-[var(--space-3)]">
          <Select label="Sweep" value={cfg.kind} onChange={(v) => set("kind", v)} options={[{ v: "log", label: "Log (per decade)" }, { v: "lin", label: "Linear" }]} />
          <QField label="Start" value={cfg.start} unit="Hz" min={1e-3} onValue={(v) => set("start", v)} />
          <QField label="Stop" value={cfg.stop} unit="Hz" min={1e-3} onValue={(v) => set("stop", v)} />
          <QField label={cfg.kind === "log" ? "Points / decade" : "Points"} value={cfg.points} unit="" integer min={cfg.kind === "log" ? 1 : 2} onValue={(v) => set("points", v)} hint={`≤ ${AC_LIMITS.maxPoints} in total`} />
          <Select label="Stimulus source" value={cfg.source} onChange={(v) => set("source", v)} options={srcs.length ? srcs.map((r) => ({ v: r, label: r })) : [{ v: "", label: "No source in circuit" }]} />
          <Select label="Output net" value={cfg.out} onChange={(v) => set("out", v)} options={nets.filter((n) => n !== "0").map((n) => ({ v: n, label: n }))} />
          <Select label="Reference net" value={cfg.ref} onChange={(v) => set("ref", v)} options={nets.map((n) => ({ v: n, label: n === "0" ? "0 (ground)" : n }))} />
        </div>
        {sweepErr && <p className="m-0 text-[13px] text-[var(--gold)]">{sweepErr}</p>}
        {!srcs.length && <p className="m-0 text-[13px] text-[var(--gold)]">The circuit has no voltage or current source to carry the AC stimulus.</p>}
      </Panel>
      <Panel
        title={`Bode plot · ${label}`} className="xl:col-span-2"
        aside={
          <>
            <OriginBadge origin="circuit-simulation" />
            <button type="button" className={panelBtn} disabled={!data || hasErrors} onClick={() => data && download(`${fileSafe(name)}-bode.csv`, bodeCsv(data.f, data.magDb, data.phaseDeg, label), "text/csv")}>
              Export CSV
            </button>
          </>
        }
      >
        {result && <Diagnostics items={result.diagnostics} />}
        {data && !hasErrors && data.f.length > 1 ? (
          <Bode data={data} label={label} />
        ) : (
          !sweepErr && cfg.source && <p className="m-0 text-[13px] text-[var(--muted)]">{hasErrors ? "No plot: the analysis reported errors." : cfg.out === cfg.ref ? "Output and reference are the same net." : "No data to plot."}</p>
        )}
        {result?.ok && result.transistors.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--fg)]">
            {result.transistors.map((q) => (
              <li key={q.id}>
                {q.ref} · {q.region} · g<sub>m</sub> = {fmt(Math.abs(q.gm), "S", 4)}
                {q.gin > 0 ? <> · r<sub>π</sub> = {fmt(1 / q.gin, "Ω", 4)}</> : null}
                {q.gout > 0 ? <> · r<sub>o</sub> = {fmt(1 / q.gout, "Ω", 4)}</> : null}
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">Circuit simulation (AC small-signal, complex MNA). Diodes and transistors are linearised at their DC operating point (hybrid-π conductances); no junction, diffusion or gate capacitance, so device gain does not roll off with frequency.</p>
      </Panel>
    </>
  );
}

type BodeD = { f: number[]; magDb: number[]; phaseDeg: number[] };

function interpLog(f: ReadonlyArray<number>, y: ReadonlyArray<number>, x: number): number {
  let i = 0;
  while (i + 1 < f.length && f[i + 1] < x) i++;
  if (i + 1 >= f.length) return y[f.length - 1];
  const u = (Math.log10(x) - Math.log10(f[i])) / (Math.log10(f[i + 1]) - Math.log10(f[i]));
  return y[i] + (y[i + 1] - y[i]) * Math.min(1, Math.max(0, u));
}

const fLabel = (v: number) => fmt(v, "Hz", 3).replace(" ", "");

function Bode({ data, label }: { data: BodeD; label: string }) {
  const [wrapRef, W] = useWidth<HTMLDivElement>();
  const [idx, setIdx] = useState<number | null>(null);
  const { f, magDb, phaseDeg } = data;
  const n = f.length;

  const peak = useMemo(() => findPeak(f, magDb), [f, magDb]);
  const cross = useMemo(() => (peak ? findCrossings(f, magDb, peak.magDb - 3.0103) : []), [f, magDb, peak]);
  const resonance = peak && !peak.atEdge ? peak : null;

  const L = W < 480 ? 40 : 52;
  const R = 14;
  const H1 = W < 480 ? 170 : 220;
  const H2 = W < 480 ? 140 : 170;
  const top = 10;
  const gap = 26;
  const bottom = 26;
  const totalH = top + H1 + gap + H2 + bottom;
  const pw = Math.max(40, W - L - R);
  const lx0 = Math.log10(f[0]);
  const lx1 = Math.log10(f[n - 1]);
  const xOf = (fr: number) => L + ((Math.log10(fr) - lx0) / Math.max(1e-12, lx1 - lx0)) * pw;
  const fOf = (x: number) => Math.pow(10, lx0 + ((x - L) / pw) * (lx1 - lx0));

  const range = (ys: number[], step: number, minSpan: number) => {
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    if (hi - lo < minSpan) {
      const mid = (hi + lo) / 2;
      lo = Math.floor((mid - minSpan / 2) / step) * step;
      hi = lo + minSpan;
    }
    return [lo, hi] as const;
  };
  const magSpan = Math.max(...magDb) - Math.min(...magDb);
  const mStep = magSpan > 120 ? 40 : magSpan > 60 ? 20 : 10;
  const [m0, m1] = range(magDb, mStep, 2 * mStep);
  const pSpan = Math.max(...phaseDeg) - Math.min(...phaseDeg);
  const pStep = pSpan > 360 ? 90 : 45;
  const [p0, p1] = range(phaseDeg, pStep, 90);
  const yM = (v: number) => top + ((m1 - v) / (m1 - m0)) * H1;
  const y2top = top + H1 + gap;
  const yP = (v: number) => y2top + ((p1 - v) / (p1 - p0)) * H2;

  const decades = decadeTicks(f[0], f[n - 1]);
  const minor: number[] = [];
  for (const d of decades) for (let k = 2; k <= 9; k++) if (d * k > f[0] && d * k < f[n - 1]) minor.push(d * k);
  const majors = decades.filter((d) => d >= f[0] * (1 - 1e-9) && d <= f[n - 1] * (1 + 1e-9));

  const path = (ys: number[], y: (v: number) => number) => ys.map((v, i) => `${i ? "L" : "M"}${xOf(f[i]).toFixed(1)},${y(v).toFixed(1)}`).join("");

  const nearest = (fr: number) => {
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(Math.log(f[i] / fr)) < Math.abs(Math.log(f[best] / fr))) best = i;
    return best;
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (x < L || x > L + pw) return;
    setIdx(nearest(fOf(x)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? Math.max(1, Math.round(n / 20)) : 1;
    const cur = idx ?? (resonance ? resonance.index : Math.floor(n / 2));
    let next: number | null = null;
    if (e.key === "ArrowRight") next = Math.min(n - 1, cur + step);
    else if (e.key === "ArrowLeft") next = Math.max(0, cur - step);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") return setIdx(null);
    if (next !== null) {
      e.preventDefault();
      setIdx(next);
    }
  };

  const ci = idx;
  const markerText = [
    ...cross.map((c) => `−3 dB at ${fLabel(c)} (phase ${interpLog(f, phaseDeg, c).toFixed(1)}°)`),
    ...(resonance ? [`Peak ${resonance.magDb.toFixed(2)} dB at ${fLabel(resonance.f)}`] : []),
  ];
  const q = resonance && cross.length === 2 ? resonance.f / (cross[1] - cross[0]) : null;

  const axisText = "font-[family-name:var(--font-mono)]";
  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-3)]">
      <div
        ref={wrapRef}
        tabIndex={0}
        role="group"
        aria-label={`Bode plot of ${label}. Use left and right arrow keys to move the cursor, Shift for larger steps, Home and End for the sweep ends.`}
        onKeyDown={onKey}
        className="min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[#05080f] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        <svg width={W} height={totalH} viewBox={`0 0 ${W} ${totalH}`} onPointerMove={onMove} onPointerLeave={() => setIdx(null)} className="block touch-none select-none" aria-hidden="true">
          <defs>
            <clipPath id="bode-m">
              <rect x={L} y={top} width={pw} height={H1} />
            </clipPath>
            <clipPath id="bode-p">
              <rect x={L} y={y2top} width={pw} height={H2} />
            </clipPath>
          </defs>
          {[
            { y0: top, h: H1 },
            { y0: y2top, h: H2 },
          ].map((p, k) => (
            <g key={k}>
              <rect x={L} y={p.y0} width={pw} height={p.h} fill="#0c1220" stroke={TRACE.axis} />
              {minor.map((m) => (
                <line key={m} x1={xOf(m)} x2={xOf(m)} y1={p.y0} y2={p.y0 + p.h} stroke={TRACE.grid} strokeWidth={0.6} />
              ))}
              {majors.map((m) => (
                <line key={m} x1={xOf(m)} x2={xOf(m)} y1={p.y0} y2={p.y0 + p.h} stroke={TRACE.axis} />
              ))}
            </g>
          ))}
          {Array.from({ length: Math.round((m1 - m0) / mStep) + 1 }, (_, i) => m0 + i * mStep).map((v) => (
            <g key={`m${v}`}>
              <line x1={L} x2={L + pw} y1={yM(v)} y2={yM(v)} stroke={TRACE.grid} />
              <text x={L - 6} y={yM(v)} textAnchor="end" dominantBaseline="middle" fontSize={10.5} fill={TRACE.muted} className={axisText}>{v}</text>
            </g>
          ))}
          {Array.from({ length: Math.round((p1 - p0) / pStep) + 1 }, (_, i) => p0 + i * pStep).map((v) => (
            <g key={`p${v}`}>
              <line x1={L} x2={L + pw} y1={yP(v)} y2={yP(v)} stroke={TRACE.grid} />
              <text x={L - 6} y={yP(v)} textAnchor="end" dominantBaseline="middle" fontSize={10.5} fill={TRACE.muted} className={axisText}>{v}°</text>
            </g>
          ))}
          {majors.map((m, i) => (
            <text key={`fl${m}`} x={xOf(m)} y={y2top + H2 + 16} textAnchor={i === majors.length - 1 && majors.length > 1 ? "end" : i === 0 ? "start" : "middle"} fontSize={10.5} fill={TRACE.muted} className={axisText}>{fLabel(m)}</text>
          ))}
          <text x={L + 6} y={top + 13} fontSize={11} fill={TRACE.ch1} className={axisText}>|H| dB</text>
          <text x={L + 6} y={y2top + 13} fontSize={11} fill={TRACE.math} className={axisText}>phase °</text>
          {/* markers */}
          {cross.map((c, k) => (
            <g key={`c${c}`}>
              <line x1={xOf(c)} x2={xOf(c)} y1={top} y2={y2top + H2} stroke={GOLD} strokeDasharray="4 3" />
              <circle cx={xOf(c)} cy={yM(peak!.magDb - 3.0103)} r={3.5} fill={GOLD} />
              <text x={k % 2 ? xOf(c) + 5 : xOf(c) - 5} y={top + H1 - 8 - (k % 2) * 14} textAnchor={k % 2 ? "start" : "end"} fontSize={10.5} fill={GOLD} className={axisText}>−3 dB {fLabel(c)}</text>
            </g>
          ))}
          {resonance && (
            <g>
              <path d={`M${xOf(resonance.f)},${yM(resonance.magDb) - 3}l-5,-8h10z`} fill={GOLD} />
              <text x={xOf(resonance.f) + 8} y={Math.max(top + 12, yM(resonance.magDb) - 6)} textAnchor="start" fontSize={10.5} fill={GOLD} className={axisText}>f₀ {fLabel(resonance.f)}</text>
            </g>
          )}
          <path d={path(magDb, yM)} fill="none" stroke={TRACE.ch1} strokeWidth={1.8} clipPath="url(#bode-m)" />
          <path d={path(phaseDeg, yP)} fill="none" stroke={TRACE.math} strokeWidth={1.8} clipPath="url(#bode-p)" />
          {ci !== null && (
            <g>
              <line x1={xOf(f[ci])} x2={xOf(f[ci])} y1={top} y2={y2top + H2} stroke={TRACE.fg} strokeOpacity={0.5} />
              <circle cx={xOf(f[ci])} cy={yM(magDb[ci])} r={3.5} fill={TRACE.ch1} />
              <circle cx={xOf(f[ci])} cy={yP(phaseDeg[ci])} r={3.5} fill={TRACE.math} />
            </g>
          )}
        </svg>
      </div>
      <div aria-live="polite" className="grid grid-cols-2 gap-x-[var(--space-4)] gap-y-1 font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums sm:grid-cols-4">
        <span><span className="text-[var(--muted)]">f </span>{ci !== null ? fmt(f[ci], "Hz", 5) : "—"}</span>
        <span className="text-[var(--accent)]"><span className="text-[var(--muted)]">|H| </span>{ci !== null ? `${magDb[ci].toFixed(3)} dB` : "—"}</span>
        <span><span className="text-[var(--muted)]">|H| </span>{ci !== null ? Math.pow(10, magDb[ci] / 20).toPrecision(4) : "—"}</span>
        <span className="text-[#a5a8f8]"><span className="text-[var(--muted)]">∠H </span>{ci !== null ? `${phaseDeg[ci].toFixed(2)}°` : "—"}</span>
      </div>
      {ci === null && <p className="m-0 text-[12px] text-[var(--muted)]">Hover the plot or focus it and use the arrow keys to read a point.</p>}
      <ul className="m-0 flex list-none flex-col gap-1 border-t border-[var(--border)] p-0 pt-[var(--space-3)] font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--gold)]" aria-label="Markers">
        {markerText.length ? markerText.map((t) => <li key={t}>{t}</li>) : <li className="text-[var(--muted)]">No −3 dB crossing or resonance inside the sweep.</li>}
        {q !== null && <li>Bandwidth {fLabel(cross[1] - cross[0])} · Q ≈ {q.toFixed(3)}</li>}
        <li className="text-[var(--muted)]">−3 dB is measured 3.0103 dB below the largest |H| in the sweep ({peak ? `${peak.magDb.toFixed(3)} dB` : "—"}).</li>
        {peak?.atEdge && Math.abs(peak.magDb) > 0.01 && (
          <li className="text-[var(--gold)]">The largest |H| is at the edge of the sweep, so the flat passband may lie outside it and this −3 dB point is relative to {peak.magDb.toFixed(3)} dB. Widen the sweep for the true corner.</li>
        )}
      </ul>
    </div>
  );
}
