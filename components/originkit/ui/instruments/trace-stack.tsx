"use client";

// Stacked, time-aligned traces (message / carrier / modulated output; continuous signal / samples / reconstruction).
// Every row shares one time axis [tStart, tEnd]. Each series is drawn from its own samples (fs, t0): lines are
// min/max-decimated per pixel column so dense records stay exact in envelope; stems mark sample instants.

import { useId, useMemo, useRef, useState, type PointerEvent } from "react";

import { useFormat } from "@/components/originkit/ui/shell/controls";
import { TRACE } from "./core";

export type TraceSeries = {
  readonly label: string;
  readonly color: string;
  readonly samples: ArrayLike<number>;
  /** Sample rate, Hz. */
  readonly fs: number;
  /** Time of samples[0], s. */
  readonly t0?: number;
  readonly style?: "line" | "dashed" | "step" | "stems" | "dots";
  readonly width?: number;
  readonly opacity?: number;
};

export type TraceRow = {
  readonly label: string;
  readonly unit?: string;
  /** Vertical range [min, max]. */
  readonly range: readonly [number, number];
  readonly series: ReadonlyArray<TraceSeries>;
  /** Row height in px. */
  readonly height?: number;
};

const W = 1000;

type Drawn =
  | { readonly kind: "line"; readonly style: string; readonly d: string }
  | { readonly kind: "pts"; readonly style: string; readonly pts: ReadonlyArray<{ x: number; y: number }>; readonly zero: number };

function linePath(s: TraceSeries, tStart: number, tEnd: number, y: (v: number) => number, step: boolean): string {
  const t0 = s.t0 ?? 0;
  const span = tEnd - tStart;
  const i0 = Math.max(0, Math.floor((tStart - t0) * s.fs) - 1);
  const i1 = Math.min(s.samples.length - 1, Math.ceil((tEnd - t0) * s.fs) + 1);
  if (i1 <= i0) return "";
  const x = (i: number) => ((t0 + i / s.fs - tStart) / span) * W;
  const perCol = (i1 - i0) / W;
  const out: string[] = [];
  if (perCol > 3 && !step) {
    // min/max per column
    let col = Math.floor(x(i0));
    let mn = Infinity;
    let mx = -Infinity;
    let first = NaN;
    let lastV = NaN;
    for (let i = i0; i <= i1; i++) {
      const c = Math.floor(x(i));
      const v = s.samples[i];
      if (c !== col) {
        if (mn <= mx) out.push(`${col},${y(first).toFixed(1)}`, `${col},${y(mn).toFixed(1)}`, `${col},${y(mx).toFixed(1)}`, `${col},${y(lastV).toFixed(1)}`);
        col = c;
        mn = Infinity;
        mx = -Infinity;
        first = v;
      }
      if (Number.isNaN(first)) first = v;
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      lastV = v;
    }
    if (mn <= mx) out.push(`${col},${y(first).toFixed(1)}`, `${col},${y(mn).toFixed(1)}`, `${col},${y(mx).toFixed(1)}`, `${col},${y(lastV).toFixed(1)}`);
    return out.join(" ");
  }
  for (let i = i0; i <= i1; i++) {
    const v = s.samples[i];
    if (!Number.isFinite(v)) continue;
    if (step && out.length) out.push(`${x(i).toFixed(2)},${y(s.samples[i - 1] ?? v).toFixed(1)}`);
    out.push(`${x(i).toFixed(2)},${y(v).toFixed(1)}`);
  }
  if (step && i1 >= i0) out.push(`${Math.min(W, x(i1 + 1)).toFixed(2)},${y(s.samples[i1]).toFixed(1)}`);
  return out.join(" ");
}

export default function TraceStack({ rows, tStart, tEnd, ariaLabel, hover = true }: { rows: ReadonlyArray<TraceRow>; tStart: number; tEnd: number; ariaLabel?: string; hover?: boolean }) {
  const fmt = useFormat();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const boxRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const span = tEnd - tStart;

  const drawn = useMemo<Drawn[][]>(
    () =>
      rows.map((row) => {
        const h = 100;
        const [lo, hi] = row.range;
        const y = (v: number) => h - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * h;
        return row.series.map((s) => {
          const style = s.style ?? "line";
          if (style === "stems" || style === "dots") {
            const t0 = s.t0 ?? 0;
            const pts: { x: number; y: number }[] = [];
            const i0 = Math.max(0, Math.ceil((tStart - t0) * s.fs - 1e-9));
            const i1 = Math.min(s.samples.length - 1, Math.floor((tEnd - t0) * s.fs + 1e-9));
            for (let i = i0; i <= i1 && pts.length < 600; i++) pts.push({ x: ((t0 + i / s.fs - tStart) / span) * W, y: y(s.samples[i]) });
            return { kind: "pts" as const, style, pts, zero: y(Math.min(hi, Math.max(lo, 0))) };
          }
          return { kind: "line" as const, style, d: linePath(s, tStart, tEnd, y, style === "step") };
        });
      }),
    [rows, tStart, tEnd, span],
  );

  const ticks = useMemo(() => {
    const raw = span / 6;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p;
    const step = (m <= 1.0001 ? 1 : m <= 2.0001 ? 2 : m <= 5.0001 ? 5 : 10) * p; // round up: at most ~6 labels
    const out: number[] = [];
    for (let t = Math.ceil(tStart / step) * step; t <= tEnd + step * 1e-6; t += step) out.push(t);
    return out;
  }, [tStart, tEnd, span]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!hover) return;
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    setCursor(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  const tc = cursor === null ? null : tStart + cursor * span;
  const valueAt = (s: TraceSeries, t: number) => {
    const i = Math.round((t - (s.t0 ?? 0)) * s.fs);
    return i >= 0 && i < s.samples.length ? s.samples[i] : NaN;
  };

  return (
    <div className="screen flex min-w-0 flex-col gap-[var(--space-2)] p-[var(--space-3)]">
      <div ref={boxRef} className="relative ml-[40px] flex flex-col gap-[var(--space-2)] touch-pan-y" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setCursor(null)} role="group" aria-label={ariaLabel}>
        {rows.map((row, ri) => {
          const h = row.height ?? 110;
          const [lo, hi] = row.range;
          const y0 = 100 - ((0 - lo) / (hi - lo)) * 100;
          return (
            <div key={ri} className="relative" style={{ height: h }}>
              <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={`${row.label}: ${row.series.map((s) => s.label).join(", ")}`}>
                <defs>
                  <clipPath id={`ts-${uid}-${ri}`}>
                    <rect x={0} y={-2} width={W} height={104} />
                  </clipPath>
                </defs>
                <g className="nx-graticule" shapeRendering="crispEdges">
                  {ticks.map((t, i) => (
                    <line key={i} x1={((t - tStart) / span) * W} x2={((t - tStart) / span) * W} y1={0} y2={100} stroke={TRACE.grid} vectorEffect="non-scaling-stroke" />
                  ))}
                  {[0.25, 0.5, 0.75].map((f) => (
                    <line key={f} x1={0} x2={W} y1={f * 100} y2={f * 100} stroke="rgba(154,164,182,0.06)" vectorEffect="non-scaling-stroke" />
                  ))}
                </g>
                <rect x={0} y={0} width={W} height={100} fill="none" stroke="rgba(154,164,182,0.18)" vectorEffect="non-scaling-stroke" />
                {lo < 0 && hi > 0 && <line x1={0} x2={W} y1={y0} y2={y0} stroke={TRACE.axis} vectorEffect="non-scaling-stroke" />}
                <g clipPath={`url(#ts-${uid}-${ri})`}>
                  {drawn[ri].map((d, si) => {
                    const s = row.series[si];
                    if (d.kind === "line") {
                      return d.d ? (
                        <polyline
                          key={si}
                          points={d.d}
                          fill="none"
                          stroke={s.color}
                          strokeOpacity={s.opacity ?? 1}
                          strokeWidth={s.width ?? 1.5}
                          strokeDasharray={d.style === "dashed" ? "6 5" : undefined}
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      ) : null;
                    }
                    return d.style === "stems" ? (
                      <g key={si}>
                        {d.pts.map((p, k) => (
                          <line key={k} x1={p.x} x2={p.x} y1={d.zero} y2={p.y} stroke={s.color} strokeOpacity={0.7} vectorEffect="non-scaling-stroke" />
                        ))}
                      </g>
                    ) : null;
                  })}
                </g>
              </svg>
              {/* stem heads as HTML dots so they stay round under the stretched viewBox */}
              {drawn[ri].map((d, si) =>
                d.kind === "pts" && d.pts.length <= 300
                  ? d.pts.map((p, k) => (
                      <span key={`${si}-${k}`} aria-hidden="true" className="pointer-events-none absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${(p.x / W) * 100}%`, top: `${p.y}%`, background: row.series[si].color }} />
                    ))
                  : null,
              )}
              <span aria-hidden="true" className="absolute top-0 right-full mr-1.5 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">{fmtTick(hi)}</span>
              <span aria-hidden="true" className="absolute right-full bottom-0 mr-1.5 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">{fmtTick(lo)}</span>
              <span className="pointer-events-none absolute top-1 left-1.5 flex flex-wrap gap-x-[var(--space-3)] rounded-[3px] bg-[rgba(3,6,11,0.75)] px-1 font-[family-name:var(--font-mono)] text-[10.5px]">
                <span className="text-[var(--muted)]">{row.label}</span>
                {row.series.map((s, si) => (
                  <span key={si} style={{ color: s.color }}>
                    {s.label}
                    {tc !== null && Number.isFinite(valueAt(s, tc)) ? ` ${fmt(valueAt(s, tc), row.unit ?? "", 3)}` : ""}
                  </span>
                ))}
              </span>
              {cursor !== null && <span aria-hidden="true" className="pointer-events-none absolute top-0 bottom-0 w-px bg-[rgba(242,245,250,0.45)]" style={{ left: `${cursor * 100}%` }} />}
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="relative ml-[40px] h-4 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">
        {ticks.map((t, i) => {
          const x = ((t - tStart) / span) * 100;
          return (
            <span key={i} className="absolute top-0 whitespace-nowrap" style={{ left: `${x}%`, transform: x > 92 ? "translateX(-100%)" : x < 4 ? "none" : "translateX(-50%)" }}>
              {fmt(t, "s", 3)}
            </span>
          );
        })}
      </div>
      {tc !== null && <span className="sr-only" aria-live="polite">t = {fmt(tc, "s", 4)}</span>}
    </div>
  );
}

function fmtTick(v: number): string {
  return Math.abs(v) >= 100 || v === Math.round(v) ? String(Math.round(v * 100) / 100) : v.toPrecision(2);
}
