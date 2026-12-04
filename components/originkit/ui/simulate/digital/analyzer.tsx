"use client";

// Logic analyser / timing diagram: one trace per probed net over a window of ticks, a tick ruler and a cursor with a
// per-signal readout. 1 is drawn HIGH in cyan, 0 LOW in slate, X as a gold hatched band, Z as a dashed mid-line.
// Nothing is drawn past the current tick: the future has not been simulated.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import type { Logic } from "@/lib/nexus/digital/logic";
import { valueAt, type Change } from "@/lib/nexus/digital/sim";
import { IClose } from "@/components/originkit/ui/build/editor/ui";
import { LOGIC_COLOR, logicColor } from "./style";

export type AnalyzerSignal = { readonly id: string; readonly label: string; readonly changes: ReadonlyArray<Change> };

const ROW = 30;
const RULER = 20;
const HI = 7;
const LO = ROW - 7;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function tickStep(span: number, width: number): number {
  const maxLabels = Math.max(2, Math.floor(width / 46));
  for (const s of [1, 2, 4, 5, 8, 10, 16, 20, 25, 50, 100, 200, 500, 1000]) if (span / s <= maxLabels) return s;
  return Math.ceil(span / maxLabels);
}

export default function Analyzer({ signals, now, window: span, onRemove }: { signals: ReadonlyArray<AnalyzerSignal>; now: number; window: number; onRemove: (id: string) => void }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [cursor, setCursor] = useState<number | null>(null);
  const t1 = Math.max(now, span);
  const t0 = t1 - span;
  const x = (t: number) => ((t - t0) / span) * width;
  const h = RULER + signals.length * ROW;
  const step = tickStep(span, width || 600);
  const hatch = `la-hatch-${uid}`;
  const cur = cursor === null ? null : Math.min(now, Math.max(t0, cursor));
  const readAt = cur ?? now;

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    setCursor(Math.round(t0 + ((e.clientX - r.left) / r.width) * span));
  };
  const onKey = (e: KeyboardEvent) => {
    const base = cur ?? now;
    const big = Math.max(1, step);
    const next =
      e.key === "ArrowLeft" ? base - (e.shiftKey ? big : 1)
      : e.key === "ArrowRight" ? base + (e.shiftKey ? big : 1)
      : e.key === "PageDown" ? base - big
      : e.key === "PageUp" ? base + big
      : e.key === "Home" ? t0
      : e.key === "End" ? now
      : e.key === "Escape" ? null
      : undefined;
    if (next === undefined) return;
    e.preventDefault();
    setCursor(next === null ? null : Math.min(now, Math.max(t0, next)));
  };

  const readout = signals.map((s) => `${s.label} = ${valueAt(s.changes, readAt) ?? "—"}`).join(", ");

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="grid min-w-0 grid-cols-[minmax(74px,96px)_minmax(0,1fr)] gap-x-2">
        {/* labels and readout */}
        <div className="flex flex-col">
          <div style={{ height: RULER }} className="flex items-end pb-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">
            {cur === null ? `t = ${now}` : `cursor ${cur}`}
          </div>
          {signals.map((s, i) => {
            const v = valueAt(s.changes, readAt);
            return (
              <div key={s.id} style={{ height: ROW }} className="flex min-w-0 items-center gap-1 border-t border-[var(--border)]/60">
                <span aria-hidden="true" className="grid size-[15px] shrink-0 place-items-center rounded-[3px] bg-[#6366f1] font-[family-name:var(--font-mono)] text-[8.5px] text-[var(--fg)]">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-[family-name:var(--font-mono)] text-[11px] text-[var(--fg)]" title={s.label}>
                  {s.label}
                </span>
                <span className="w-3 shrink-0 text-right font-[family-name:var(--font-mono)] text-[11px] tabular-nums" style={{ color: v === 0 ? "#9aa4b6" : logicColor(v) }}>
                  {v ?? "—"}
                </span>
                <button type="button" onClick={() => onRemove(s.id)} aria-label={`Remove ${s.label} from the analyser`} title="Remove" className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 text-[var(--muted)] hover:text-[var(--fg)]">
                  <IClose width={11} height={11} />
                </button>
              </div>
            );
          })}
        </div>

        {/* traces */}
        <div
          ref={boxRef}
          className="relative min-w-0 touch-pan-y rounded-[var(--radius-sm)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          style={{ height: h }}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setCursor(null)}
          tabIndex={0}
          role="slider"
          aria-label="Logic analyser cursor (arrow keys move it one tick, Shift + arrows one division, Home/End, Escape clears)"
          aria-valuemin={t0}
          aria-valuemax={now}
          aria-valuenow={readAt}
          aria-valuetext={`Tick ${readAt}: ${readout || "no signals"}`}
          onKeyDown={onKey}
        >
          {width > 0 && (
            <svg width={width} height={h} className="absolute inset-0 block" aria-hidden="true">
              <defs>
                <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" fill="rgba(212,166,74,0.10)" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke={LOGIC_COLOR.X} strokeWidth="1.4" strokeOpacity="0.85" />
                </pattern>
              </defs>
              {/* ruler */}
              {Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => Math.ceil(t0 / step) * step + i * step)
                .filter((t) => t <= t1)
                .map((t) => (
                  <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1={RULER - 5} y2={h} stroke="rgba(154,164,182,0.09)" shapeRendering="crispEdges" />
                    <text x={Math.min(width - 2, Math.max(2, x(t)))} y={RULER - 8} textAnchor={x(t) < 10 ? "start" : x(t) > width - 14 ? "end" : "middle"} fontSize={9.5} fontFamily="var(--font-mono)" fill="#9aa4b6">
                      {t}
                    </text>
                  </g>
                ))}
              <line x1={0} x2={width} y1={RULER - 0.5} y2={RULER - 0.5} stroke="rgba(154,164,182,0.25)" />
              {/* unsimulated future (only before the window fills) */}
              {now < t1 && <rect x={x(now)} y={RULER} width={width - x(now)} height={h - RULER} fill="rgba(154,164,182,0.03)" />}
              {signals.map((s, i) => (
                <Trace key={s.id} changes={s.changes} y={RULER + i * ROW} t0={t0} t1={Math.min(t1, now)} x={x} hatch={hatch} />
              ))}
              {cur !== null && <line x1={x(cur)} x2={x(cur)} y1={RULER - 6} y2={h} stroke="rgba(242,245,250,0.55)" strokeDasharray="3 3" />}
              <line x1={x(now)} x2={x(now)} y1={RULER - 6} y2={h} stroke="rgba(99,102,241,0.65)" />
            </svg>
          )}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {cur === null ? "" : `Tick ${cur}: ${readout}`}
      </p>
    </div>
  );
}

function Trace({ changes, y, t0, t1, x, hatch }: { changes: ReadonlyArray<Change>; y: number; t0: number; t1: number; x: (t: number) => number; hatch: string }) {
  type Seg = { a: number; b: number; v: Logic };
  const segs: Seg[] = [];
  for (let i = 0; i < changes.length; i++) {
    const a = Math.max(changes[i].t, t0);
    const b = Math.min(changes[i + 1]?.t ?? t1, t1);
    if (b < a || (b === a && i < changes.length - 1)) continue;
    segs.push({ a, b, v: changes[i].v });
  }
  const yHi = y + HI;
  const yLo = y + LO;
  const yMid = (yHi + yLo) / 2;
  const lvl = (v: Logic) => (v === 1 ? yHi : v === 0 ? yLo : yMid);
  return (
    <g>
      <line x1={0} x2={x(t1)} y1={y} y2={y} stroke="rgba(26,35,53,0.6)" />
      {segs.map((s, i) => {
        const xa = x(s.a);
        const xb = x(s.b);
        const prev = segs[i - 1];
        const edge = prev && (prev.v === 0 || prev.v === 1) && (s.v === 0 || s.v === 1) ? <line x1={xa} x2={xa} y1={yHi} y2={yLo} stroke={LOGIC_COLOR["1"]} strokeOpacity={0.8} strokeWidth={1.4} /> : null;
        if (s.v === "X")
          return (
            <g key={i}>
              <rect x={xa} y={yHi} width={Math.max(1, xb - xa)} height={yLo - yHi} fill={`url(#${hatch})`} stroke={LOGIC_COLOR.X} strokeWidth={1} />
            </g>
          );
        if (s.v === "Z") return <line key={i} x1={xa} x2={xb} y1={yMid} y2={yMid} stroke={LOGIC_COLOR.Z} strokeWidth={1.4} strokeDasharray="4 3" />;
        return (
          <g key={i}>
            {s.v === 1 && <rect x={xa} y={yHi} width={Math.max(0, xb - xa)} height={yLo - yHi} fill="rgba(34,211,238,0.07)" />}
            <line x1={xa} x2={xb} y1={lvl(s.v)} y2={lvl(s.v)} stroke={s.v === 1 ? LOGIC_COLOR["1"] : "#64748b"} strokeWidth={s.v === 1 ? 1.8 : 1.5} />
            {edge}
          </g>
        );
      })}
    </g>
  );
}
