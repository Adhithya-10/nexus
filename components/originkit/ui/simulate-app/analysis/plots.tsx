"use client";

// Small SVG charts for the analysis lab. Every mark is a computed value; axes carry units; nothing is smoothed.

import { formatSI } from "@/lib/nexus/units";

const W = 640;
const PAD = { l: 64, r: 16, t: 14, b: 40 };
const AX = "#3a465e";
const TXT = "#9aa4b6";

export const fmtAxis = (v: number, unit: string) => (Number.isFinite(v) ? formatSI(Math.abs(v) < 1e-15 ? 0 : v, unit, 3).text : "—");

function niceTicks(lo: number, hi: number, n = 5): number[] {
  if (!(hi > lo)) return [lo];
  const step0 = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}
function logTicks(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let k = Math.floor(Math.log10(lo)); k <= Math.ceil(Math.log10(hi)); k++) if (10 ** k >= lo * 0.999 && 10 ** k <= hi * 1.001) out.push(10 ** k);
  return out.length >= 2 ? out : niceTicks(lo, hi);
}

type Axis = { lo: number; hi: number; log: boolean; unit: string; label: string };
function scaler(a: Axis, p0: number, p1: number) {
  const f = (v: number) => (a.log ? Math.log10(v) : v);
  const lo = f(a.lo);
  const hi = f(a.hi);
  return (v: number) => p0 + ((f(v) - lo) / (hi - lo || 1)) * (p1 - p0);
}
function range(vals: number[], log: boolean, pad = 0.06): [number, number] {
  const v = vals.filter((x) => Number.isFinite(x) && (!log || x > 0));
  if (!v.length) return [0, 1];
  let lo = Math.min(...v);
  let hi = Math.max(...v);
  if (log) return lo === hi ? [lo / 2, hi * 2] : [lo, hi];
  if (lo === hi) {
    const d = Math.abs(lo) * 0.05 || 1;
    return [lo - d, hi + d];
  }
  const d = (hi - lo) * pad;
  return [lo - d, hi + d];
}

function Frame({ x, y, H, children, title }: { x: Axis; y: Axis; H: number; children: React.ReactNode; title: string }) {
  const sx = scaler(x, PAD.l, W - PAD.r);
  const sy = scaler(y, H - PAD.b, PAD.t);
  const xt = x.log ? logTicks(x.lo, x.hi) : niceTicks(x.lo, x.hi);
  const yt = y.log ? logTicks(y.lo, y.hi) : niceTicks(y.lo, y.hi);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="block h-auto w-full">
      {yt.map((t) => (
        <g key={`y${t}`}>
          <line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} stroke="#141c2b" />
          <text x={PAD.l - 6} y={sy(t) + 3.5} fontSize={10} textAnchor="end" fill={TXT} style={{ fontFamily: "var(--font-mono)" }}>{fmtAxis(t, y.unit)}</text>
        </g>
      ))}
      {xt.map((t) => (
        <g key={`x${t}`}>
          <line y1={PAD.t} y2={H - PAD.b} x1={sx(t)} x2={sx(t)} stroke="#141c2b" />
          <text y={H - PAD.b + 14} x={sx(t)} fontSize={10} textAnchor="middle" fill={TXT} style={{ fontFamily: "var(--font-mono)" }}>{fmtAxis(t, x.unit)}</text>
        </g>
      ))}
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="none" stroke={AX} />
      <text x={(PAD.l + W - PAD.r) / 2} y={H - 6} fontSize={10.5} textAnchor="middle" fill={TXT}>{x.label}</text>
      <text x={12} y={(PAD.t + H - PAD.b) / 2} fontSize={10.5} textAnchor="middle" fill={TXT} transform={`rotate(-90 12 ${(PAD.t + H - PAD.b) / 2})`}>{y.label}</text>
      <g>{children}</g>
    </svg>
  );
}

export type Series = { readonly label: string; readonly x: ReadonlyArray<number>; readonly y: ReadonlyArray<number | null>; readonly colour: string; readonly markers?: boolean };

export function LinePlot({ series, xLabel, xUnit, yLabel, yUnit, xLog = false, H = 260, hLines = [], title }: { series: ReadonlyArray<Series>; xLabel: string; xUnit: string; yLabel: string; yUnit: string; xLog?: boolean; H?: number; hLines?: ReadonlyArray<{ y: number; label: string; colour: string }>; title: string }) {
  const xs = series.flatMap((s) => [...s.x]);
  const ys = [...series.flatMap((s) => s.y.filter((v): v is number => v !== null)), ...hLines.map((h) => h.y)];
  const [x0, x1] = range(xs, xLog, 0);
  const [y0, y1] = range(ys, false);
  const x: Axis = { lo: x0, hi: x1, log: xLog, unit: xUnit, label: xLabel };
  const y: Axis = { lo: y0, hi: y1, log: false, unit: yUnit, label: yLabel };
  const sx = scaler(x, PAD.l, W - PAD.r);
  const sy = scaler(y, H - PAD.b, PAD.t);
  return (
    <Frame x={x} y={y} H={H} title={title}>
      {hLines.map((h) => (
        <g key={h.label}>
          <line x1={PAD.l} x2={W - PAD.r} y1={sy(h.y)} y2={sy(h.y)} stroke={h.colour} strokeDasharray="5 4" />
          <text x={W - PAD.r - 4} y={sy(h.y) - 4} fontSize={10} textAnchor="end" fill={h.colour}>{h.label}</text>
        </g>
      ))}
      {series.map((s, k) => {
        const segs: string[] = [];
        let cur = "";
        s.x.forEach((xv, i) => {
          const yv = s.y[i];
          if (yv === null || !Number.isFinite(yv) || (xLog && !(xv > 0))) {
            if (cur) segs.push(cur);
            cur = "";
            return;
          }
          cur += `${cur ? "L" : "M"}${sx(xv).toFixed(2)},${sy(yv).toFixed(2)}`;
        });
        if (cur) segs.push(cur);
        return (
          <g key={k}>
            {segs.map((d, i) => <path key={i} d={d} fill="none" stroke={s.colour} strokeWidth={1.6} />)}
            {s.markers && s.x.map((xv, i) => (s.y[i] === null ? null : <circle key={i} cx={sx(xv)} cy={sy(s.y[i]!)} r={2.6} fill={s.colour} />))}
          </g>
        );
      })}
    </Frame>
  );
}

export function HistogramPlot({ edges, counts, unit, label, limits = [], nominal, H = 220, title }: { edges: ReadonlyArray<number>; counts: ReadonlyArray<number>; unit: string; label: string; limits?: ReadonlyArray<{ v: number; label: string }>; nominal?: number | null; H?: number; title: string }) {
  const x: Axis = { lo: Math.min(edges[0], ...limits.map((l) => l.v)), hi: Math.max(edges[edges.length - 1], ...limits.map((l) => l.v)), log: false, unit, label };
  if (x.hi === x.lo) { x.lo -= 1; x.hi += 1; }
  const y: Axis = { lo: 0, hi: Math.max(1, ...counts) * 1.08, log: false, unit: "", label: "runs" };
  const sx = scaler(x, PAD.l, W - PAD.r);
  const sy = scaler(y, H - PAD.b, PAD.t);
  return (
    <Frame x={x} y={y} H={H} title={title}>
      {counts.map((c, i) => (
        <rect key={i} x={sx(edges[i]) + 0.5} width={Math.max(0.5, sx(edges[i + 1]) - sx(edges[i]) - 1)} y={sy(c)} height={sy(0) - sy(c)} fill="rgba(34,211,238,0.55)" />
      ))}
      {nominal !== undefined && nominal !== null && <line x1={sx(nominal)} x2={sx(nominal)} y1={PAD.t} y2={H - PAD.b} stroke="#f2f5fa" strokeDasharray="2 3" />}
      {limits.map((l) => (
        <g key={l.label}>
          <line x1={sx(l.v)} x2={sx(l.v)} y1={PAD.t} y2={H - PAD.b} stroke="#d4a64a" strokeDasharray="5 4" />
          <text x={sx(l.v) + 3} y={PAD.t + 11} fontSize={10} fill="#d4a64a">{l.label}</text>
        </g>
      ))}
    </Frame>
  );
}

export function ScatterPlot({ x, y, xUnit, yUnit, xLabel, yLabel, colours, H = 240, title }: { x: ReadonlyArray<number>; y: ReadonlyArray<number>; xUnit: string; yUnit: string; xLabel: string; yLabel: string; colours?: ReadonlyArray<string>; H?: number; title: string }) {
  const [x0, x1] = range([...x], false);
  const [y0, y1] = range([...y], false);
  const ax: Axis = { lo: x0, hi: x1, log: false, unit: xUnit, label: xLabel };
  const ay: Axis = { lo: y0, hi: y1, log: false, unit: yUnit, label: yLabel };
  const sx = scaler(ax, PAD.l, W - PAD.r);
  const sy = scaler(ay, H - PAD.b, PAD.t);
  return (
    <Frame x={ax} y={ay} H={H} title={title}>
      {x.map((xv, i) => <circle key={i} cx={sx(xv)} cy={sy(y[i])} r={1.8} fill={colours?.[i] ?? "rgba(34,211,238,0.7)"} />)}
    </Frame>
  );
}

export function RankedBars({ rows, title }: { rows: ReadonlyArray<{ label: string; value: number | null; note?: string }>; title: string }) {
  const max = Math.max(1e-12, ...rows.map((r) => Math.abs(r.value ?? 0)));
  return (
    <ul aria-label={title} className="m-0 flex list-none flex-col gap-1.5 p-0">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(90px,140px)_1fr_minmax(70px,auto)] items-center gap-2 text-[12px]">
          <span className="truncate font-[family-name:var(--font-mono)] text-[var(--fg)]">{r.label}</span>
          <span className="relative h-3.5 rounded-[2px] bg-[rgba(242,245,250,0.04)]">
            {r.value !== null && (
              <span className="absolute inset-y-0 rounded-[2px]" style={{ left: r.value >= 0 ? "50%" : `${50 - (Math.abs(r.value) / max) * 50}%`, width: `${(Math.abs(r.value) / max) * 50}%`, background: r.value >= 0 ? "rgba(34,211,238,0.7)" : "rgba(212,166,74,0.75)" }} />
            )}
            <span className="absolute inset-y-[-2px] left-1/2 w-px bg-[#3a465e]" aria-hidden="true" />
          </span>
          <span className="text-right font-[family-name:var(--font-mono)] tabular-nums text-[var(--muted)]">{r.value === null ? (r.note ?? "—") : r.value.toPrecision(4)}</span>
        </li>
      ))}
    </ul>
  );
}

/** n distinct trace colours from cyan through indigo to gold. */
export function ramp(n: number): string[] {
  const stops = [[34, 211, 238], [99, 102, 241], [212, 166, 74]];
  return Array.from({ length: n }, (_, i) => {
    const t = n <= 1 ? 0 : i / (n - 1);
    const s = t < 0.5 ? 0 : 1;
    const u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    const c = stops[s].map((a, k) => Math.round(a + (stops[s + 1][k] - a) * u));
    return `rgb(${c.join(",")})`;
  });
}
