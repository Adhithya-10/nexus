// Schematic symbols for the Toolkit's instrument diagrams. Each two-terminal part is drawn from (x, y) along +x
// (or +y when v) for len px, body centred; labels are drawn separately so text never rotates.

import type { ReactNode } from "react";

export const INK = {
  wire: "#3a4864",
  part: "#e8edf5",
  muted: "#9aa4b6",
  live: "#22d3ee",
  indigo: "#818cf8",
  gold: "#d4a64a",
  grid: "rgba(154,164,182,0.14)",
  bg: "#03060c",
};

const MONO = "var(--font-mono)";
const SW = 1.75;

function Axis({ x, y, len, v, children }: { x: number; y: number; len: number; v?: boolean; children: ReactNode }) {
  return <g transform={`translate(${x} ${y})${v ? " rotate(90)" : ""}`}>{children}</g>;
}

export function Wire({ d, live = false, dashed = false }: { d: string; live?: boolean; dashed?: boolean }) {
  return <path d={d} fill="none" stroke={live ? INK.live : INK.wire} strokeWidth={SW} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={dashed ? "4 5" : undefined} />;
}

export function Dot({ x, y }: { x: number; y: number }) {
  return <circle cx={x} cy={y} r={3} fill={INK.part} />;
}

export function Terminal({ x, y }: { x: number; y: number }) {
  return <circle cx={x} cy={y} r={4} fill={INK.bg} stroke={INK.part} strokeWidth={1.5} />;
}

export function Resistor({ x, y, len, v, hot = false }: { x: number; y: number; len: number; v?: boolean; hot?: boolean }) {
  const c = len / 2;
  const pts = [[c - 18, 0], [c - 15, -7], [c - 9, 7], [c - 3, -7], [c + 3, 7], [c + 9, -7], [c + 15, 7], [c + 18, 0]].map((p) => p.join(" ")).join(" L ");
  return (
    <Axis x={x} y={y} len={len} v={v}>
      <path d={`M0 0 H${c - 18} M${c + 18} 0 H${len}`} stroke={INK.wire} strokeWidth={SW} />
      <path d={`M${pts}`} fill="none" stroke={hot ? INK.live : INK.part} strokeWidth={2} strokeLinejoin="round" />
    </Axis>
  );
}

export function Capacitor({ x, y, len, v, hot = false }: { x: number; y: number; len: number; v?: boolean; hot?: boolean }) {
  const c = len / 2;
  return (
    <Axis x={x} y={y} len={len} v={v}>
      <path d={`M0 0 H${c - 4} M${c + 4} 0 H${len}`} stroke={INK.wire} strokeWidth={SW} />
      <path d={`M${c - 4} -12 V12 M${c + 4} -12 V12`} stroke={hot ? INK.live : INK.part} strokeWidth={2.5} />
    </Axis>
  );
}

export function Inductor({ x, y, len, v, hot = false }: { x: number; y: number; len: number; v?: boolean; hot?: boolean }) {
  const c = len / 2;
  return (
    <Axis x={x} y={y} len={len} v={v}>
      <path d={`M0 0 H${c - 18} M${c + 18} 0 H${len}`} stroke={INK.wire} strokeWidth={SW} />
      <path d={`M${c - 18} 0 a4.5 4.5 0 0 1 9 0 a4.5 4.5 0 0 1 9 0 a4.5 4.5 0 0 1 9 0 a4.5 4.5 0 0 1 9 0`} fill="none" stroke={hot ? INK.live : INK.part} strokeWidth={2} />
    </Axis>
  );
}

/** DC source drawn vertically from (x, y) down len px, + at the top. */
export function Battery({ x, y, len }: { x: number; y: number; len: number }) {
  const c = y + len / 2;
  return (
    <g>
      <path d={`M${x} ${y} V${c - 5} M${x} ${c + 5} V${y + len}`} stroke={INK.wire} strokeWidth={SW} />
      <line x1={x - 14} x2={x + 14} y1={c - 5} y2={c - 5} stroke={INK.part} strokeWidth={2.5} />
      <line x1={x - 7} x2={x + 7} y1={c + 5} y2={c + 5} stroke={INK.part} strokeWidth={5} />
      <text x={x + 12} y={c - 12} style={{ fontFamily: MONO, fontSize: 12 }} fill={INK.muted}>+</text>
    </g>
  );
}

/** AC source drawn vertically from (x, y) down len px. */
export function AcSource({ x, y, len }: { x: number; y: number; len: number }) {
  const c = y + len / 2;
  return (
    <g>
      <path d={`M${x} ${y} V${c - 16} M${x} ${c + 16} V${y + len}`} stroke={INK.wire} strokeWidth={SW} />
      <circle cx={x} cy={c} r={16} fill={INK.bg} stroke={INK.part} strokeWidth={2} />
      <path d={`M${x - 9} ${c} q4.5 -10 9 0 t9 0`} fill="none" stroke={INK.live} strokeWidth={1.75} />
    </g>
  );
}

/** Current source drawn vertically from (x, y) down len px, arrow pointing up. */
export function CurrentSource({ x, y, len }: { x: number; y: number; len: number }) {
  const c = y + len / 2;
  return (
    <g>
      <path d={`M${x} ${y} V${c - 16} M${x} ${c + 16} V${y + len}`} stroke={INK.wire} strokeWidth={SW} />
      <circle cx={x} cy={c} r={16} fill={INK.bg} stroke={INK.part} strokeWidth={2} />
      <path d={`M${x} ${c + 9} V${c - 8} M${x - 5} ${c - 3} L${x} ${c - 9} L${x + 5} ${c - 3}`} fill="none" stroke={INK.live} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

/** LED drawn from (x, y) along +x (or +y when v): anode first. */
export function Led({ x, y, len, v, colour = INK.live }: { x: number; y: number; len: number; v?: boolean; colour?: string }) {
  const c = len / 2;
  return (
    <Axis x={x} y={y} len={len} v={v}>
      <path d={`M0 0 H${c - 9} M${c + 8} 0 H${len}`} stroke={INK.wire} strokeWidth={SW} />
      <path d={`M${c - 9} -10 L${c + 8} 0 L${c - 9} 10 Z`} fill={colour} fillOpacity={0.25} stroke={INK.part} strokeWidth={2} strokeLinejoin="round" />
      <path d={`M${c + 8} -10 V10`} stroke={INK.part} strokeWidth={2.5} />
      <path d={`M${c - 2} -14 l8 -9 m-5 0 h5 v5 M${c + 5} -12 l8 -9 m-5 0 h5 v5`} fill="none" stroke={colour} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Axis>
  );
}

export function Ground({ x, y }: { x: number; y: number }) {
  return <path d={`M${x} ${y} V${y + 6} M${x - 11} ${y + 6} H${x + 11} M${x - 7} ${y + 10} H${x + 7} M${x - 3} ${y + 14} H${x + 3}`} stroke={INK.wire} strokeWidth={SW} />;
}

/** Op-amp triangle: inputs at the left (− top, + bottom by default), output at the tip. */
export function OpAmp({ x, y, w = 70, h = 76, minusTop = true }: { x: number; y: number; w?: number; h?: number; minusTop?: boolean }) {
  return (
    <g>
      <path d={`M${x} ${y} L${x + w} ${y + h / 2} L${x} ${y + h} Z`} fill={INK.bg} stroke={INK.part} strokeWidth={2} strokeLinejoin="round" />
      <text x={x + 8} y={y + h * 0.28 + 5} style={{ fontFamily: MONO, fontSize: 15 }} fill={INK.part}>{minusTop ? "−" : "+"}</text>
      <text x={x + 8} y={y + h * 0.72 + 5} style={{ fontFamily: MONO, fontSize: 15 }} fill={INK.part}>{minusTop ? "+" : "−"}</text>
    </g>
  );
}

/** Small arrow head at (x, y) pointing in dir. */
export function Arrow({ x, y, dir, colour = INK.live }: { x: number; y: number; dir: "right" | "left" | "down" | "up"; colour?: string }) {
  const r = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return <path d="M -5 -4.5 L 2 0 L -5 4.5" transform={`translate(${x} ${y}) rotate(${r})`} fill="none" stroke={colour} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />;
}

export function Label({ x, y, children, anchor = "start", tone = "muted", size = 12 }: { x: number; y: number; children: ReactNode; anchor?: "start" | "middle" | "end"; tone?: "muted" | "part" | "live" | "gold" | "indigo"; size?: number }) {
  return (
    <text x={x} y={y} textAnchor={anchor} style={{ fontFamily: MONO, fontSize: size }} fill={INK[tone]}>
      {children}
    </text>
  );
}

/** A two-line part label: symbol (muted) above value (bright). */
export function PartLabel({ x, y, sym, value, anchor = "start", live = false }: { x: number; y: number; sym: string; value: string; anchor?: "start" | "middle" | "end"; live?: boolean }) {
  return (
    <g>
      <Label x={x} y={y} anchor={anchor} size={11}>{sym}</Label>
      <Label x={x} y={y + 15} anchor={anchor} tone={live ? "live" : "part"} size={13}>{value}</Label>
    </g>
  );
}
