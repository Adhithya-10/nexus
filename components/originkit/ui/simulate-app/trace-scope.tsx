"use client";

// A static-record oscilloscope view for transient results. It shows a stored circuit-simulation record the way a DSO
// shows its memory: 10 × 8 divisions, time/div and V/div in 1-2-5 steps, horizontal position, two channels picked
// from the circuit's nets plus CH1 − CH2, time and voltage cursors, and measurements computed from the samples in the
// displayed window (lib/nexus/sim/measure). It never synthesises samples: a partial run draws only what was computed
// and marks where it stopped. (The live Oscilloscope in instruments/ is built around a triggered free-running source;
// a finite simulated record from t = 0 reads better as a stored trace.)

import { useId, useMemo, useState, type PointerEvent } from "react";

import { measureTrace, minMaxEnvelope, type TraceMeasure } from "@/lib/nexus/sim/measure";
import { toSampledSignal, traceCsv, type TranResult } from "@/lib/nexus/sim/transient";
import { OriginBadge } from "@/components/originkit/ui/shell/controls";
import { download, fileSafe, panelBtn } from "@/components/originkit/ui/build/editor/ui";
import { TDIV_STEPS, TRACE, VDIV_STEPS, stepAtLeast } from "@/components/originkit/ui/instruments/core";
import { Select, fmt, useWidth } from "./common";

const GOLD = "#d4a64a";
const DIVX = 10;
const DIVY = 8;
const COLORS = { ch1: TRACE.ch1, ch2: TRACE.math, math: "#e2e8f0" } as const;

type ChId = "ch1" | "ch2" | "math";
type Cursor = "off" | "time" | "volt";

function Step({ label, value, onDown, onUp, atMin, atMax, color }: { label: string; value: string; onDown: () => void; onUp: () => void; atMin: boolean; atMax: boolean; color: string }) {
  const btn = "grid size-8 shrink-0 cursor-pointer place-items-center text-[16px] leading-none text-[var(--fg)] hover:bg-[rgba(34,211,238,0.08)] disabled:cursor-not-allowed disabled:opacity-30";
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] text-[var(--muted)]">{label}</span>
      <div className="flex items-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c]">
        <button type="button" className={`${btn} border-r border-[var(--border)]`} onClick={onDown} disabled={atMin} aria-label={`${label}: smaller`}>−</button>
        <output aria-live="polite" className="min-w-0 flex-1 text-center font-[family-name:var(--font-mono)] text-[12.5px] whitespace-nowrap tabular-nums" style={{ color }}>{value}</output>
        <button type="button" className={`${btn} border-l border-[var(--border)]`} onClick={onUp} disabled={atMax} aria-label={`${label}: larger`}>+</button>
      </div>
    </div>
  );
}

function valueAt(x: Float64Array, dt: number, t: number): number | null {
  const u = t / dt;
  if (u < 0 || u > x.length - 1) return null;
  const k = Math.floor(u);
  const a = x[k];
  const b = x[Math.min(x.length - 1, k + 1)];
  return a + (b - a) * (u - k);
}

export default function TraceScope({ result, defaults, name }: { result: TranResult; defaults: ReadonlyArray<string>; name: string }) {
  const uid = useId().replace(/:/g, "");
  const nets = useMemo(() => ["0", ...result.nets.filter((n) => n !== "0")], [result.nets]);
  const [n1, setN1] = useState(() => (defaults[defaults.length - 1] && result.nets.includes(defaults[defaults.length - 1]) ? defaults[defaults.length - 1] : result.nets[0] ?? "0"));
  const [n2, setN2] = useState(() => (defaults.length > 1 && result.nets.includes(defaults[0]) ? defaults[0] : "off"));
  const [math, setMath] = useState(false);
  const dt = result.config.tStep;
  const s1 = useMemo(() => toSampledSignal(result, n1), [result, n1]);
  const s2 = useMemo(() => (n2 === "off" ? null : toSampledSignal(result, n2)), [result, n2]);
  const sm = useMemo(() => (math && n2 !== "off" ? toSampledSignal(result, n1, n2) : null), [result, n1, n2, math]);
  const tEnd = s1 ? (s1.samples.length - 1) * dt : 0;
  const span = result.config.tStop;

  const autoV = (sig: typeof s1) => {
    if (!sig) return stepAtLeast(VDIV_STEPS, 1);
    let m = 0;
    for (const v of sig.samples) if (Number.isFinite(v)) m = Math.max(m, Math.abs(v));
    return stepAtLeast(VDIV_STEPS, Math.max(m, 1e-3) / 3.8);
  };
  const [tdivI, setTdivI] = useState(() => stepAtLeast(TDIV_STEPS, span / DIVX));
  const [t0, setT0] = useState(0);
  const [vdiv, setVdiv] = useState<Record<ChId, number>>(() => ({ ch1: autoV(s1), ch2: autoV(s2), math: autoV(s1) }));
  const [pos, setPos] = useState<Record<ChId, number>>({ ch1: 0, ch2: 0, math: 0 });
  const [cursor, setCursor] = useState<Cursor>("off");
  const tdiv = TDIV_STEPS[Math.max(0, tdivI)];
  const win = DIVX * tdiv;
  const tMaxStart = Math.max(0, span - win);
  const start = Math.min(t0, tMaxStart);
  const [tc, setTc] = useState<[number, number]>([0.2, 0.8]); // fractions of the window
  const [vc, setVc] = useState<[number, number]>([1, -1]); // CH1 divisions from centre

  const [wrapRef, W] = useWidth<HTMLDivElement>();
  const H = Math.round(Math.min(Math.max(220, W * 0.62), 440));

  const chans = useMemo(
    () =>
      (
        [
          { id: "ch1" as const, label: `CH1 V(${n1})`, sig: s1 },
          { id: "ch2" as const, label: `CH2 V(${n2})`, sig: s2 },
          { id: "math" as const, label: `CH1 − CH2 V(${n1},${n2})`, sig: sm },
        ] as const
      ).filter((c) => c.sig),
    [s1, s2, sm, n1, n2],
  );

  const i0 = Math.max(0, Math.floor(start / dt));
  const i1 = Math.ceil((start + win) / dt) + 1;
  const measures = useMemo(() => chans.map((c) => ({ id: c.id, label: c.label, m: measureTrace(c.sig!.samples, dt, i0, i1) })), [chans, dt, i0, i1]);

  const xOf = (t: number) => ((t - start) / win) * W;
  const yOf = (v: number, id: ChId) => H / 2 - (v / VDIV_STEPS[vdiv[id]] + pos[id]) * (H / DIVY);

  const tracePath = (x: Float64Array, id: ChId) => {
    const a = i0;
    const b = Math.min(x.length, i1);
    if (b - a < 2) return "";
    const clampY = (y: number) => Math.max(-H, Math.min(2 * H, y));
    if (b - a <= 2 * W) {
      let d = "";
      for (let i = a; i < b; i++) d += `${i === a ? "M" : "L"}${xOf(i * dt).toFixed(1)},${clampY(yOf(x[i], id)).toFixed(1)}`;
      return d;
    }
    const cols = Math.max(2, Math.round(xOf(b * dt) - xOf(a * dt)));
    const e = minMaxEnvelope(x, a, b, cols);
    let d = "";
    const x0 = xOf(a * dt);
    const colW = (xOf((b - 1) * dt) - x0) / cols;
    for (let k = 0; k < cols; k++) {
      if (!Number.isFinite(e.min[k])) continue;
      const px = (x0 + (k + 0.5) * colW).toFixed(1);
      d += `${d ? "L" : "M"}${px},${clampY(yOf(e.max[k], id)).toFixed(1)}L${px},${clampY(yOf(e.min[k], id)).toFixed(1)}`;
    }
    return d;
  };

  const tC = [start + tc[0] * win, start + tc[1] * win] as const;
  const v1div = VDIV_STEPS[vdiv.ch1];
  const vC = [(vc[0] - pos.ch1) * v1div, (vc[1] - pos.ch1) * v1div] as const;

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (cursor === "off") return;
    const r = e.currentTarget.getBoundingClientRect();
    if (cursor === "time") {
      const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      setTc(([a, b]) => (Math.abs(fx - a) <= Math.abs(fx - b) ? [fx, b] : [a, fx]));
    } else {
      const dv = DIVY / 2 - ((e.clientY - r.top) / r.height) * DIVY;
      setVc(([a, b]) => (Math.abs(dv - a) <= Math.abs(dv - b) ? [dv, b] : [a, dv]));
    }
  };

  const methodText = result.config.method === "trap" ? "trapezoidal" : "backward Euler";
  const failX = !result.complete && result.failedAt !== null ? xOf(result.failedAt) : null;
  const columns = [`V(${n1})`, ...(n2 !== "off" ? [`V(${n2})`] : []), ...(sm ? [`V(${n1},${n2})`] : [])];
  const setV = (id: ChId, d: number) => setVdiv((v) => ({ ...v, [id]: Math.max(0, Math.min(VDIV_STEPS.length - 1, v[id] + d)) }));
  const fmtM = (m: TraceMeasure | null, k: keyof TraceMeasure, unit: string) => (m && m[k] !== null ? fmt(m[k] as number, unit, 4) : "—");

  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-3)]">
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <OriginBadge origin="circuit-simulation" />
        <span className="font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">Circuit simulation (transient, {methodText})</span>
        <span className="ml-auto flex flex-wrap gap-[var(--space-2)]">
          <button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-scope.csv`, traceCsv(result, columns), "text/csv")}>CSV (displayed)</button>
          <button type="button" className={panelBtn} onClick={() => download(`${fileSafe(name)}-transient.csv`, traceCsv(result), "text/csv")}>CSV (all traces)</button>
        </span>
      </div>
      {!result.complete && (
        <p role="status" className="m-0 rounded-[var(--radius-sm)] border border-[var(--gold)]/50 bg-[rgba(212,166,74,0.08)] px-3 py-2 text-[13px] text-[var(--gold)]">
          Partial result: the run {result.cancelled ? "was stopped" : "failed"} at t = {fmt(result.failedAt, "s")} of {fmt(span, "s")}. Only the computed part is drawn; nothing after the marker is real data.
        </p>
      )}
      <div ref={wrapRef} className="relative min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[#05080f]">
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className={`block touch-none select-none ${cursor !== "off" ? "cursor-crosshair" : ""}`}
          onPointerDown={onPointer}
          role="img"
          aria-label={`Oscilloscope: ${chans.map((c) => c.label).join(", ")}; ${fmt(tdiv, "s")}/div from ${fmt(start, "s")}.`}
        >
          <defs>
            <clipPath id={`clip-${uid}`}>
              <rect x={0} y={0} width={W} height={H} />
            </clipPath>
          </defs>
          <rect width={W} height={H} fill="#0c1220" />
          {Array.from({ length: DIVX - 1 }, (_, i) => (
            <line key={`v${i}`} x1={((i + 1) * W) / DIVX} x2={((i + 1) * W) / DIVX} y1={0} y2={H} stroke={i === 4 ? TRACE.axis : TRACE.grid} />
          ))}
          {Array.from({ length: DIVY - 1 }, (_, j) => (
            <line key={`h${j}`} x1={0} x2={W} y1={((j + 1) * H) / DIVY} y2={((j + 1) * H) / DIVY} stroke={j === 3 ? TRACE.axis : TRACE.grid} />
          ))}
          <g clipPath={`url(#clip-${uid})`}>
            {chans.map((c) => (
              <path key={c.id} d={tracePath(c.sig!.samples, c.id)} fill="none" stroke={COLORS[c.id]} strokeWidth={1.6} strokeLinejoin="round" />
            ))}
            {chans.map((c) => (
              <text key={`g${c.id}`} x={4} y={yOf(0, c.id)} dominantBaseline="middle" fontSize={10} fill={COLORS[c.id]} className="font-[family-name:var(--font-mono)]">▸{c.id === "math" ? "M" : c.id === "ch1" ? "1" : "2"}</text>
            ))}
            {failX !== null && (
              <g>
                <rect x={failX} y={0} width={Math.max(0, W - failX)} height={H} fill="rgba(212,166,74,0.06)" />
                <line x1={failX} x2={failX} y1={0} y2={H} stroke={GOLD} strokeDasharray="5 4" />
                <text x={Math.min(failX + 6, W - 120)} y={16} fontSize={11} fill={GOLD} className="font-[family-name:var(--font-mono)]">stopped {fmt(result.failedAt, "s")}</text>
              </g>
            )}
            {cursor === "time" &&
              tC.map((t, k) => (
                <g key={`tc${k}`}>
                  <line x1={xOf(t)} x2={xOf(t)} y1={0} y2={H} stroke={GOLD} strokeDasharray="3 3" />
                  <text x={xOf(t) + 4} y={H - 6} fontSize={10.5} fill={GOLD} className="font-[family-name:var(--font-mono)]">t{k + 1}</text>
                </g>
              ))}
            {cursor === "volt" &&
              vC.map((v, k) => (
                <g key={`vc${k}`}>
                  <line x1={0} x2={W} y1={yOf(v, "ch1")} y2={yOf(v, "ch1")} stroke={GOLD} strokeDasharray="3 3" />
                  <text x={W - 4} y={yOf(v, "ch1") - 4} textAnchor="end" fontSize={10.5} fill={GOLD} className="font-[family-name:var(--font-mono)]">V{k + 1}</text>
                </g>
              ))}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap justify-between gap-2 bg-gradient-to-t from-[#05080f] px-2 pt-3 pb-1 font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">
          <span>{fmt(start, "s")}</span>
          <span style={{ color: COLORS.ch1 }}>CH1 {fmt(VDIV_STEPS[vdiv.ch1], "V")}/div</span>
          {s2 && <span style={{ color: COLORS.ch2 }}>CH2 {fmt(VDIV_STEPS[vdiv.ch2], "V")}/div</span>}
          <span>{fmt(tdiv, "s")}/div</span>
          <span>{fmt(start + win, "s")}</span>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-[var(--space-3)]">
        <Select label="CH1 net" value={n1} onChange={setN1} options={nets.map((n) => ({ v: n, label: n === "0" ? "0 (ground)" : n }))} />
        <Select label="CH2 net" value={n2} onChange={setN2} options={[{ v: "off", label: "Off" }, ...nets.map((n) => ({ v: n, label: n === "0" ? "0 (ground)" : n }))]} />
        <Step label="Time/div" value={`${fmt(tdiv, "s", 3)}`} color="var(--fg)" onDown={() => setTdivI((i) => Math.max(0, i - 1))} onUp={() => setTdivI((i) => Math.min(TDIV_STEPS.length - 1, i + 1))} atMin={tdivI <= 0} atMax={tdivI >= TDIV_STEPS.length - 1} />
        <Step label="CH1 V/div" value={fmt(VDIV_STEPS[vdiv.ch1], "V", 3)} color={COLORS.ch1} onDown={() => setV("ch1", -1)} onUp={() => setV("ch1", 1)} atMin={vdiv.ch1 <= 0} atMax={vdiv.ch1 >= VDIV_STEPS.length - 1} />
        {s2 && <Step label="CH2 V/div" value={fmt(VDIV_STEPS[vdiv.ch2], "V", 3)} color={COLORS.ch2} onDown={() => setV("ch2", -1)} onUp={() => setV("ch2", 1)} atMin={vdiv.ch2 <= 0} atMax={vdiv.ch2 >= VDIV_STEPS.length - 1} />}
        {sm && <Step label="CH1−CH2 V/div" value={fmt(VDIV_STEPS[vdiv.math], "V", 3)} color={COLORS.math} onDown={() => setV("math", -1)} onUp={() => setV("math", 1)} atMin={vdiv.math <= 0} atMax={vdiv.math >= VDIV_STEPS.length - 1} />}
        <Range label="Horizontal position" value={start} min={0} max={tMaxStart} step={Math.max(dt, tdiv / 10)} onChange={setT0} text={fmt(start, "s")} disabled={tMaxStart <= 0} />
        <Range label="CH1 offset (div)" value={pos.ch1} min={-4} max={4} step={0.1} onChange={(v) => setPos((p) => ({ ...p, ch1: v }))} text={pos.ch1.toFixed(1)} />
        {s2 && <Range label="CH2 offset (div)" value={pos.ch2} min={-4} max={4} step={0.1} onChange={(v) => setPos((p) => ({ ...p, ch2: v }))} text={pos.ch2.toFixed(1)} />}
        <Select label="Cursors" value={cursor} onChange={setCursor} options={[{ v: "off", label: "Off" }, { v: "time", label: "Time (t1, t2)" }, { v: "volt", label: "Voltage (CH1 scale)" }]} />
        <label className="flex items-center gap-2 self-end pb-1 text-[13px] text-[var(--muted)]">
          <input type="checkbox" checked={math} disabled={n2 === "off"} onChange={(e) => setMath(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Show CH1 − CH2
        </label>
        <button
          type="button"
          className={`${panelBtn} self-end`}
          onClick={() => {
            setTdivI(stepAtLeast(TDIV_STEPS, span / DIVX));
            setT0(0);
            setVdiv({ ch1: autoV(s1), ch2: autoV(s2), math: autoV(sm) });
            setPos({ ch1: 0, ch2: 0, math: 0 });
          }}
        >
          Auto scale
        </button>
      </div>

      {cursor === "time" && (
        <div className="grid grid-cols-1 gap-[var(--space-3)] sm:grid-cols-2">
          <Range label="t1" value={tc[0]} min={0} max={1} step={0.002} onChange={(v) => setTc(([, b]) => [v, b])} text={fmt(tC[0], "s")} />
          <Range label="t2" value={tc[1]} min={0} max={1} step={0.002} onChange={(v) => setTc(([a]) => [a, v])} text={fmt(tC[1], "s")} />
          <p className="m-0 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--gold)] sm:col-span-2" aria-live="polite">
            Δt {fmt(tC[1] - tC[0], "s")} · 1/Δt {tC[1] !== tC[0] ? fmt(1 / Math.abs(tC[1] - tC[0]), "Hz") : "—"}
            {s1 && ` · CH1 @t1 ${fmt(valueAt(s1.samples, dt, tC[0]), "V")} · @t2 ${fmt(valueAt(s1.samples, dt, tC[1]), "V")}`}
            {s2 && ` · CH2 @t1 ${fmt(valueAt(s2.samples, dt, tC[0]), "V")} · @t2 ${fmt(valueAt(s2.samples, dt, tC[1]), "V")}`}
          </p>
        </div>
      )}
      {cursor === "volt" && (
        <div className="grid grid-cols-1 gap-[var(--space-3)] sm:grid-cols-2">
          <Range label="V1 (div)" value={vc[0]} min={-4} max={4} step={0.02} onChange={(v) => setVc(([, b]) => [v, b])} text={fmt(vC[0], "V")} />
          <Range label="V2 (div)" value={vc[1]} min={-4} max={4} step={0.02} onChange={(v) => setVc(([a]) => [a, v])} text={fmt(vC[1], "V")} />
          <p className="m-0 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--gold)] sm:col-span-2" aria-live="polite">
            V1 {fmt(vC[0], "V")} · V2 {fmt(vC[1], "V")} · ΔV {fmt(vC[0] - vC[1], "V")}
          </p>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums">
          <caption className="mb-1 text-left font-[family-name:var(--font-body)] text-[12px] text-[var(--muted)]">Measurements over the displayed window ({fmt(start, "s")} to {fmt(Math.min(start + win, tEnd), "s")}); frequency only for two or more consistent cycles.</caption>
          <thead>
            <tr className="text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
              {["Trace", "Vpk", "Vpp", "Vrms", "Vavg", "Freq", "Period"].map((h) => (
                <th key={h} scope="col" className="border-b border-[var(--border)] px-2 py-1.5 text-left font-normal">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {measures.map(({ id, label, m }) => (
              <tr key={id}>
                <th scope="row" className="border-b border-[var(--border)]/60 px-2 py-1.5 text-left font-normal" style={{ color: COLORS[id] }}>{label}</th>
                <td className="border-b border-[var(--border)]/60 px-2 py-1.5">{fmtM(m, "vpk", "V")}</td>
                <td className="border-b border-[var(--border)]/60 px-2 py-1.5">{fmtM(m, "vpp", "V")}</td>
                <td className="border-b border-[var(--border)]/60 px-2 py-1.5">{fmtM(m, "vrms", "V")}</td>
                <td className="border-b border-[var(--border)]/60 px-2 py-1.5">{fmtM(m, "vavg", "V")}</td>
                <td className="border-b border-[var(--border)]/60 px-2 py-1.5">{fmtM(m, "frequency", "Hz")}</td>
                <td className="border-b border-[var(--border)]/60 px-2 py-1.5">{fmtM(m, "period", "s")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Range({ label, value, min, max, step, onChange, text, disabled }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; text: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="flex justify-between gap-2 text-[12px] text-[var(--muted)]">
        <span>{label}</span>
        <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{text}</span>
      </label>
      <input id={id} type="range" min={min} max={max || 1} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full cursor-pointer accent-[var(--accent)] disabled:opacity-40" aria-valuetext={text} />
    </div>
  );
}
