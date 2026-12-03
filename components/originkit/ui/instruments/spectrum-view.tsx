"use client";

// Spectrum display for a single-sided amplitude spectrum from lib/nexus/signal/fft (volts peak per bin).
// Magnitude in dBVpk (20·log10 of the peak amplitude re 1 V) or linear volts; frequency axis linear or logarithmic.
// Peaks are found and frequency-interpolated by findPeaks on the same data that is drawn.

import { useMemo, useState, type ReactNode } from "react";

import { findPeaks, type Spectrum } from "@/lib/nexus/signal/fft";
import { Segmented, useFormat } from "@/components/originkit/ui/shell/controls";
import { TRACE } from "./core";

export type SpectrumMarker = { readonly f: number; readonly label?: string; readonly color?: string };

export type SpectrumViewProps = {
  spectrum: Pick<Spectrum, "freqs" | "mag" | "binHz"> & Partial<Pick<Spectrum, "resolutionHz" | "window" | "nfft" | "n" | "fs">>;
  fMin?: number;
  fMax?: number;
  axis?: "linear" | "log";
  scale?: "db" | "linear";
  /** Show the axis/scale toggles. */
  controls?: boolean;
  /** dB range shown, dBVpk. */
  dbRange?: readonly [number, number];
  /** How many peaks to label (0: none). */
  peaks?: number;
  /** Theory markers (dashed verticals). */
  markers?: ReadonlyArray<SpectrumMarker>;
  color?: string;
  title?: ReactNode;
  ariaLabel?: string;
  /** Plot height in px. */
  height?: number;
  /** Units line for the magnitude axis (a filter response is not in volts). */
  dbLabel?: string;
  linLabel?: string;
};

const W = 1000;
const H = 400;

function niceStep(range: number, target = 6): number {
  const raw = range / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

export default function SpectrumView({
  spectrum,
  fMin,
  fMax,
  axis: axis0 = "linear",
  scale: scale0 = "db",
  controls = true,
  dbRange = [-100, 10],
  peaks = 4,
  markers = [],
  color = TRACE.ch1,
  title = "Spectrum",
  ariaLabel,
  height = 220,
  dbLabel = "dBVpk (re 1 V peak)",
  linLabel = "V peak",
}: SpectrumViewProps) {
  const fmt = useFormat();
  const [axis, setAxis] = useState(axis0);
  const [scale, setScale] = useState(scale0);
  const { freqs, mag } = spectrum;
  const last = freqs[freqs.length - 1] ?? 1;
  const hi = Math.min(fMax ?? last, last);
  const lo = axis === "log" ? Math.max(fMin ?? 0, spectrum.binHz, hi / 1e4) : Math.max(0, fMin ?? 0);
  const [d0, d1] = dbRange;

  const xOf = (f: number) => (axis === "log" ? ((Math.log10(Math.max(f, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * W : ((f - lo) / (hi - lo)) * W);

  const linMax = useMemo(() => {
    let m = 0;
    for (let k = 0; k < mag.length; k++) if (freqs[k] >= lo && freqs[k] <= hi && mag[k] > m) m = mag[k];
    const step = niceStep(m > 0 ? m * 1.1 : 1, 4);
    return Math.max(step, Math.ceil((m * 1.08) / step) * step);
  }, [mag, freqs, lo, hi]);

  const yOf = (a: number) => {
    if (scale === "db") {
      const db = a > 0 ? 20 * Math.log10(a) : -400;
      return ((d1 - Math.max(d0, Math.min(d1, db))) / (d1 - d0)) * H;
    }
    return H - (Math.min(a, linMax) / linMax) * H;
  };

  // Max-per-column decimation over the visible bins.
  const path = useMemo(() => {
    const pts: string[] = [];
    let col = -1;
    let best = 0;
    let bestX = 0;
    const flush = () => {
      if (col >= 0) pts.push(`${bestX.toFixed(1)},${yOf(best).toFixed(1)}`);
    };
    for (let k = 0; k < mag.length; k++) {
      const f = freqs[k];
      if (f < lo || f > hi) continue;
      const x = xOf(f);
      const c = Math.floor(x);
      if (c !== col) {
        flush();
        col = c;
        best = mag[k];
        bestX = x;
      } else if (mag[k] > best) {
        best = mag[k];
        bestX = x;
      }
    }
    flush();
    return pts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mag, freqs, lo, hi, axis, scale, linMax, d0, d1]);

  const found = useMemo(
    () => (peaks > 0 ? findPeaks(spectrum as Spectrum, { count: peaks * 3, relativeFloorDb: -60 }).filter((p) => p.frequency >= lo && p.frequency <= hi).slice(0, peaks) : []),
    [spectrum, peaks, lo, hi],
  );

  // Axis ticks.
  const xticks: { x: number; label: string; major: boolean }[] = [];
  if (axis === "log") {
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
      for (const m of [1, 2, 5]) {
        const f = m * Math.pow(10, e);
        if (f >= lo * 0.999 && f <= hi * 1.001) xticks.push({ x: xOf(f), label: fmt(f, "Hz", 2).replace(".0 ", " "), major: m === 1 });
      }
    }
  } else {
    const step = niceStep(hi - lo, 5);
    for (let f = Math.ceil(lo / step) * step; f <= hi + 1e-9; f += step) xticks.push({ x: xOf(f), label: fmt(f, "Hz", 3), major: true });
  }
  const yticks: { y: number; label: string }[] = [];
  if (scale === "db") for (let d = Math.ceil(d0 / 20) * 20; d <= d1; d += 20) yticks.push({ y: yOf(Math.pow(10, d / 20)), label: `${d}` });
  else {
    const step = niceStep(linMax, 4);
    for (let v = 0; v <= linMax + 1e-12; v += step) yticks.push({ y: yOf(v), label: fmt(v, "V", 2) });
  }

  const label =
    ariaLabel ??
    `Amplitude spectrum, ${fmt(lo, "Hz", 3)} to ${fmt(hi, "Hz", 3)}, ${scale === "db" ? "dBV peak" : "volts peak"}. ${found.length ? `Peaks: ${found.map((p) => `${fmt(p.frequency, "Hz", 4)} at ${fmt(p.amplitude, "V", 3)}`).join(", ")}.` : "No peaks above the floor."}`;

  return (
    <div className="screen flex min-w-0 flex-col gap-[var(--space-2)] p-[var(--space-3)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
        <span className="font-[family-name:var(--font-mono)] text-[11px] tracking-[0.12em] text-[var(--muted)] uppercase">{title}</span>
        {controls && (
          <div className="flex flex-wrap gap-[var(--space-2)]">
            <Segmented label="Magnitude scale" size="sm" value={scale} onChange={setScale} options={[{ v: "db", label: "dB" }, { v: "linear", label: "Lin" }]} />
            <Segmented label="Frequency axis" size="sm" value={axis} onChange={setAxis} options={[{ v: "linear", label: "Lin f" }, { v: "log", label: "Log f" }]} />
          </div>
        )}
      </div>
      <div className="relative ml-[40px]" style={{ height }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={label}>
          <g className="nx-graticule" shapeRendering="crispEdges">
            {xticks.map((t, i) => (
              <line key={`x${i}`} x1={t.x} x2={t.x} y1={0} y2={H} stroke={t.major ? TRACE.grid : "rgba(154,164,182,0.06)"} vectorEffect="non-scaling-stroke" />
            ))}
            {yticks.map((t, i) => (
              <line key={`y${i}`} x1={0} x2={W} y1={t.y} y2={t.y} stroke={TRACE.grid} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
          <rect x={0} y={0} width={W} height={H} fill="none" stroke="rgba(154,164,182,0.18)" vectorEffect="non-scaling-stroke" />
          {markers.map((m, i) =>
            m.f >= lo && m.f <= hi ? (
              <line key={`m${i}`} x1={xOf(m.f)} x2={xOf(m.f)} y1={0} y2={H} stroke={m.color ?? TRACE.math} strokeDasharray="4 5" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" />
            ) : null,
          )}
          {path.length > 1 && (
            <>
              <polygon points={`${path[0].split(",")[0]},${H} ${path.join(" ")} ${path[path.length - 1].split(",")[0]},${H}`} fill={color} fillOpacity="0.08" />
              <polyline points={path.join(" ")} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </>
          )}
          {found.map((p, i) => (
            <circle key={i} cx={xOf(p.frequency)} cy={yOf(p.amplitude)} r="3" fill={TRACE.fg} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {yticks.map((t, i) => (
          <span key={i} aria-hidden="true" className="absolute right-full mr-1.5 -translate-y-1/2 font-[family-name:var(--font-mono)] text-[10px] whitespace-nowrap text-[var(--muted)]" style={{ top: `${(t.y / H) * 100}%` }}>
            {t.label}
          </span>
        ))}
        {found.map((p, i) => {
          const x = (xOf(p.frequency) / W) * 100;
          return (
            <span
              key={i}
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 font-[family-name:var(--font-mono)] text-[10px] leading-none font-semibold text-[var(--fg)]"
              style={{ left: `${x}%`, top: `calc(${Math.max(6, (yOf(p.amplitude) / H) * 100)}% - 16px)` }}
            >
              {i + 1}
            </span>
          );
        })}
        {markers.map((m, i) =>
          m.label && m.f >= lo && m.f <= hi ? (
            <span key={`ml${i}`} aria-hidden="true" className="absolute bottom-1 font-[family-name:var(--font-mono)] text-[10px] whitespace-nowrap" style={{ left: `${(xOf(m.f) / W) * 100}%`, transform: "translateX(4px)", color: m.color ?? "#a5a8f8" }}>
              {m.label}
            </span>
          ) : null,
        )}
      </div>
      <div aria-hidden="true" className="relative ml-[40px] h-4 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">
        {xticks
          .filter((t) => (t.major || axis === "log") && (t.x <= W * 0.93 || t.x >= W * 0.999))
          .map((t, i, arr) => (
            <span key={i} className="absolute top-0 whitespace-nowrap" style={{ left: `${(t.x / W) * 100}%`, transform: i === arr.length - 1 && t.x > W * 0.9 ? "translateX(-100%)" : t.x < 30 ? "none" : "translateX(-50%)" }}>
              {axis === "log" && !t.major && hi / lo > 300 ? "" : t.label}
            </span>
          ))}
      </div>
      {found.length > 0 && (
        <ol className="m-0 flex list-none flex-wrap gap-x-[var(--space-4)] gap-y-1 p-0 font-[family-name:var(--font-mono)] text-[11px]">
          {found.map((p, i) => (
            <li key={i} className="whitespace-nowrap">
              <span className="text-[var(--muted)]">{i + 1}</span> <span className="text-[var(--fg)]">{fmt(p.frequency, "Hz", 4)}</span>
              <span className="text-[var(--muted)]"> · {scale === "db" ? `${(20 * Math.log10(p.amplitude)).toFixed(1)} dBV` : fmt(p.amplitude, "V", 3)}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap justify-between gap-x-[var(--space-3)] font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">
        <span>{scale === "db" ? dbLabel : linLabel}</span>
        <span>
          bin {fmt(spectrum.binHz, "Hz", 3)}
          {spectrum.resolutionHz !== undefined && spectrum.resolutionHz !== spectrum.binHz ? ` · resolution fs/N ${fmt(spectrum.resolutionHz, "Hz", 3)}` : ""}
          {spectrum.window ? ` · ${spectrum.window}` : ""}
          {spectrum.nfft ? ` · N ${spectrum.n ?? spectrum.nfft}${spectrum.n && spectrum.n !== spectrum.nfft ? ` → ${spectrum.nfft}` : ""}` : ""}
        </span>
      </div>
    </div>
  );
}
