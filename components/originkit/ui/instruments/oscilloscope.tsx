"use client";

// A dual-channel digital storage oscilloscope, drawn to scale on a canvas.
//
// Screen: 10 × 8 divisions. x = (t − tStart)/(10·tdiv) of the width; y = centre − (v/vdiv + position) divisions,
// so a 1 V peak sine at 1 V/div spans exactly ±1 division.
// Acquisition (what a DSO does, on any SignalSource): a search record from the acquisition clock is scanned for a
// CH1 rising crossing of the trigger level (with 0.1 div hysteresis); the crossing is refined by bisection on the
// source, placed at the trigger position (the centre), and the display record is read from there. A periodic CH1
// therefore draws a steady picture. No crossing: Auto shows an untriggered sweep from the acquisition clock; Normal
// holds the last triggered record.
// Live: while running the acquisition clock advances every frame, so an untriggered sweep visibly drifts. It runs in
// slow motion (at most half a screen width per real second) so the drift reads as motion rather than flicker;
// triggered sweeps are unaffected. The loop runs only while the page's motion gate says active, never with reduced
// motion (a single static acquisition instead) and never when stopped (the stored record is kept and re-drawn on
// rescaling, as a DSO zooms its memory).
// Measurements are computed from the stored record (lib/nexus/signal/measure), never from generator settings.

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import type { SignalOrigin } from "@/lib/nexus/models";
import { measureAll, measurePhase, type MeasurementSet } from "@/lib/nexus/signal/measure";
import { OriginBadge, Segmented, Slider, ToolButton, useFormat } from "@/components/originkit/ui/shell/controls";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";
import { TDIV_STEPS, TRACE, VDIV_STEPS, dpr, nearestStep, stepAtLeast, useLiveLoop, type SignalSource } from "./core";

const DIVX = 10;
const DIVY = 8;
const TRIG_DIV = 5; // trigger position, divisions from the left

export type ScopeChannelInput = { readonly source: SignalSource | null; readonly label?: string };

export type ScopeStatus = "triggered" | "auto" | "waiting" | "stopped" | "static";

export type ScopeReadings = {
  readonly status: ScopeStatus;
  readonly tdiv: number;
  readonly vdiv: ReadonlyArray<number>;
  readonly on: ReadonlyArray<boolean>;
  readonly channels: ReadonlyArray<MeasurementSet | null>;
  readonly phase: { readonly phaseDeg: number; readonly valid: boolean } | null;
  readonly clipped: ReadonlyArray<boolean>;
  readonly samples: number;
};

export type OscilloscopeProps = {
  /** Up to two channels; CH1 is the trigger source. */
  channels: ReadonlyArray<ScopeChannelInput>;
  /** Where the signals come from, shown as a badge and carried into measurements. */
  origin?: SignalOrigin;
  initial?: { tdiv?: number; vdiv?: ReadonlyArray<number>; position?: ReadonlyArray<number>; triggerLevel?: number };
  /** Called (about four times a second while live) with the latest measurements. */
  onReadings?: (r: ScopeReadings) => void;
  title?: string;
  /** A line under the screen (e.g. what the signal is and is not). */
  note?: ReactNode;
};

type ChState = { on: boolean; vdivI: number; pos: number };
type CursorMode = "off" | "time" | "volt" | "both";
type Record_ = { t0: number; dt: number; count: number; trigT: number; tdiv: number; bufs: Float64Array[]; valid: boolean[] };

const COLORS = [
  { base: TRACE.ch1, bright: TRACE.ch1Bright },
  { base: TRACE.ch2, bright: TRACE.ch2Bright },
];

function Stepper({ label, value, onDown, onUp, atMin, atMax, downLabel, upLabel, color }: { label: string; value: string; onDown: () => void; onUp: () => void; atMin: boolean; atMax: boolean; downLabel: string; upLabel: string; color?: string }) {
  const id = useId();
  const btn =
    "grid size-10 shrink-0 cursor-pointer place-items-center text-[18px] leading-none text-[var(--fg)] transition-colors hover:bg-[rgba(34,211,238,0.08)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-30";
  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5">
      <span id={id} className="text-[13px] text-[var(--muted)]">{label}</span>
      <div className="flex items-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c]">
        <button type="button" onClick={onDown} disabled={atMin} aria-label={downLabel} className={`${btn} border-r border-[var(--border)]`}>−</button>
        <output aria-live="polite" className="min-w-0 flex-1 text-center font-[family-name:var(--font-mono)] text-[14px] whitespace-nowrap tabular-nums" style={{ color: color ?? "var(--accent)" }}>{value}</output>
        <button type="button" onClick={onUp} disabled={atMax} aria-label={upLabel} className={`${btn} border-l border-[var(--border)]`}>+</button>
      </div>
    </div>
  );
}

function Graticule() {
  const L = (k: string, x1: number, y1: number, x2: number, y2: number, stroke: string) => (
    <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} vectorEffect="non-scaling-stroke" />
  );
  const lines: ReactNode[] = [];
  for (let i = 1; i < DIVX; i++) lines.push(L(`v${i}`, i * 100, 0, i * 100, 800, i === 5 ? TRACE.axis : TRACE.grid));
  for (let j = 1; j < DIVY; j++) lines.push(L(`h${j}`, 0, j * 100, 1000, j * 100, j === 4 ? TRACE.axis : TRACE.grid));
  for (let i = 1; i < 50; i++) if (i % 5) lines.push(L(`tx${i}`, i * 20, 393, i * 20, 407, TRACE.axis));
  for (let j = 1; j < 40; j++) if (j % 5) lines.push(L(`ty${j}`, 493, j * 20, 507, j * 20, TRACE.axis));
  return (
    <svg viewBox="0 0 1000 800" preserveAspectRatio="none" aria-hidden="true" className="nx-graticule pointer-events-none absolute inset-0 h-full w-full">
      <g strokeWidth="1" shapeRendering="crispEdges">{lines}</g>
    </svg>
  );
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Voltages below a billionth of the record's peak are floating-point residue (e.g. the mean of a sine): show 0. */
function snapResidue(m: MeasurementSet): MeasurementSet {
  const floor = 1e-9 * Math.max(Math.abs(m.vpk.value) || 0, 1e-12);
  const fix = (x: MeasurementSet["vavg"]) => (x.valid && Math.abs(x.value) < floor ? { ...x, value: 0 } : x);
  return { ...m, vavg: fix(m.vavg), vmax: fix(m.vmax), vmin: fix(m.vmin) };
}

export default function Oscilloscope({ channels, origin = "generated", initial, onReadings, title = "Digital oscilloscope", note }: OscilloscopeProps) {
  const reduced = useReducedMotion();
  const fmt = useFormat();
  const uid = useId();
  const [tdivI, setTdivI] = useState(() => nearestStep(TDIV_STEPS, initial?.tdiv ?? 200e-6));
  const [ch, setCh] = useState<ChState[]>(() =>
    [0, 1].map((i) => ({ on: i < channels.length, vdivI: nearestStep(VDIV_STEPS, initial?.vdiv?.[i] ?? 0.5), pos: initial?.position?.[i] ?? 0 })),
  );
  const [trigLevel, setTrigLevel] = useState(initial?.triggerLevel ?? 0);
  const [trigMode, setTrigMode] = useState<"auto" | "normal">("auto");
  const [running, setRunning] = useState(true);
  const [cursorMode, setCursorMode] = useState<CursorMode>("off");
  const [cur, setCur] = useState({ x1: 3, x2: 7, y1: 2, y2: 6, ref: 0 });
  const [readings, setReadings] = useState<ScopeReadings | null>(null);

  const screenRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0, r: 1 });
  const rec = useRef<Record_>({ t0: 0, dt: 1, count: 0, trigT: 0, tdiv: 1, bufs: [new Float64Array(0), new Float64Array(0)], valid: [false, false] });
  const search = useRef(new Float64Array(0));
  const one = useRef(new Float64Array(1));
  const clock = useRef(0);
  const statusRef = useRef<ScopeStatus>("static");
  const lastMeasure = useRef(0);

  const tdiv = TDIV_STEPS[tdivI];
  const vdivs = ch.map((c) => VDIV_STEPS[c.vdivI]);
  const live = running && !reduced;

  // Latest settings for the loop.
  const S = useRef({ tdiv, ch, trigLevel, trigMode, channels, origin, onReadings });
  useEffect(() => {
    S.current = { tdiv, ch, trigLevel, trigMode, channels, origin, onReadings };
  });

  /** One acquisition at the current clock. */
  const acquire = useCallback((low: boolean) => {
    const s = S.current;
    const W = DIVX * s.tdiv;
    const N = low ? 800 : 1600;
    const dt = W / N;
    const count = N + 1;
    const pre = TRIG_DIV * s.tdiv;
    const r = rec.current;
    for (let c = 0; c < 2; c++) if (r.bufs[c].length < count) r.bufs[c] = new Float64Array(count);
    const src = s.ch[0].on ? s.channels[0]?.source : null;
    let trigT = Number.NaN;
    if (src) {
      const m = 2 * N + 1;
      if (search.current.length < m) search.current = new Float64Array(m);
      const buf = search.current;
      const t0 = clock.current;
      src.read(t0, dt, buf, m);
      const h = 0.1 * VDIV_STEPS[s.ch[0].vdivI];
      let armed = false;
      for (let i = 0; i < m; i++) {
        const v = buf[i] - s.trigLevel;
        if (!Number.isFinite(v)) continue;
        if (v < -h) armed = true;
        else if (armed && v >= 0 && i > 0) {
          // bisection on the source between the two samples around the crossing
          let a = t0 + (i - 1) * dt;
          let b = t0 + i * dt;
          for (let k = 0; k < 40; k++) {
            const mid = (a + b) / 2;
            src.read(mid, 0, one.current, 1);
            if (one.current[0] - s.trigLevel >= 0) b = mid;
            else a = mid;
          }
          trigT = b;
          break;
        }
      }
    }
    let status: ScopeStatus;
    let start: number;
    if (Number.isFinite(trigT)) {
      status = "triggered";
      start = trigT - pre;
    } else if (s.trigMode === "auto" || r.count === 0) {
      status = "auto";
      start = clock.current;
      trigT = start + pre;
    } else {
      statusRef.current = "waiting";
      return;
    }
    for (let c = 0; c < 2; c++) {
      const sc = s.ch[c].on ? s.channels[c]?.source : null;
      r.valid[c] = !!sc;
      if (sc) sc.read(start, dt, r.bufs[c], count);
    }
    r.t0 = start;
    r.dt = dt;
    r.count = count;
    r.trigT = trigT;
    r.tdiv = s.tdiv;
    statusRef.current = status;
  }, []);

  const measure = useCallback((statusOverride?: ScopeStatus) => {
    const s = S.current;
    const r = rec.current;
    if (r.count === 0) return;
    const fs = 1 / r.dt;
    const sets: (MeasurementSet | null)[] = [0, 1].map((c) => (r.valid[c] ? snapResidue(measureAll(r.bufs[c].subarray(0, r.count), fs, s.origin)) : null));
    const phase = r.valid[0] && r.valid[1] ? measurePhase(r.bufs[0].subarray(0, r.count), r.bufs[1].subarray(0, r.count), fs) : null;
    const clipped = [0, 1].map((c) => {
      const m = sets[c];
      if (!m) return false;
      const vd = VDIV_STEPS[s.ch[c].vdivI];
      return m.vmax.value > (DIVY / 2 - s.ch[c].pos) * vd + 1e-12 || m.vmin.value < (-DIVY / 2 - s.ch[c].pos) * vd - 1e-12;
    });
    const out: ScopeReadings = {
      status: statusOverride ?? statusRef.current,
      tdiv: s.tdiv,
      vdiv: s.ch.map((c) => VDIV_STEPS[c.vdivI]),
      on: s.ch.map((c) => c.on),
      channels: sets,
      phase,
      clipped,
      samples: r.count,
    };
    setReadings(out);
    s.onReadings?.(out);
  }, []);

  const draw = useCallback((low: boolean) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const { w, h, r: ratio } = size.current;
    if (w === 0) return;
    const s = S.current;
    const R = rec.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (R.count === 0) return;
    const W = DIVX * s.tdiv;
    const start = R.trigT - TRIG_DIV * s.tdiv;
    const px = (w * ratio) / W;
    const py = (h * ratio) / DIVY;
    const cy = (h * ratio) / 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (let c = 1; c >= 0; c--) {
      if (!R.valid[c] || !s.ch[c].on) continue;
      const vd = VDIV_STEPS[s.ch[c].vdivI];
      const pos = s.ch[c].pos;
      const buf = R.bufs[c];
      const path = () => {
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < R.count; i++) {
          const v = buf[i];
          if (!Number.isFinite(v)) {
            pen = false;
            continue;
          }
          const x = (R.t0 + i * R.dt - start) * px;
          const y = clamp(cy - (v / vd + pos) * py, -4 * ratio, h * ratio + 4 * ratio);
          if (pen) ctx.lineTo(x, y);
          else {
            ctx.moveTo(x, y);
            pen = true;
          }
        }
      };
      path();
      if (!low) {
        ctx.strokeStyle = COLORS[c].base;
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 5 * ratio;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = COLORS[c].bright;
      ctx.lineWidth = 1.6 * ratio;
      ctx.stroke();
    }
  }, []);

  // Canvas size (device-pixel aware).
  useEffect(() => {
    const el = screenRef.current;
    const cv = canvasRef.current;
    if (!el || !cv) return;
    const fit = () => {
      const rect = el.getBoundingClientRect();
      const r = dpr();
      size.current = { w: rect.width, h: rect.height, r };
      cv.width = Math.max(1, Math.round(rect.width * r));
      cv.height = Math.max(1, Math.round(rect.height * r));
      draw(false);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);

  // Live loop: advance the acquisition clock, re-trigger, re-draw; measurements four times a second.
  useLiveLoop(screenRef, live, (dtMs, low) => {
    const W = DIVX * S.current.tdiv;
    clock.current += (dtMs / 1000) * Math.min(1, W / 2);
    acquire(low);
    draw(low);
    const now = performance.now();
    if (now - lastMeasure.current > 250) {
      lastMeasure.current = now;
      measure();
    }
  });

  // Static frames: reduced motion (one acquisition at a fixed clock) or stopped (re-draw the stored record).
  useEffect(() => {
    if (live) return;
    if (running) {
      clock.current = 0;
      acquire(false);
      draw(false);
      measure("static");
    } else {
      draw(false);
      measure("stopped");
    }
  }, [live, running, tdiv, ch, trigLevel, trigMode, channels, acquire, draw, measure]);

  // While live, settings changes show up on the next frame; refresh readouts promptly.
  useEffect(() => {
    if (!live) return;
    lastMeasure.current = 0;
  }, [live, tdiv, ch, trigLevel, channels]);

  // ---------- autoset (from acquired data, like a bench scope) ----------
  const autoset = () => {
    const src0 = channels[0]?.source;
    if (!src0) return;
    const N = 4000;
    const buf = new Float64Array(N + 1);
    let period = Number.NaN;
    for (let W = 1e-5; W <= 20; W *= 10) {
      src0.read(clock.current, W / N, buf, N + 1);
      const m = measureAll(buf, N / W, origin);
      if (m.frequency.valid && m.period.value * 2 <= W) {
        period = m.period.value;
        break;
      }
    }
    const nextT = Number.isFinite(period) ? stepAtLeast(TDIV_STEPS, (2.5 * period) / DIVX) : tdivI;
    const W = DIVX * TDIV_STEPS[nextT];
    const next = ch.map((c, i) => {
      const src = channels[i]?.source;
      if (!src || !c.on) return c;
      const b = new Float64Array(2001);
      src.read(clock.current, Math.max(W, Number.isFinite(period) ? 4 * period : W) / 2000, b, 2001);
      const m = measureAll(b, 1, origin);
      const pp = m.vpp.value;
      const mid = (m.vmax.value + m.vmin.value) / 2;
      const vI = pp > 0 ? stepAtLeast(VDIV_STEPS, pp / 6) : nearestStep(VDIV_STEPS, Math.max(1e-3, Math.abs(mid) / 2));
      const vd = VDIV_STEPS[vI];
      return { ...c, vdivI: vI, pos: clamp(Math.round((-mid / vd) * 10) / 10, -4, 4) };
    });
    setTdivI(nextT);
    setCh(next);
    const b0 = new Float64Array(2001);
    src0.read(clock.current, W / 2000, b0, 2001);
    const m0 = measureAll(b0, 1, origin);
    setTrigLevel(Number(((m0.vmax.value + m0.vmin.value) / 2).toPrecision(3)));
  };

  // ---------- cursors ----------
  const ref = cur.ref;
  const refVdiv = vdivs[ref];
  const tAt = (x: number) => (x - TRIG_DIV) * tdiv;
  const vAt = (y: number) => (DIVY / 2 - y - ch[ref].pos) * refVdiv;
  const dragging = useRef<null | "x1" | "x2" | "y1" | "y2">(null);
  const onDown = (key: "x1" | "x2" | "y1" | "y2") => (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = key;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const k = dragging.current;
    const el = screenRef.current;
    if (!k || !el) return;
    const r = el.getBoundingClientRect();
    if (k[0] === "x") setCur((c) => ({ ...c, [k]: clamp(Math.round((((e.clientX - r.left) / r.width) * DIVX) * 50) / 50, 0, DIVX) }));
    else setCur((c) => ({ ...c, [k]: clamp(Math.round((((e.clientY - r.top) / r.height) * DIVY) * 50) / 50, 0, DIVY) }));
  };
  const onUp = () => {
    dragging.current = null;
  };
  const onKey = (key: "x1" | "x2" | "y1" | "y2") => (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    const max = key[0] === "x" ? DIVX : DIVY;
    let d = 0;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") d = step;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") d = -step;
    else if (e.key === "Home") d = -max;
    else if (e.key === "End") d = max;
    else return;
    e.preventDefault();
    setCur((c) => ({ ...c, [key]: clamp(Math.round((c[key] + d) * 100) / 100, 0, max) }));
  };
  const showT = cursorMode === "time" || cursorMode === "both";
  const showV = cursorMode === "volt" || cursorMode === "both";
  const dT = tAt(cur.x2) - tAt(cur.x1);
  const dV = vAt(cur.y2) - vAt(cur.y1);

  // ---------- render ----------
  const status = readings?.status ?? (live ? "triggered" : running ? "static" : "stopped");
  const statusText: Record<ScopeStatus, string> = { triggered: "TRIG'D", auto: "AUTO", waiting: "WAIT", stopped: "STOP", static: "TRIG'D · STATIC" };
  const ch1Vdiv = vdivs[0];
  const trigY = clamp(DIVY / 2 - (trigLevel / ch1Vdiv + ch[0].pos), 0, DIVY);
  const corner = "absolute rounded-[var(--radius-xs)] bg-[rgba(3,6,11,0.78)] px-[6px] py-[2px] font-[family-name:var(--font-mono)] text-[11px] leading-[1.45] sm:text-[12px]";
  const setChan = (i: number, patch: Partial<ChState>) => setCh((p) => p.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const trigRange = 4 * ch1Vdiv;

  const meas = readings?.channels ?? [null, null];
  const ariaSummary = useMemo(() => {
    const parts = [0, 1]
      .filter((c) => ch[c].on && channels[c]?.source)
      .map((c) => {
        const m = meas[c];
        return `CH${c + 1} ${fmt(vdivs[c], "V", 3)} per division${m ? `, Vpp ${fmt(m.vpp.value, "V", 3)}${m.frequency.valid ? `, ${fmt(m.frequency.value, "Hz", 4)}` : ""}` : ""}`;
      });
    return `${title}: ${fmt(tdiv, "s", 3)} per division, trigger CH1 rising at ${fmt(trigLevel, "V", 3)}, ${statusText[status]}. ${parts.join("; ")}.`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readings, tdiv, trigLevel, ch, channels, title]);

  const cursorLine = "absolute z-10 touch-none outline-none focus-visible:[&>span]:bg-[var(--fg)]";

  return (
    <div className="instrument @container min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
        <div className="flex min-w-0 items-center gap-[var(--space-3)]">
          <span className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.14em] text-[var(--muted)]">NEXUS · DSO</span>
          <h3 className="m-0 truncate text-[16px]">{title}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-[var(--space-2)]">
          <OriginBadge origin={origin} />
          <span
            className={`inline-flex h-6 items-center rounded-[var(--radius-pill)] px-2.5 font-[family-name:var(--font-mono)] text-[10.5px] tracking-[0.1em] ${
              status === "triggered" || status === "static" ? "bg-[rgba(34,211,238,0.12)] text-[var(--accent)]" : status === "stopped" ? "bg-[rgba(212,166,74,0.14)] text-[var(--gold)]" : "bg-[rgba(99,102,241,0.16)] text-[#a5a8f8]"
            }`}
            aria-live="polite"
          >
            {statusText[status]}
          </span>
        </div>
      </div>

      <div className="grid gap-[var(--space-4)] p-[var(--space-3)] sm:p-[var(--space-4)] @3xl:grid-cols-[minmax(0,1fr)_240px]">
        <div className="flex min-w-0 flex-col gap-[var(--space-3)]">
          <div
            ref={screenRef}
            className="screen relative aspect-[10/8] w-full touch-pan-y overflow-hidden select-none"
            style={{ background: "radial-gradient(120% 90% at 50% 45%, #07101c 0%, #03060b 100%)" }}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <Graticule />
            <canvas ref={canvasRef} role="img" aria-label={ariaSummary} className="absolute inset-0 h-full w-full" />

            {/* channel ground markers */}
            {[0, 1].map((c) =>
              ch[c].on && channels[c]?.source ? (
                <span
                  key={c}
                  aria-hidden="true"
                  className="absolute left-0 -translate-y-1/2 rounded-r-[3px] px-[3px] font-[family-name:var(--font-mono)] text-[10px] leading-[14px] font-semibold text-[#03141a]"
                  style={{ top: `${(clamp(DIVY / 2 - ch[c].pos, 0, DIVY) / DIVY) * 100}%`, background: COLORS[c].base }}
                >
                  {c + 1}▸
                </span>
              ) : null,
            )}
            {/* trigger level and position */}
            {ch[0].on && channels[0]?.source && (
              <span aria-hidden="true" className="absolute right-0 -translate-y-1/2 rounded-l-[3px] bg-[var(--accent)] px-[3px] font-[family-name:var(--font-mono)] text-[10px] leading-[14px] font-semibold text-[#03141a]" style={{ top: `${(trigY / DIVY) * 100}%` }}>
                ◂T
              </span>
            )}
            <span aria-hidden="true" className="absolute top-0 left-1/2 -translate-x-1/2 font-[family-name:var(--font-mono)] text-[11px] leading-none text-[var(--accent)]">▼</span>

            {/* cursors */}
            {showT &&
              (["x1", "x2"] as const).map((k) => (
                <div
                  key={k}
                  role="slider"
                  tabIndex={0}
                  aria-label={`Time cursor ${k === "x1" ? "1" : "2"}`}
                  aria-orientation="horizontal"
                  aria-valuemin={0}
                  aria-valuemax={DIVX}
                  aria-valuenow={cur[k]}
                  aria-valuetext={fmt(tAt(cur[k]), "s", 4)}
                  className={`${cursorLine} top-0 bottom-0 w-[16px] -translate-x-1/2 cursor-ew-resize`}
                  style={{ left: `${(cur[k] / DIVX) * 100}%` }}
                  onPointerDown={onDown(k)}
                  onKeyDown={onKey(k)}
                >
                  <span className="absolute top-0 bottom-0 left-1/2 w-px bg-[rgba(242,245,250,0.6)]" />
                  <span className="absolute top-[22px] left-1/2 ml-1 font-[family-name:var(--font-mono)] text-[10px] whitespace-nowrap text-[var(--fg)]">{k.toUpperCase()}</span>
                </div>
              ))}
            {showV &&
              (["y1", "y2"] as const).map((k) => (
                <div
                  key={k}
                  role="slider"
                  tabIndex={0}
                  aria-label={`Voltage cursor ${k === "y1" ? "1" : "2"} on CH${ref + 1}`}
                  aria-orientation="vertical"
                  aria-valuemin={0}
                  aria-valuemax={DIVY}
                  aria-valuenow={cur[k]}
                  aria-valuetext={fmt(vAt(cur[k]), "V", 4)}
                  className={`${cursorLine} right-0 left-0 h-[16px] -translate-y-1/2 cursor-ns-resize`}
                  style={{ top: `${(cur[k] / DIVY) * 100}%` }}
                  onPointerDown={onDown(k)}
                  onKeyDown={onKey(k)}
                >
                  <span className="absolute top-1/2 right-0 left-0 h-px" style={{ background: COLORS[ref].base, opacity: 0.75 }} />
                  <span className="absolute right-[18px] bottom-1/2 mb-0.5 font-[family-name:var(--font-mono)] text-[10px]" style={{ color: COLORS[ref].bright }}>{k.toUpperCase()}</span>
                </div>
              ))}

            <span className={`${corner} top-[6px] left-[14px] flex gap-[8px]`}>
              {[0, 1].map((c) =>
                ch[c].on && channels[c]?.source ? (
                  <span key={c}>
                    <span style={{ color: COLORS[c].base }} className="font-semibold">CH{c + 1}</span> <span className="text-[var(--fg)]">{fmt(vdivs[c], "V", 3)}</span>
                  </span>
                ) : null,
              )}
            </span>
            <span className={`${corner} top-[6px] right-[14px] text-right`}>
              <span className="text-[var(--fg)]">{fmt(tdiv, "s", 3)}/div</span>
              <br />
              <span className="text-[var(--muted)]">Trig ↑ <span className="text-[var(--fg)]">{fmt(trigLevel, "V", 3)}</span></span>
            </span>
            {readings?.clipped.some(Boolean) && (
              <span className={`${corner} bottom-[6px] left-1/2 -translate-x-1/2 border border-[rgba(99,102,241,0.6)] tracking-[0.1em] text-[var(--fg)]`}>
                {readings.clipped.map((c, i) => (c ? `CH${i + 1}` : null)).filter(Boolean).join(" · ")} OFF SCREEN
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-[var(--space-2)]">
            <ToolButton onClick={() => setRunning((r) => !r)} pressed={!running} title="Run / stop the acquisition">
              <span aria-hidden="true" className={`size-2 rounded-full ${running ? "bg-[var(--accent)]" : "bg-[var(--gold)]"}`} />
              {running ? "Run" : "Stopped"}
            </ToolButton>
            <ToolButton onClick={autoset} title="Find the CH1 period and scale both channels from the data">Autoset</ToolButton>
            <span className="ml-auto flex items-center gap-[var(--space-2)]">
              <span className="text-[13px] text-[var(--muted)]">Cursors</span>
              <Segmented
                label="Cursors"
                size="sm"
                value={cursorMode}
                onChange={setCursorMode}
                options={[
                  { v: "off", label: "Off" },
                  { v: "time", label: "Time" },
                  { v: "volt", label: "Volt" },
                  { v: "both", label: "Both" },
                ]}
              />
            </span>
          </div>

          {cursorMode !== "off" && (
            <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--border)] @lg:grid-cols-4">
              {showT && (
                <>
                  <Cell k="X1" v={fmt(tAt(cur.x1), "s", 4)} />
                  <Cell k="X2" v={fmt(tAt(cur.x2), "s", 4)} />
                  <Cell k="Δt" v={fmt(dT, "s", 4)} />
                  <Cell k="1/Δt" v={dT !== 0 ? fmt(1 / Math.abs(dT), "Hz", 4) : "—"} />
                </>
              )}
              {showV && (
                <>
                  <Cell k={`Y1 (CH${ref + 1})`} v={fmt(vAt(cur.y1), "V", 4)} color={COLORS[ref].bright} />
                  <Cell k={`Y2 (CH${ref + 1})`} v={fmt(vAt(cur.y2), "V", 4)} color={COLORS[ref].bright} />
                  <Cell k="ΔV" v={fmt(dV, "V", 4)} color={COLORS[ref].bright} />
                  {channels[1]?.source && (
                    <div className="flex items-center bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)]">
                      <Segmented label="Voltage cursor channel" size="sm" value={String(ref) as "0" | "1"} onChange={(v) => setCur((c) => ({ ...c, ref: Number(v) }))} options={[{ v: "0", label: "CH1" }, { v: "1", label: "CH2" }]} />
                    </div>
                  )}
                </>
              )}
              <div className="col-span-full bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)] text-[12px] text-[var(--muted)]">Drag a cursor, or focus it and use the arrow keys (Shift: one division).</div>
            </dl>
          )}

          <MeasurementPanel readings={readings} />
          {note && <div className="text-[13px] leading-[1.55] text-[var(--muted)]">{note}</div>}
        </div>

        {/* controls */}
        <div className="flex min-w-0 flex-col gap-[var(--space-4)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[rgba(5,8,15,0.55)] p-[var(--space-4)]">
          <fieldset className="m-0 flex min-w-0 flex-col gap-[var(--space-3)] border-0 p-0">
            <legend className="mb-[var(--space-2)] p-0 font-[family-name:var(--font-mono)] text-[11px] tracking-[0.14em] text-[var(--muted)] uppercase">Horizontal & trigger</legend>
            <Stepper
              label="Time / div"
              value={`${fmt(tdiv, "s", 3)}`}
              onDown={() => setTdivI((i) => Math.max(0, i - 1))}
              onUp={() => setTdivI((i) => Math.min(TDIV_STEPS.length - 1, i + 1))}
              atMin={tdivI === 0}
              atMax={tdivI === TDIV_STEPS.length - 1}
              downLabel="Less time per division"
              upLabel="More time per division"
            />
            <Slider label="Trigger level (CH1 ↑)" value={clamp(trigLevel, -trigRange - ch[0].pos * ch1Vdiv, trigRange - ch[0].pos * ch1Vdiv)} min={-trigRange - ch[0].pos * ch1Vdiv} max={trigRange - ch[0].pos * ch1Vdiv} step={ch1Vdiv / 20} onChange={(v) => setTrigLevel(Number(v.toPrecision(3)))} display={fmt(trigLevel, "V", 3)} />
            <Segmented label="Trigger mode" size="sm" value={trigMode} onChange={setTrigMode} options={[{ v: "auto", label: "Auto" }, { v: "normal", label: "Normal" }]} />
          </fieldset>
          {[0, 1].map((c) =>
            channels[c] ? (
              <fieldset key={c} className="m-0 flex min-w-0 flex-col gap-[var(--space-3)] border-0 border-t border-[var(--border)] p-0 pt-[var(--space-4)]">
                <legend className="sr-only">Channel {c + 1}</legend>
                <div className="flex items-center justify-between">
                  <span className="font-[family-name:var(--font-mono)] text-[12px] font-semibold tracking-[0.1em]" style={{ color: COLORS[c].base }}>CH{c + 1}{channels[c]?.label ? <span className="ml-2 font-normal text-[var(--muted)]">{channels[c]?.label}</span> : null}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ch[c].on}
                    aria-label={`Show channel ${c + 1}`}
                    onClick={() => setChan(c, { on: !ch[c].on })}
                    className="relative h-6 w-11 cursor-pointer rounded-full border border-[var(--border)] transition-colors"
                    style={{ background: ch[c].on ? `${COLORS[c].base}33` : "#03060c" }}
                  >
                    <span className="absolute top-[3px] size-4 rounded-full transition-[left]" style={{ left: ch[c].on ? 22 : 3, background: ch[c].on ? COLORS[c].base : "var(--muted)" }} />
                  </button>
                </div>
                <Stepper
                  label="Volts / div"
                  color={COLORS[c].bright}
                  value={fmt(vdivs[c], "V", 3)}
                  onDown={() => setChan(c, { vdivI: Math.max(0, ch[c].vdivI - 1) })}
                  onUp={() => setChan(c, { vdivI: Math.min(VDIV_STEPS.length - 1, ch[c].vdivI + 1) })}
                  atMin={ch[c].vdivI === 0}
                  atMax={ch[c].vdivI === VDIV_STEPS.length - 1}
                  downLabel={`Channel ${c + 1}: fewer volts per division`}
                  upLabel={`Channel ${c + 1}: more volts per division`}
                />
                <Slider label="Position" value={ch[c].pos} min={-4} max={4} step={0.1} onChange={(v) => setChan(c, { pos: Math.round(v * 10) / 10 })} display={`${ch[c].pos.toFixed(1)} div`} />
              </fieldset>
            ) : null,
          )}
        </div>
      </div>
      <span className="sr-only" id={`${uid}-desc`}>{ariaSummary}</span>
    </div>
  );
}

function Cell({ k, v, color = "var(--fg)" }: { k: ReactNode; v: string; color?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-[2px] bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)]">
      <dt className="font-[family-name:var(--font-mono)] text-[11px] tracking-[0.06em] text-[var(--muted)]">{k}</dt>
      <dd className="m-0 truncate font-[family-name:var(--font-mono)] text-[14px] tabular-nums" style={{ color }}>{v}</dd>
    </div>
  );
}

/** Per-channel automatic measurements, CH1 → CH2 phase. */
export function MeasurementPanel({ readings }: { readings: ScopeReadings | null }) {
  const fmt = useFormat();
  if (!readings) return null;
  const val = (m: { value: number; valid: boolean; unit: string }, digits = 4) => (m.valid ? (m.unit === "" ? `${(m.value * 100).toFixed(1)} %` : fmt(m.value, m.unit, digits)) : "—");
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      {[0, 1].map((c) => {
        const m = readings.channels[c];
        if (!m) return null;
        return (
          <dl key={c} className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--border)] @lg:grid-cols-4" aria-label={`Channel ${c + 1} measurements`}>
            <Cell k={`CH${c + 1} Vpk`} v={val(m.vpk)} color={COLORS[c].bright} />
            <Cell k="Vpp" v={val(m.vpp)} color={COLORS[c].bright} />
            <Cell k="Vrms" v={val(m.vrms)} color={COLORS[c].bright} />
            <Cell k="Vavg" v={val(m.vavg)} color={COLORS[c].bright} />
            <Cell k="Period" v={val(m.period)} />
            <Cell k="Frequency" v={val(m.frequency)} />
            <Cell k="Duty" v={val(m.duty)} />
            <Cell k="Basis" v={m.basis === "integer-periods" ? "whole periods" : "whole record"} />
          </dl>
        );
      })}
      {readings.phase && (
        <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">
          Phase CH1 → CH2 <span className="text-[var(--fg)]">{readings.phase.valid ? `${readings.phase.phaseDeg >= 0 ? "+" : ""}${readings.phase.phaseDeg.toFixed(1)}°` : "—"}</span>
          <span className="ml-2">(positive: CH2 leads) · measured from {readings.samples} samples on screen</span>
        </p>
      )}
      {!readings.phase && <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">Measured from {readings.samples} samples on screen; “—” where the record holds fewer than two cycles.</p>}
    </div>
  );
}
