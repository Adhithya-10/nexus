"use client";
import { useEffect, useRef, useState, type FocusEvent } from "react";

type Shape = { d: string; fill?: boolean; faint?: boolean };
type Label = { x: number; y: number; t: string; a?: "start" | "middle" | "end"; s?: number };
type Part = {
  id: string;
  name: string;
  ref: string;
  pins: string;
  principle: string;
  formula: string;
  shapes: Shape[];
  labels: Label[];
};

/* Schematic symbols drawn on an 80 × 56 grid. */
const PARTS: Part[] = [
  {
    id: "resistor",
    name: "Resistor",
    ref: "R1",
    pins: "1 · 2 (non-polar)",
    principle: "Limits current. The voltage across it is the current times its resistance.",
    formula: "V = I · R",
    shapes: [{ d: "M4 28H17l3-8 6 16 6-16 6 16 6-16 6 16 3-8H76" }],
    labels: [
      { x: 8, y: 22, t: "1" },
      { x: 72, y: 22, t: "2" },
    ],
  },
  {
    id: "capacitor",
    name: "Capacitor",
    ref: "C1",
    pins: "1 · 2 (non-polar)",
    principle: "Stores charge between two plates: passes changing signals, blocks steady DC.",
    formula: "Q = C · V",
    shapes: [{ d: "M4 28H36M36 15V41M44 15V41M44 28H76" }],
    labels: [
      { x: 8, y: 22, t: "1" },
      { x: 72, y: 22, t: "2" },
    ],
  },
  {
    id: "diode",
    name: "Diode",
    ref: "D1",
    pins: "A (anode) · K (cathode)",
    principle: "Conducts from anode to cathode only, dropping about 0.7 V in silicon.",
    formula: "Vf ≈ 0.7 V",
    shapes: [{ d: "M4 28H30M50 28H76M50 16V40" }, { d: "M30 16L50 28L30 40Z" }],
    labels: [
      { x: 8, y: 22, t: "A" },
      { x: 72, y: 22, t: "K" },
    ],
  },
  {
    id: "led",
    name: "LED",
    ref: "D2",
    pins: "A (long leg) · K (flat side)",
    principle: "A diode that emits light when forward biased. Always give it a series resistor.",
    formula: "Vf ≈ 1.8–3.3 V",
    shapes: [
      { d: "M4 28H30M50 28H76M50 16V40" },
      { d: "M30 16L50 28L30 40Z" },
      { d: "M38 15l6-7m0 0h-4m4 0v4M45 15l6-7m0 0h-4m4 0v4" },
    ],
    labels: [
      { x: 8, y: 22, t: "A" },
      { x: 72, y: 22, t: "K" },
    ],
  },
  {
    id: "npn",
    name: "NPN transistor",
    ref: "Q1",
    pins: "B · C · E",
    principle: "A small base current switches a much larger collector-to-emitter current.",
    formula: "Ic = β · Ib",
    shapes: [
      { d: "M59 28a19 19 0 1 1-38 0a19 19 0 1 1 38 0", faint: true },
      { d: "M4 28H30M30 16V40M30 22L48 12V3M30 34L48 44V53" },
      { d: "M46 43L39.3 42.7L42.2 37.5Z", fill: true },
    ],
    labels: [
      { x: 8, y: 23, t: "B" },
      { x: 53, y: 9, t: "C", a: "start" },
      { x: 53, y: 53, t: "E", a: "start" },
    ],
  },
  {
    id: "mosfet",
    name: "N-channel MOSFET",
    ref: "Q2",
    pins: "G · D · S",
    principle: "Gate voltage, not current, opens the drain–source channel. Ideal for switching loads.",
    formula: "on when Vgs > Vth",
    shapes: [
      { d: "M59 28a19 19 0 1 1-38 0a19 19 0 1 1 38 0", faint: true },
      { d: "M4 40H24M24 16V40M30 14V20M30 25V31M30 36V42M30 17H48V3M30 39H48V53M30 28H48V39" },
      { d: "M31 28l6-3v6Z", fill: true },
    ],
    labels: [
      { x: 8, y: 35, t: "G" },
      { x: 53, y: 9, t: "D", a: "start" },
      { x: 53, y: 53, t: "S", a: "start" },
    ],
  },
  {
    id: "opamp",
    name: "Op-amp",
    ref: "U1",
    pins: "− (inverting) · + (non-inverting) · out",
    principle: "Amplifies the difference between its inputs. Feedback sets the exact gain.",
    formula: "Vout = A (V+ − V−)",
    shapes: [{ d: "M20 8V48L60 28Z" }, { d: "M4 18H20M4 38H20M60 28H76M24 18h5M24 38h5M26.5 35.5v5" }],
    labels: [
      { x: 8, y: 13, t: "−" },
      { x: 8, y: 33, t: "+" },
      { x: 70, y: 22, t: "out" },
    ],
  },
  {
    id: "555",
    name: "555 timer",
    ref: "U2",
    pins: "1 GND · 2 TRIG · 3 OUT · 4 RST · 5 CTRL · 6 THR · 7 DIS · 8 VCC",
    principle: "Two comparators and a flip-flop: pulses, delays and oscillators from one 8-pin chip.",
    formula: "f = 1.44 / ((R1 + 2R2) · C)",
    shapes: [
      { d: "M24 6H36a4 4 0 0 0 8 0H56V50H24Z" },
      { d: "M16 13H24M16 23H24M16 33H24M16 43H24M56 13H64M56 23H64M56 33H64M56 43H64" },
    ],
    labels: [
      { x: 13, y: 14.6, t: "1", a: "end", s: 4.4 },
      { x: 13, y: 24.6, t: "2", a: "end", s: 4.4 },
      { x: 13, y: 34.6, t: "3", a: "end", s: 4.4 },
      { x: 13, y: 44.6, t: "4", a: "end", s: 4.4 },
      { x: 67, y: 14.6, t: "8", a: "start", s: 4.4 },
      { x: 67, y: 24.6, t: "7", a: "start", s: 4.4 },
      { x: 67, y: 34.6, t: "6", a: "start", s: 4.4 },
      { x: 67, y: 44.6, t: "5", a: "start", s: 4.4 },
      { x: 26.5, y: 14.2, t: "GND", a: "start", s: 3.2 },
      { x: 26.5, y: 24.2, t: "TRIG", a: "start", s: 3.2 },
      { x: 26.5, y: 34.2, t: "OUT", a: "start", s: 3.2 },
      { x: 26.5, y: 44.2, t: "RST", a: "start", s: 3.2 },
      { x: 53.5, y: 14.2, t: "VCC", a: "end", s: 3.2 },
      { x: 53.5, y: 24.2, t: "DIS", a: "end", s: 3.2 },
      { x: 53.5, y: 34.2, t: "THR", a: "end", s: 3.2 },
      { x: 53.5, y: 44.2, t: "CTRL", a: "end", s: 3.2 },
    ],
  },
  {
    id: "crystal",
    name: "Crystal",
    ref: "Y1",
    pins: "1 · 2",
    principle: "Quartz resonates at one precise frequency: the clock behind every microcontroller.",
    formula: "16 MHz ± 20 ppm",
    shapes: [{ d: "M4 28H28M28 17V39M52 17V39M52 28H76M33 13h14v30H33Z" }],
    labels: [
      { x: 8, y: 22, t: "1" },
      { x: 72, y: 22, t: "2" },
    ],
  },
  {
    id: "inductor",
    name: "Inductor",
    ref: "L1",
    pins: "1 · 2",
    principle: "Stores energy in a magnetic field and resists any change in current.",
    formula: "V = L · di/dt",
    shapes: [{ d: "M4 28H18a5 5 0 0 1 10 0a5 5 0 0 1 10 0a5 5 0 0 1 10 0a5 5 0 0 1 10 0H76" }],
    labels: [
      { x: 8, y: 22, t: "1" },
      { x: 72, y: 22, t: "2" },
    ],
  },
];

const SHORT: Record<string, string> = { npn: "NPN", mosfet: "MOSFET", opamp: "Op-amp", "555": "555" };

function Glyph({ part, labels, className }: { part: Part; labels?: boolean; className?: string }) {
  return (
    <svg
      viewBox={labels ? "0 0 80 56" : "2 2 76 52"}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={labels ? 1.75 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {part.shapes.map((s, k) => (
        <path
          key={k}
          d={s.d}
          vectorEffect="non-scaling-stroke"
          fill={s.fill ? "currentColor" : "none"}
          stroke={s.fill ? "none" : "currentColor"}
          opacity={s.faint ? 0.35 : 1}
        />
      ))}
      {labels
        ? part.labels.map((l, k) => (
            <text
              key={`t${k}`}
              x={l.x}
              y={l.y}
              textAnchor={l.a ?? "middle"}
              fontSize={l.s ?? 5}
              fill="var(--muted)"
              stroke="none"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              {l.t}
            </text>
          ))
        : null}
    </svg>
  );
}

export default function Explorer() {
  const [index, setIndex] = useState(0);
  const [touched, setTouched] = useState(false);
  const [hold, setHold] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const part = PARTS[index];

  // Slow auto-cycle while idle: paused on hover/focus, off for good after a pick,
  // off with reduced motion, and paused by the page's motion gate while out of view.
  useEffect(() => {
    const el = root.current;
    if (!el || touched || hold) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let id: number | undefined;
    const run = () => {
      if (id === undefined) id = window.setInterval(() => setIndex((v) => (v + 1) % PARTS.length), 3600);
    };
    const halt = () => {
      if (id !== undefined) {
        window.clearInterval(id);
        id = undefined;
      }
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gate = (window as any).originkitMotion;
    const stop: unknown = gate?.watch?.(el, ({ active }: { active: boolean }) => (active ? run() : halt()));
    if (typeof stop !== "function") run();
    return () => {
      halt();
      if (typeof stop === "function") stop();
    };
  }, [touched, hold]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHold(false);
  };

  return (
    <div
      ref={root}
      className="flex flex-1 flex-col gap-[var(--space-3)]"
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={onBlur}
    >
      {/* spec panel: drawing on engineering paper, datasheet line below */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)]">
        <div
          className="relative flex min-h-[200px] flex-1 items-center justify-center px-[var(--space-5)] pb-[var(--space-5)] pt-[var(--space-7)] text-[var(--accent)]"
          style={{
            backgroundImage: "radial-gradient(color-mix(in oklab, var(--muted) 22%, transparent) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
            backgroundPosition: "8px 8px",
          }}
        >
          <span aria-hidden="true" className="absolute inset-x-[var(--space-4)] top-[var(--space-4)] flex items-center justify-between">
            <span className="label-muted text-[11px] leading-none">FIG. 01</span>
            <span className="label-muted text-[11px] leading-none tabular-nums">{part.ref}</span>
          </span>
          <Glyph key={part.id} part={part} labels className="nxm-in h-auto max-h-[220px] w-[86%] max-w-[340px]" />
        </div>
        <div
          className="grid gap-[var(--space-4)] border-t border-[var(--border)] bg-[var(--surface)] p-[var(--space-5)] @xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @xl:gap-[var(--space-6)]"
          aria-live={touched ? "polite" : "off"}
        >
          <div className="flex flex-col gap-[var(--space-2)]">
            <p className="font-[family-name:var(--font-display)] text-[20px] font-medium leading-tight text-[var(--fg)]">
              {part.name}
            </p>
            <p className="text-[length:var(--text-body)] leading-[1.55]">{part.principle}</p>
          </div>
          <dl className="m-0 grid content-start grid-cols-[auto_minmax(0,1fr)] gap-x-[var(--space-3)] gap-y-[var(--space-2)] font-[family-name:var(--font-mono)] text-[13px] leading-[1.5]">
            <dt className="text-[var(--muted)]">Pins</dt>
            <dd className="m-0 text-[var(--fg)]">{part.pins}</dd>
            <dt className="text-[var(--muted)]">Key</dt>
            <dd className="m-0 text-[var(--accent)]">{part.formula}</dd>
          </dl>
        </div>
      </div>

      {/* picker */}
      <div role="group" aria-label="Choose a component" className="grid grid-cols-4 gap-[var(--space-2)] @md:grid-cols-5">
        {PARTS.map((p, k) => {
          const on = k === index;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              aria-label={p.name}
              title={p.name}
              onClick={() => {
                setTouched(true);
                setIndex(k);
              }}
              className={`flex h-14 min-w-0 cursor-pointer flex-col items-center justify-center group/pick gap-1.5 rounded-[var(--radius-sm)] border @md:h-[84px] ${
                on
                  ? "border-[color-mix(in_oklab,var(--accent)_55%,var(--border))] bg-[color-mix(in_oklab,var(--accent)_8%,var(--bg))]"
                  : "border-[var(--border)] bg-[var(--bg)] hover:border-[color-mix(in_oklab,var(--muted)_40%,var(--border))]"
              }`}
            >
              <Glyph part={p} className={`h-8 w-auto max-w-[calc(100%_-_8px)] text-[var(--accent)] transition-opacity duration-[var(--dur-fast)] @md:h-9 ${on ? "" : "opacity-70 group-hover/pick:opacity-100"}`} />
              <span aria-hidden="true" className={`hidden font-[family-name:var(--font-mono)] text-[11px] leading-none @md:block ${on ? "text-[var(--fg)]" : "text-[var(--muted)]"}`}>
                {SHORT[p.id] ?? p.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
