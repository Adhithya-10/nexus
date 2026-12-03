// Schematic symbols for NEXUS parts: ANSI/IEEE 315 style by default (IEC 60617 box resistor on request), drawn on a
// 64 × 64 grid with leads ending on the grid edges so the Build schematic editor can snap wires to them.
// stroke = currentColor; fills only where the standard draws them (arrowheads, the op-amp and gate bodies stay hollow).
// Symbol({ id }) picks the right one for a component id; the named exports are the primitives.

import type { ReactNode, SVGProps } from "react";

import { getComponent } from "@/lib/nexus/components";

type Base = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number; title?: string };

function Frame({ size = 64, title, children, viewBox = "0 0 64 64", ...rest }: Base & { children: ReactNode; viewBox?: string }) {
  const [, , w, h] = viewBox.split(" ").map(Number);
  return (
    <svg
      width={(size * w) / Math.max(w, h)}
      height={(size * h) / Math.max(w, h)}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      {...rest}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

/** Pin-end coordinates on the 64 grid, for the schematic editor. */
export const SYMBOL_PINS: Readonly<Record<string, Readonly<Record<string, readonly [number, number]>>>> = {
  resistor: { "1": [2, 32], "2": [62, 32] },
  capacitor: { "1": [2, 32], "2": [62, 32] },
  inductor: { "1": [2, 32], "2": [62, 32] },
  diode: { anode: [2, 32], cathode: [62, 32] },
  led: { anode: [2, 32], cathode: [62, 32] },
  "zener-diode": { anode: [2, 32], cathode: [62, 32] },
  "bjt-2n3904": { base: [2, 32], collector: [42, 2], emitter: [42, 62] },
  "mosfet-2n7000": { gate: [2, 44], drain: [44, 2], source: [44, 62] },
};

export function ResistorSymbol({ iec = false, ...p }: Base & { iec?: boolean }) {
  return (
    <Frame {...p}>
      {!iec ? (
        <path d="M2 32h14l2.67-8 5.33 16 5.33-16 5.34 16 5.33-16 5.33 16 2.67-8h14" />
      ) : (
        <>
          <path d="M2 32h14M48 32h14" />
          <rect x="16" y="25" width="32" height="14" />
        </>
      )}
    </Frame>
  );
}

export function CapacitorSymbol({ polarised = false, ...p }: Base & { polarised?: boolean }) {
  return (
    <Frame {...p}>
      <path d="M2 32h27M29 18v28" />
      {polarised ? (
        <>
          <path d="M39 18q-6 14 0 28" />
          <path d="M36.4 32H62" />
          <path d="M20 17h6M23 14v6" strokeWidth={1.5} />
        </>
      ) : (
        <path d="M35 18v28M35 32h27" />
      )}
    </Frame>
  );
}

export function InductorSymbol(p: Base) {
  return (
    <Frame {...p}>
      <path d="M2 34h10a5 5 0 0 1 10 0 5 5 0 0 1 10 0 5 5 0 0 1 10 0 5 5 0 0 1 10 0h10" />
    </Frame>
  );
}

function DiodeBody({ bar }: { bar: ReactNode }) {
  return (
    <>
      <path d="M2 32h22M40 32h22" />
      <path d="M24 20v24l16-12z" fill="currentColor" fillOpacity={0.12} />
      {bar}
    </>
  );
}

export function DiodeSymbol(p: Base) {
  return (
    <Frame {...p}>
      <DiodeBody bar={<path d="M40 20v24" />} />
    </Frame>
  );
}

export function ZenerSymbol(p: Base) {
  return (
    <Frame {...p}>
      <DiodeBody bar={<path d="M36 17l4 3v24l4 3" />} />
    </Frame>
  );
}

export function LedSymbol(p: Base) {
  return (
    <Frame {...p}>
      <DiodeBody bar={<path d="M40 20v24" />} />
      <g strokeWidth={1.5}>
        <path d="M34 15l7-7M40 17l7-7" />
        <path d="M37 8h4v4M43 10h4v4" />
      </g>
    </Frame>
  );
}

export function NpnSymbol({ circle = true, ...p }: Base & { circle?: boolean }) {
  return (
    <Frame {...p}>
      {circle && <circle cx="34" cy="32" r="19" strokeWidth={1.5} />}
      <path d="M2 32h22M24 20v24" />
      <path d="M24 27l18-11V2" />
      <path d="M24 37l18 11v14" />
      <path d="M42 48l-8.2-0.6 3.4-5.4z" fill="currentColor" stroke="none" />
    </Frame>
  );
}

export function NmosSymbol({ circle = true, ...p }: Base & { circle?: boolean }) {
  return (
    <Frame {...p}>
      {circle && <circle cx="34" cy="32" r="19" strokeWidth={1.5} />}
      {/* gate */}
      <path d="M2 44h18M20 20v24" />
      {/* broken channel = enhancement */}
      <path d="M26 17v7M26 28.5v7M26 40v7" />
      {/* drain, source, body tied to source */}
      <path d="M26 20.5h18V2M26 43.5h18V62M44 32v11.5" />
      <path d="M44 32H27" />
      <path d="M27 32l6-3.5v7z" fill="currentColor" stroke="none" />
    </Frame>
  );
}

export function OpAmpSymbol({ dual = false, ...p }: Base & { dual?: boolean }) {
  return (
    <Frame {...p}>
      <path d="M14 8v48l40-24z" />
      <path d="M2 20h12M2 44h12M54 32h8" />
      <path d="M18 20h7" strokeWidth={1.75} />
      <path d="M18 44h7M21.5 40.5v7" strokeWidth={1.75} />
      {dual && (
        <text x="36" y="60" fontSize="8" fill="currentColor" stroke="none" fontFamily="var(--font-mono)">
          ×2
        </text>
      )}
    </Frame>
  );
}

export function NandSymbol({ quad = false, ...p }: Base & { quad?: boolean }) {
  return (
    <Frame {...p}>
      <path d="M14 12h16a20 20 0 0 1 0 40H14z" />
      <circle cx="53" cy="32" r="3.5" />
      <path d="M2 22h12M2 42h12M56.5 32H62" />
      {quad && (
        <text x="16" y="62" fontSize="8" fill="currentColor" stroke="none" fontFamily="var(--font-mono)">
          ×4
        </text>
      )}
    </Frame>
  );
}

export function RelaySymbol(p: Base) {
  return (
    <Frame {...p}>
      {/* coil */}
      <rect x="6" y="22" width="14" height="20" />
      <path d="M13 2v20M13 42v20" />
      <path d="M8 38l10-12" strokeWidth={1.5} />
      {/* mechanical link */}
      <path d="M20 32h14" strokeDasharray="3 3" strokeWidth={1.5} />
      {/* SPDT contact: COM, NC, NO */}
      <path d="M50 62V46l-12-18" />
      <circle cx="50" cy="46" r="1.8" fill="currentColor" />
      <path d="M40 2v20M58 2v24" />
      <circle cx="40" cy="22" r="1.8" />
      <circle cx="58" cy="26" r="1.8" />
    </Frame>
  );
}

export function ServoSymbol(p: Base) {
  return (
    <Frame {...p}>
      <circle cx="32" cy="32" r="16" />
      <text x="32" y="37.5" textAnchor="middle" fontSize="15" fill="currentColor" stroke="none" fontFamily="var(--font-display)">
        M
      </text>
      <path d="M2 24h14M2 32h14M2 40h14" strokeWidth={1.5} />
      <path d="M48 32h8M56 26v12" />
    </Frame>
  );
}

/** A generic IC/module block with labelled pins. Left pins top to bottom, right pins top to bottom. */
export function BlockSymbol({
  label,
  left,
  right,
  ...p
}: Base & { label: string; left: ReadonlyArray<string>; right: ReadonlyArray<string> }) {
  const rows = Math.max(left.length, right.length, 2);
  const pitch = 12;
  const h = rows * pitch + 16;
  const w = 128;
  return (
    <Frame {...p} viewBox={`0 0 ${w} ${h}`} strokeWidth={1.5}>
      <rect x="28" y="4" width={w - 56} height={h - 8} rx="2" />
      <text x={w / 2} y={h / 2 + 3} textAnchor="middle" fontSize="8" fill="currentColor" stroke="none" fontFamily="var(--font-mono)" opacity={0.9}>
        {label}
      </text>
      {left.map((name, i) => (
        <g key={`l${i}`}>
          <path d={`M2 ${14 + i * pitch}h26`} />
          <text x="32" y={16.5 + i * pitch} fontSize="6.5" fill="currentColor" stroke="none" fontFamily="var(--font-mono)" opacity={0.75}>
            {name}
          </text>
        </g>
      ))}
      {right.map((name, i) => (
        <g key={`r${i}`}>
          <path d={`M${w - 28} ${14 + i * pitch}h26`} />
          <text x={w - 32} y={16.5 + i * pitch} textAnchor="end" fontSize="6.5" fill="currentColor" stroke="none" fontFamily="var(--font-mono)" opacity={0.75}>
            {name}
          </text>
        </g>
      ))}
    </Frame>
  );
}

/** A compact chip glyph for blocks too large to show as a full labelled symbol at icon size. */
function ChipGlyph({ label, pins = 4, ...p }: Base & { label: string; pins?: number }) {
  const ys = Array.from({ length: pins }, (_, i) => 16 + (i * 32) / Math.max(1, pins - 1));
  return (
    <Frame {...p} strokeWidth={1.75}>
      <rect x="14" y="8" width="36" height="48" rx="2" />
      <path d="M28 8a4 4 0 0 0 8 0" strokeWidth={1.25} />
      {ys.map((y) => (
        <path key={y} d={`M4 ${y}h10M50 ${y}h10`} />
      ))}
      <text x="32" y="35" textAnchor="middle" fontSize="7.5" fill="currentColor" stroke="none" fontFamily="var(--font-mono)">
        {label}
      </text>
    </Frame>
  );
}

const SHORT: Record<string, string> = {
  "timer-ne555": "555",
  "arduino-uno-r3": "UNO",
  "esp32-devkitc-v4": "ESP32",
  "raspberry-pi-pico": "PICO",
  dht11: "DHT11",
  "hc-sr04": "SR04",
  "mq-2": "MQ-2",
  "neo-6m-gps": "GPS",
  "ssd1306-oled": "OLED",
};

export type SymbolProps = Base & {
  /** A component id from lib/nexus/components. */
  id: string;
  /** Full labelled block for ICs and modules instead of the compact glyph. */
  detailed?: boolean;
  /** IEC box resistor instead of the ANSI zig-zag. */
  iec?: boolean;
  /** Show the capacitor as polarised (electrolytic). */
  polarised?: boolean;
};

/** The schematic symbol for a component id. */
export function Symbol({ id, detailed = false, iec = false, polarised = false, ...p }: SymbolProps) {
  switch (id) {
    case "resistor":
      return <ResistorSymbol iec={iec} {...p} />;
    case "capacitor":
      return <CapacitorSymbol polarised={polarised} {...p} />;
    case "inductor":
      return <InductorSymbol {...p} />;
    case "diode":
      return <DiodeSymbol {...p} />;
    case "led":
      return <LedSymbol {...p} />;
    case "zener-diode":
      return <ZenerSymbol {...p} />;
    case "bjt-2n3904":
      return <NpnSymbol {...p} />;
    case "mosfet-2n7000":
      return <NmosSymbol {...p} />;
    case "op-amp-lm358":
      return <OpAmpSymbol dual={detailed} {...p} />;
    case "logic-74hc00":
      return <NandSymbol quad={detailed} {...p} />;
    case "relay-srd-05vdc":
      return <RelaySymbol {...p} />;
    case "servo-sg90":
      return <ServoSymbol {...p} />;
  }
  const def = getComponent(id);
  if (!def) return <ChipGlyph label="?" {...p} />;
  if (!detailed || def.terminals.length > 16) return <ChipGlyph label={SHORT[id] ?? def.name.slice(0, 5)} pins={Math.min(4, Math.ceil(def.terminals.length / 2))} {...p} />;
  // Small ICs and modules: inputs/power left, outputs right, in pin order.
  const names = def.terminals.map((t) => t.name.replace(/\s*\(.*\)$/, ""));
  if (def.terminals.every((t) => typeof t.pin === "number") && def.terminals.length % 2 === 0 && def.category === "integrated-circuit") {
    const n = def.terminals.length;
    const sorted = [...def.terminals].sort((a, b) => Number(a.pin) - Number(b.pin)).map((t) => `${t.pin} ${t.name}`);
    return <BlockSymbol label={SHORT[id] ?? def.name} left={sorted.slice(0, n / 2)} right={sorted.slice(n / 2).reverse()} {...p} />;
  }
  const half = Math.ceil(names.length / 2);
  return <BlockSymbol label={SHORT[id] ?? def.name} left={names.slice(0, half)} right={names.slice(half)} {...p} />;
}

export default Symbol;
