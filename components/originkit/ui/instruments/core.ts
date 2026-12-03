// Shared plumbing for the NEXUS virtual instruments: signal sources (what feeds a scope), 1-2-5 scale sequences, the
// trace colours, and the motion-gated live loop. A future circuit-simulation engine feeds the same SignalSource.

import { useEffect, useRef, type RefObject } from "react";

import type { SampledSignal, SignalOrigin } from "@/lib/nexus/models";
import { valueAt, type WaveformDef } from "@/lib/nexus/signal/waveforms";

// ---------- Signal sources ----------

/**
 * Anything an instrument can acquire from. `read` fills out[i] = v(t0 + i·dt) for i < n (SI seconds and volts).
 * Continuous sources (a generator, a solved circuit) can be read at any time; a finite record reads NaN outside its
 * span unless it is marked periodic.
 */
export type SignalSource = {
  readonly origin: SignalOrigin;
  readonly unit: "V" | "A" | "";
  readonly label?: string;
  readonly read: (t0: number, dt: number, out: Float64Array, n: number) => void;
};

/** A generator channel as a source: exact evaluation of the waveform definition (0 V when the output is off). */
export function waveformSource(def: WaveformDef, enabled = true, label?: string): SignalSource {
  return {
    origin: "generated",
    unit: "V",
    label,
    read: (t0, dt, out, n) => {
      if (!enabled) {
        out.fill(0, 0, n);
        return;
      }
      for (let i = 0; i < n; i++) out[i] = valueAt(def, t0 + i * dt);
    },
  };
}

/**
 * A recorded SampledSignal as a source, linearly interpolated between samples (as a DSO interpolates its record).
 * periodic = true repeats the record end to end (for a record holding a whole number of periods).
 */
export function sampledSource(sig: SampledSignal, periodic = false): SignalSource {
  const n = sig.samples.length;
  return {
    origin: sig.origin,
    unit: sig.unit,
    label: sig.label,
    read: (t0, dt, out, count) => {
      for (let i = 0; i < count; i++) {
        let u = (t0 + i * dt - sig.t0) * sig.fs;
        if (periodic) u = ((u % n) + n) % n;
        else if (u < 0 || u > n - 1) {
          out[i] = Number.NaN;
          continue;
        }
        const k = Math.floor(u);
        const a = sig.samples[k % n];
        const b = sig.samples[(k + 1) % n];
        out[i] = a + (b - a) * (u - k);
      }
    },
  };
}

// ---------- Scales ----------

/** 1-2-5 sequence between lo and hi inclusive (lo and hi on the sequence). */
export function seq125(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)) + 1; e++) {
    for (const m of [1, 2, 5]) {
      const v = Number((m * Math.pow(10, e)).toPrecision(3));
      if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v);
    }
  }
  return out;
}

export const VDIV_STEPS = seq125(1e-3, 10);
export const TDIV_STEPS = seq125(100e-9, 1);

/** Index of the step nearest a value (log distance). */
export function nearestStep(steps: ReadonlyArray<number>, v: number): number {
  let best = 0;
  let d = Infinity;
  steps.forEach((s, i) => {
    const e = Math.abs(Math.log(s / v));
    if (e < d) {
      d = e;
      best = i;
    }
  });
  return best;
}

/** The smallest step ≥ v (or the last). */
export function stepAtLeast(steps: ReadonlyArray<number>, v: number): number {
  const i = steps.findIndex((s) => s >= v * (1 - 1e-9));
  return i < 0 ? steps.length - 1 : i;
}

// ---------- Colours ----------

export const TRACE = {
  ch1: "#22d3ee",
  ch1Bright: "#7ee8f7",
  ch2: "#d4a64a",
  ch2Bright: "#e8c27a",
  math: "#6366f1",
  mathBright: "#a5a8f8",
  fg: "#f2f5fa",
  muted: "#9aa4b6",
  grid: "rgba(154,164,182,0.12)",
  axis: "rgba(154,164,182,0.3)",
} as const;

// ---------- Live loop under the page's motion gate ----------

type MotionState = { active: boolean; quality?: "high" | "low" | string };
type MotionGate = { watch?: (el: Element, cb: (s: MotionState) => void) => (() => void) | void };

/**
 * Runs `frame(dtMs, low)` on every animation frame while `enabled`, under the page's motion gate
 * (window.originkitMotion.watch): it runs only while the gate says active, and `low` is true when the gate reports
 * quality "low" (draw less). Without a gate it just runs. Stops on unmount or when disabled.
 */
export function useLiveLoop(ref: RefObject<HTMLElement | null>, enabled: boolean, frame: (dtMs: number, low: boolean) => void) {
  const frameRef = useRef(frame);
  useEffect(() => {
    frameRef.current = frame;
  });
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let last = 0;
    let running = false;
    let low = false;
    const tick = (now: number) => {
      const dt = last ? Math.min(100, now - last) : 16;
      last = now;
      frameRef.current(dt, low);
      if (running) raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const gate = (window as unknown as { originkitMotion?: MotionGate }).originkitMotion;
    let unwatch: (() => void) | void = undefined;
    if (gate?.watch) {
      unwatch = gate.watch(el, ({ active, quality }) => {
        low = quality === "low";
        if (active) start();
        else stop();
      });
    } else start();
    return () => {
      stop();
      if (typeof unwatch === "function") unwatch();
    };
  }, [enabled, ref]);
}

/** Device pixel ratio for canvases (the motion gate caps what this reports). */
export const dpr = () => (typeof window === "undefined" ? 1 : Math.max(1, Math.min(3, window.devicePixelRatio || 1)));
