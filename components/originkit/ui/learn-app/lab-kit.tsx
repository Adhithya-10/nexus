"use client";

// Building blocks for the lesson labs: the lab frame, a plot that draws computed series, schematic symbols, current-flow
// markers and an animation clock that only runs while the figure is on screen and motion is allowed. Nothing here
// invents numbers: every series and readout is passed in by a lab that computed it from lib/nexus.

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

import { OriginBadge } from "@/components/originkit/ui/shell/controls";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";
import type { SignalOrigin } from "@/lib/nexus/models";

// ---------- Visibility and animation ----------

/** True while the element is at least partly on screen. */
export function useInView(ref: RefObject<Element | null>, rootMargin = "0px"): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

/**
 * Seconds of animation time. Advances on requestAnimationFrame only while `enabled`, the element is on screen and
 * reduced motion is off; otherwise the loop is stopped (no frames requested) and the time holds still.
 */
export function useAnimationTime(ref: RefObject<Element | null>, enabled = true): { t: number; running: boolean } {
  const reduced = useReducedMotion();
  const inView = useInView(ref);
  const running = enabled && inView && !reduced;
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setT((x) => x + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  return { t, running };
}

// ---------- Frame ----------

/** Lab SVGs are drawn on a 400-unit-wide viewBox with 11–13 unit labels; at 460 px (a little padding included) every label is ≥ 12 px. */
const FIGURE_MIN_WIDTH = 460;

/**
 * The figure screen. Its drawing never shrinks below FIGURE_MIN_WIDTH, so labels stay legible on phones; when the
 * screen is narrower than that it scrolls sideways, becomes a keyboard-focusable region and says so.
 */
function FigureScreen({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setOverflow(el.scrollWidth > el.clientWidth + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <div
        ref={ref}
        className="screen relative overflow-x-auto overflow-y-hidden overscroll-x-contain focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        {...(overflow ? { tabIndex: 0, role: "region", "aria-label": `${title} (scrolls sideways)` } : {})}
      >
        <div className="relative" style={{ minWidth: FIGURE_MIN_WIDTH }}>{children}</div>
      </div>
      {overflow && <p className="m-0 -mt-[var(--space-2)] text-[12px] text-[var(--muted)]">Drawn at full size: swipe the figure sideways to see all of it.</p>}
    </>
  );
}

export function LabFrame({
  fig,
  title,
  origin = "educational-model",
  children,
  controls,
  readouts,
  footnote,
  toolbar,
}: {
  fig: string;
  title: string;
  /** Signal-origin badge; null for a lab that applies an exact standard rather than a model. */
  origin?: SignalOrigin | null;
  children: ReactNode;
  controls?: ReactNode;
  readouts?: ReactNode;
  footnote?: ReactNode;
  toolbar?: ReactNode;
}) {
  return (
    <section aria-label={title} className="instrument @container flex min-w-0 flex-col gap-[var(--space-4)] p-[var(--space-4)]">
      <header className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="label text-[11px]">{fig}</span>
          <h2 className="m-0 text-[17px] font-medium leading-tight tracking-[-0.01em]">{title}</h2>
        </div>
        {origin && <OriginBadge origin={origin} />}
      </header>
      {toolbar && <div className="flex flex-wrap items-center gap-[var(--space-2)]">{toolbar}</div>}
      <FigureScreen title={title}>{children}</FigureScreen>
      {readouts && (
        <div aria-live="polite" className="grid grid-cols-2 gap-x-[var(--space-4)] gap-y-[var(--space-3)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-[var(--space-3)] @min-[420px]:grid-cols-3">
          {readouts}
        </div>
      )}
      {controls && <div className="grid gap-x-[var(--space-4)] gap-y-[var(--space-2)] @min-[420px]:grid-cols-2">{controls}</div>}
      {footnote && <p className="m-0 text-[12.5px] leading-[1.55] text-[var(--muted)]">{footnote}</p>}
    </section>
  );
}

/** A compact read-out cell for LabFrame (pre-formatted text, so labs control units and digits). */
export function Cell({ label, value, tone = "fg", note }: { label: string; value: ReactNode; tone?: "fg" | "accent" | "gold" | "muted"; note?: ReactNode }) {
  const colour = tone === "accent" ? "text-[var(--accent)]" : tone === "gold" ? "text-[var(--gold)]" : tone === "muted" ? "text-[var(--muted)]" : "text-[var(--fg)]";
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--muted)]">{label}</span>
      <span className={`font-[family-name:var(--font-mono)] text-[16px] leading-tight tabular-nums ${colour}`}>{value}</span>
      {note && <span className="text-[11.5px] leading-snug text-[var(--muted)]">{note}</span>}
    </div>
  );
}

/** A small pill toggle row (choices inside a lab), keyboard accessible. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<{ v: T; label: ReactNode }>; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={o.v === value}
          onClick={() => onChange(o.v)}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-transparent px-3 font-[family-name:var(--font-mono)] text-[11.5px] uppercase tracking-[0.08em] text-[var(--muted)] transition-colors hover:text-[var(--fg)] aria-pressed:border-[color-mix(in_oklab,var(--accent)_55%,var(--border))] aria-pressed:bg-[rgba(34,211,238,0.07)] aria-pressed:text-[var(--fg)]"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Plot ----------

export type Pt = readonly [number, number];
export type Series = { id: string; points: ReadonlyArray<Pt>; colour: string; width?: number; dash?: string; opacity?: number };
export type Axis = { min: number; max: number; ticks: ReadonlyArray<number>; format: (v: number) => string; label: string };
export type Scales = { sx: (x: number) => number; sy: (y: number) => number; left: number; right: number; top: number; bottom: number };

/** Samples f over [x0, x1] with n intervals. */
export function sample(f: (x: number) => number, x0: number, x1: number, n = 160): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    out.push([x, f(x)]);
  }
  return out;
}

/**
 * An engineering prefix for an axis whose values reach `max`: { factor, unit } so ticks can be printed as plain numbers
 * with the unit in the axis label, e.g. siAxis(0.05, "A") → { factor: 1e-3, unit: "mA" }.
 */
export function siAxis(max: number, unit: string): { factor: number; unit: string; tick: (v: number) => string } {
  const prefixes: [string, number][] = [["G", 1e9], ["M", 1e6], ["k", 1e3], ["", 1], ["m", 1e-3], ["µ", 1e-6], ["n", 1e-9], ["p", 1e-12]];
  const a = Math.abs(max);
  const [p, factor] = prefixes.find(([, f]) => a >= f * 0.999) ?? prefixes[prefixes.length - 1];
  return { factor, unit: `${p}${unit}`, tick: (v: number) => String(Number((v / factor).toPrecision(3))) };
}

/** About `count` round tick values covering [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) out.push(k === 0 ? 0 : Number((k * step).toPrecision(12)));
  return out;
}

export function Plot({
  width = 400,
  height = 240,
  x,
  y,
  series,
  ariaLabel,
  children,
  pad = { l: 42, r: 12, t: 14, b: 38 },
}: {
  width?: number;
  height?: number;
  x: Axis;
  y: Axis;
  series: ReadonlyArray<Series>;
  ariaLabel: string;
  children?: (s: Scales) => ReactNode;
  pad?: { l: number; r: number; t: number; b: number };
}) {
  const left = pad.l, right = width - pad.r, top = pad.t, bottom = height - pad.b;
  const sx = (v: number) => left + ((v - x.min) / (x.max - x.min)) * (right - left);
  const sy = (v: number) => bottom - ((v - y.min) / (y.max - y.min)) * (bottom - top);
  const clipId = `plot-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const path = (pts: ReadonlyArray<Pt>) => {
    let d = "";
    let pen = false;
    for (const [px, py] of pts) {
      if (!Number.isFinite(py) || !Number.isFinite(px)) {
        pen = false;
        continue;
      }
      const cy = Math.max(top - 40, Math.min(bottom + 40, sy(py)));
      d += `${pen ? "L" : "M"}${sx(px).toFixed(2)} ${cy.toFixed(2)}`;
      pen = true;
    }
    return d;
  };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" role="img" aria-label={ariaLabel} style={{ fontFamily: "var(--font-mono)" }}>
      <defs>
        <clipPath id={clipId}>
          <rect x={left} y={top - 1} width={right - left} height={bottom - top + 2} />
        </clipPath>
      </defs>
      <g className="nx-graticule">
        {x.ticks.map((t) => (
          <line key={`gx${t}`} x1={sx(t)} x2={sx(t)} y1={top} y2={bottom} stroke="rgba(26,35,53,0.9)" strokeWidth="1" />
        ))}
        {y.ticks.map((t) => (
          <line key={`gy${t}`} x1={left} x2={right} y1={sy(t)} y2={sy(t)} stroke="rgba(26,35,53,0.9)" strokeWidth="1" />
        ))}
      </g>
      <path d={`M${left} ${top}V${bottom}H${right}`} fill="none" stroke="#2a3550" strokeWidth="1" />
      {x.ticks.map((t) => (
        <text key={`tx${t}`} x={sx(t)} y={bottom + 14} textAnchor="middle" fontSize="11" fill="var(--muted)">
          {x.format(t)}
        </text>
      ))}
      {y.ticks.map((t) => (
        <text key={`ty${t}`} x={left - 6} y={sy(t) + 3.5} textAnchor="end" fontSize="11" fill="var(--muted)">
          {y.format(t)}
        </text>
      ))}
      <text x={(left + right) / 2} y={height - 5} textAnchor="middle" fontSize="11.5" fill="var(--fg)" opacity="0.85">
        {x.label}
      </text>
      <text x={10} y={(top + bottom) / 2} textAnchor="middle" fontSize="11.5" fill="var(--fg)" opacity="0.85" transform={`rotate(-90 10 ${(top + bottom) / 2})`}>
        {y.label}
      </text>
      <g clipPath={`url(#${clipId})`}>
        {series.map((s) => (
          <path key={s.id} d={path(s.points)} fill="none" stroke={s.colour} strokeWidth={s.width ?? 2} strokeDasharray={s.dash} opacity={s.opacity ?? 1} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {children?.({ sx, sy, left, right, top, bottom })}
      </g>
    </svg>
  );
}

/** A labelled point on a plot. */
export function Marker({ x, y, colour = "var(--accent)", label, anchor = "start", dy = -10 }: { x: number; y: number; colour?: string; label?: string; anchor?: "start" | "middle" | "end"; dy?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r="7" fill={colour} opacity="0.18" />
      <circle cx={x} cy={y} r="3.6" fill="#03060c" stroke={colour} strokeWidth="2" />
      {label && (
        <text x={x + (anchor === "start" ? 9 : anchor === "end" ? -9 : 0)} y={y + dy} textAnchor={anchor} fontSize="12" fill={colour} style={{ paintOrder: "stroke" }} stroke="#03060c" strokeWidth="3">
          {label}
        </text>
      )}
    </g>
  );
}

// ---------- Schematic symbols (stroke = currentColor unless given) ----------

const SYM = { stroke: "#c7d0de", width: 1.6 };

/** Zig-zag resistor (IEEE) between two points on a horizontal or vertical line, leads included. */
export function Resistor({ x1, y1, x2, y2, label, value, active = false, labelSide = "auto" }: { x1: number; y1: number; x2: number; y2: number; label?: string; value?: string; active?: boolean; labelSide?: "auto" | "left" | "right" | "above" | "below" }) {
  const horizontal = Math.abs(y2 - y1) < Math.abs(x2 - x1);
  const len = horizontal ? x2 - x1 : y2 - y1;
  const body = Math.min(Math.abs(len) * 0.6, 48);
  const s = Math.sign(len) || 1;
  const mid = horizontal ? (x1 + x2) / 2 : (y1 + y2) / 2;
  const a = mid - (s * body) / 2;
  const zig: string[] = [];
  const amp = 6;
  for (let k = 0; k <= 6; k++) {
    const along = a + (s * body * k) / 6;
    const off = k === 0 || k === 6 ? 0 : k % 2 ? -amp : amp;
    zig.push(horizontal ? `${along} ${y1 + off}` : `${x1 + off} ${along}`);
  }
  const d = horizontal ? `M${x1} ${y1}H${a}L${zig.join("L")}H${x2}` : `M${x1} ${y1}V${a}L${zig.join("L")}V${y2}`;
  const side = labelSide === "auto" ? (horizontal ? "above" : "right") : labelSide;
  const cx = horizontal ? mid : x1;
  const cy = horizontal ? y1 : mid;
  const tx = side === "right" ? cx + 14 : side === "left" ? cx - 14 : cx;
  const ty = side === "above" ? cy - 13 : side === "below" ? cy + 22 : cy - 2;
  const anchor = side === "right" ? "start" : side === "left" ? "end" : "middle";
  const inline = side === "above" || side === "below";
  return (
    <g>
      <path d={d} fill="none" stroke={active ? "var(--accent)" : SYM.stroke} strokeWidth={SYM.width} strokeLinejoin="round" />
      {inline ? (
        (label || value) && (
          <text x={tx} y={ty} textAnchor={anchor} fontSize="12.5" fill="var(--fg)">
            {label}
            {value && <tspan fill="var(--muted)">{label ? `  ${value}` : value}</tspan>}
          </text>
        )
      ) : (
        <>
          {label && (
            <text x={tx} y={ty} textAnchor={anchor} fontSize="12.5" fill="var(--fg)">
              {label}
            </text>
          )}
          {value && (
            <text x={tx} y={ty + 15} textAnchor={anchor} fontSize="12" fill="var(--muted)">
              {value}
            </text>
          )}
        </>
      )}
    </g>
  );
}

/** DC source (battery symbol) on a vertical wire from y1 (top, +) to y2 (bottom, −). */
export function Battery({ x, y1, y2, label, value }: { x: number; y1: number; y2: number; label?: string; value?: string }) {
  const mid = (y1 + y2) / 2;
  return (
    <g>
      <path d={`M${x} ${y1}V${mid - 5}M${x} ${mid + 5}V${y2}`} stroke={SYM.stroke} strokeWidth={SYM.width} fill="none" />
      <line x1={x - 14} x2={x + 14} y1={mid - 5} y2={mid - 5} stroke={SYM.stroke} strokeWidth="2" />
      <line x1={x - 8} x2={x + 8} y1={mid + 5} y2={mid + 5} stroke={SYM.stroke} strokeWidth="3.2" />
      <text x={x + 17} y={mid - 9} fontSize="13" fill="var(--gold)">+</text>
      {label && (
        <text x={x - 20} y={mid - 3} textAnchor="end" fontSize="12.5" fill="var(--fg)">
          {label}
        </text>
      )}
      {value && (
        <text x={x - 20} y={mid + 13} textAnchor="end" fontSize="12" fill="var(--muted)">
          {value}
        </text>
      )}
    </g>
  );
}

export function Wire({ d, active = false, dim = false }: { d: string; active?: boolean; dim?: boolean }) {
  return <path d={d} fill="none" stroke={active ? "var(--accent)" : SYM.stroke} strokeOpacity={dim ? 0.35 : 1} strokeWidth={SYM.width} strokeLinejoin="round" strokeLinecap="round" />;
}

export function Node({ x, y, label, colour = "#c7d0de" }: { x: number; y: number; label?: string; colour?: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r="3.2" fill={colour} />
      {label && (
        <text x={x + 7} y={y - 7} fontSize="12.5" fill={colour}>
          {label}
        </text>
      )}
    </g>
  );
}

export function Ground({ x, y }: { x: number; y: number }) {
  return <path d={`M${x} ${y}v6M${x - 10} ${y + 6}h20M${x - 6} ${y + 10}h12M${x - 2.5} ${y + 14}h5`} stroke={SYM.stroke} strokeWidth={SYM.width} fill="none" />;
}

/** A conventional-current arrow at (x, y) pointing along angle (deg, 0 = right, 90 = down), with a label. */
export function CurrentArrow({ x, y, angle, label, colour = "var(--accent)", labelDx = 0, labelDy = -10, anchor = "middle" }: { x: number; y: number; angle: number; label?: string; colour?: string; labelDx?: number; labelDy?: number; anchor?: "start" | "middle" | "end" }) {
  return (
    <g>
      <path d="M-7 -5 L4 0 L-7 5 Z" fill={colour} transform={`translate(${x} ${y}) rotate(${angle})`} />
      {label && (
        <text x={x + labelDx} y={y + labelDy} textAnchor={anchor} fontSize="12" fill={colour} style={{ paintOrder: "stroke" }} stroke="#03060c" strokeWidth="3">
          {label}
        </text>
      )}
    </g>
  );
}

/** Points spaced along a polyline, shifted by `offset` px (wraps), for current-flow markers. */
export function pointsAlong(poly: ReadonlyArray<Pt>, spacing: number, offset: number): Pt[] {
  const segs: { a: Pt; b: Pt; len: number }[] = [];
  let total = 0;
  for (let k = 1; k < poly.length; k++) {
    const a = poly[k - 1], b = poly[k];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len });
    total += len;
  }
  if (!(total > 0) || !(spacing > 0)) return [];
  const out: Pt[] = [];
  const start = ((offset % spacing) + spacing) % spacing;
  for (let s = start; s < total; s += spacing) {
    let rem = s;
    for (const g of segs) {
      if (rem <= g.len) {
        const f = g.len ? rem / g.len : 0;
        out.push([g.a[0] + (g.b[0] - g.a[0]) * f, g.a[1] + (g.b[1] - g.a[1]) * f]);
        break;
      }
      rem -= g.len;
    }
  }
  return out;
}

/**
 * Charge markers moving along a path at a speed proportional to the computed current. The speed is a visual scale
 * (the lab says so); direction follows the sign. Static when the animation clock is stopped.
 */
export function FlowDots({ poly, t, speed, spacing = 22, colour = "var(--accent)", r = 2.2 }: { poly: ReadonlyArray<Pt>; t: number; speed: number; spacing?: number; colour?: string; r?: number }) {
  const pts = pointsAlong(poly, spacing, t * speed);
  return (
    <g aria-hidden="true">
      {pts.map(([px, py], k) => (
        <circle key={k} cx={px} cy={py} r={r} fill={colour} opacity="0.85" />
      ))}
    </g>
  );
}

/** Maps a current magnitude to a marker speed in px/s on a log scale (so µA and A both read), 0 for no current. */
export function flowSpeed(i: number, iRef = 0.01, base = 40): number {
  const a = Math.abs(i);
  if (!(a > 1e-9)) return 0;
  const s = base * (1 + Math.log10(a / iRef) / 3);
  return Math.sign(i) * Math.max(4, Math.min(140, s));
}
