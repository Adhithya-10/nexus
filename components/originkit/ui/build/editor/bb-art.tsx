// Breadboard part illustrations, drawn in each part's LOCAL frame (pin 0 at the origin, rotation 0, pins at
// spec.pins[].bb, units = hole pitches). The view places them with translate + rotate. Shapes are proportioned to real
// parts at 0.1 in pitch: a ¼ W resistor body ≈ 2.5 pitches, a 5 mm LED ≈ 2 pitches across, TO-92 ≈ 2.9 × 1.5.

import { memo, type ReactNode } from "react";

import { COLOURS, encodeResistance } from "@/lib/nexus/colour-code";
import type { Part } from "@/lib/nexus/circuit/model";
import { LED_MODELS, numParam, paramOf, specOf } from "@/lib/nexus/circuit/parts";
import { engNumber } from "@/lib/nexus/circuit/project";

import { BB_COLOURS } from "./bb-geometry";

const LEAD = BB_COLOURS.lead;

/** Shared gradients and clips. Rendered once inside the view's <defs>. */
export function BbDefs() {
  return (
    <>
      <linearGradient id="nxbb-cyl" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.05" />
        <stop offset="0.22" stopColor="#fff" stopOpacity="0.42" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.38" />
      </linearGradient>
      <radialGradient id="nxbb-dome" cx="0.36" cy="0.32" r="0.7">
        <stop offset="0" stopColor="#fff" stopOpacity="0.75" />
        <stop offset="0.35" stopColor="#fff" stopOpacity="0.12" />
        <stop offset="1" stopColor="#000" stopOpacity="0.3" />
      </radialGradient>
      <radialGradient id="nxbb-post" cx="0.38" cy="0.35" r="0.7">
        <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
        <stop offset="1" stopColor="#000" stopOpacity="0.35" />
      </radialGradient>
      <linearGradient id="nxbb-metal" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e6eaef" />
        <stop offset="1" stopColor="#8a929d" />
      </linearGradient>
      <linearGradient id="nxbb-case" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#222833" />
        <stop offset="1" stopColor="#151920" />
      </linearGradient>
      <clipPath id="nxbb-ledclip" clipPathUnits="userSpaceOnUse">
        <rect x="-1" y="-1.3" width="2.4" height="2.6" />
      </clipPath>
    </>
  );
}

const Lead = ({ x1, y1 = 0, x2, y2 = 0 }: { x1: number; y1?: number; x2: number; y2?: number }) => (
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={LEAD} strokeWidth={0.11} strokeLinecap="round" />
);

/** The lead entering a hole: a bright dot where it meets the contact. */
const Entry = ({ x, y = 0 }: { x: number; y?: number }) => <circle cx={x} cy={y} r={0.15} fill="#d9dee6" stroke="#7b838f" strokeWidth={0.03} />;

const Shadow = ({ children }: { children: ReactNode }) => (
  <g transform="translate(0.14 0.2)" opacity={0.45} fill="#000">
    {children}
  </g>
);

/** 3-digit ceramic capacitor code from farads: 100 nF → "104". */
function capCode(f: number): string {
  const pf = f * 1e12;
  if (pf < 10) return `${Number(pf.toPrecision(2))}p`;
  const exp = Math.floor(Math.log10(pf)) - 1;
  const two = Math.round(pf / 10 ** exp);
  return `${two}${exp}`;
}

type ArtProps = { readonly part: Part; readonly brightness?: number; readonly current?: number | null };

function Resistor({ part }: ArtProps) {
  const enc = encodeResistance(numParam(part, "resistance"), 4, "gold");
  const bands = enc.ok ? enc.bands : (["black", "black", "black", "gold"] as const);
  const xs = [1.12, 1.5, 1.88, 2.78];
  return (
    <g>
      <Lead x1={0} x2={0.8} />
      <Lead x1={3.2} x2={4} />
      <Shadow>
        <rect x={0.72} y={-0.4} width={2.56} height={0.8} rx={0.38} />
      </Shadow>
      <path d="M0.95 -0.42 Q0.72 -0.42 0.72 0 Q0.72 0.42 0.95 0.42 L1.12 0.42 Q1.25 0.34 1.4 0.34 L2.6 0.34 Q2.75 0.34 2.88 0.42 L3.05 0.42 Q3.28 0.42 3.28 0 Q3.28 -0.42 3.05 -0.42 L2.88 -0.42 Q2.75 -0.34 2.6 -0.34 L1.4 -0.34 Q1.25 -0.34 1.12 -0.42 Z" fill="#d8c49c" />
      {bands.map((b, i) => (
        <rect key={i} x={xs[i] - 0.09} y={i === 0 ? -0.42 : -0.35} width={0.18} height={i === 0 ? 0.84 : 0.7} fill={COLOURS[b].hex} />
      ))}
      <path d="M0.95 -0.42 Q0.72 -0.42 0.72 0 Q0.72 0.42 0.95 0.42 L1.12 0.42 Q1.25 0.34 1.4 0.34 L2.6 0.34 Q2.75 0.34 2.88 0.42 L3.05 0.42 Q3.28 0.42 3.28 0 Q3.28 -0.42 3.05 -0.42 L2.88 -0.42 Q2.75 -0.34 2.6 -0.34 L1.4 -0.34 Q1.25 -0.34 1.12 -0.42 Z" fill="url(#nxbb-cyl)" />
      <Entry x={0} />
      <Entry x={4} />
    </g>
  );
}

function Capacitor({ part }: ArtProps) {
  const c = numParam(part, "capacitance");
  if (c >= 1e-6) {
    // Film box capacitor (non-polarised, like the model).
    return (
      <g>
        <Shadow>
          <rect x={-0.15} y={-0.62} width={2.3} height={1.24} rx={0.18} />
        </Shadow>
        <rect x={-0.15} y={-0.62} width={2.3} height={1.24} rx={0.18} fill="#b3262f" />
        <rect x={-0.15} y={-0.62} width={2.3} height={1.24} rx={0.18} fill="url(#nxbb-cyl)" opacity={0.6} />
        <text x={1} y={0.17} textAnchor="middle" fontSize={0.48} fill="#f3d7d9">
          {engNumber(c)}F
        </text>
        <Entry x={0} />
        <Entry x={2} />
      </g>
    );
  }
  return (
    <g>
      <Lead x1={0} x2={0.4} />
      <Lead x1={1.6} x2={2} />
      <Shadow>
        <ellipse cx={1} cy={0} rx={0.92} ry={0.6} />
      </Shadow>
      <ellipse cx={1} cy={0} rx={0.92} ry={0.6} fill="#c27a2c" />
      <ellipse cx={1} cy={0} rx={0.92} ry={0.6} fill="url(#nxbb-dome)" />
      <text x={1} y={0.16} textAnchor="middle" fontSize={0.44} fill="#3b2208">
        {capCode(c)}
      </text>
      <Entry x={0} />
      <Entry x={2} />
    </g>
  );
}

function Inductor(_: ArtProps) {
  const turns = Array.from({ length: 12 }, (_, i) => 0.82 + i * 0.215);
  return (
    <g>
      <Lead x1={0} x2={0.65} />
      <Lead x1={3.35} x2={4} />
      <Shadow>
        <rect x={0.6} y={-0.55} width={2.8} height={1.1} rx={0.3} />
      </Shadow>
      <rect x={0.6} y={-0.5} width={2.8} height={1} rx={0.28} fill="#34373d" />
      {turns.map((x) => (
        <ellipse key={x} cx={x} cy={0} rx={0.08} ry={0.55} fill="none" stroke="#c77a3a" strokeWidth={0.12} />
      ))}
      <rect x={0.6} y={-0.55} width={2.8} height={1.1} rx={0.3} fill="url(#nxbb-cyl)" opacity={0.7} />
      <Entry x={0} />
      <Entry x={4} />
    </g>
  );
}

function Led({ part, brightness = 0 }: ArtProps) {
  const m = LED_MODELS[String(paramOf(part, "colour"))] ?? LED_MODELS.red;
  const b = Math.max(0, Math.min(1.5, brightness));
  const lit = b > 0.002;
  const gid = `nxbb-glow-${part.id}`;
  return (
    <g>
      {lit && (
        <>
          <defs>
            <radialGradient id={gid}>
              <stop offset="0" stopColor={m.colour} stopOpacity={0.9} />
              <stop offset="0.45" stopColor={m.colour} stopOpacity={0.35} />
              <stop offset="1" stopColor={m.colour} stopOpacity={0} />
            </radialGradient>
          </defs>
          <circle cx={0.5} cy={0} r={1.1 + 2.2 * Math.min(b, 1.2)} fill={`url(#${gid})`} opacity={0.25 + 0.55 * Math.min(b, 1)} style={{ mixBlendMode: "screen" }} />
        </>
      )}
      <Shadow>
        <circle cx={0.5} cy={0} r={1.02} />
      </Shadow>
      <g clipPath="url(#nxbb-ledclip)">
        <circle cx={0.5} cy={0} r={1.02} fill={m.colour} opacity={lit ? 0.95 : 0.62} />
        {/* Lead frame inside the epoxy: anvil (cathode) and post (anode). */}
        <rect x={0.68} y={-0.42} width={0.42} height={0.84} rx={0.08} fill="#000" opacity={0.28} />
        <rect x={-0.05} y={-0.16} width={0.3} height={0.32} rx={0.06} fill="#000" opacity={0.22} />
        {lit && <circle cx={0.5} cy={0} r={0.55} fill="#fff" opacity={Math.min(0.85, 0.2 + 0.6 * b)} />}
        <circle cx={0.5} cy={0} r={1.02} fill="url(#nxbb-dome)" />
      </g>
      {/* Flat on the cathode side. */}
      <line x1={1.38} y1={-0.68} x2={1.38} y2={0.68} stroke="#000" strokeOpacity={0.35} strokeWidth={0.05} />
    </g>
  );
}

function Diode({ part }: ArtProps) {
  const glass = String(paramOf(part, "model")) === "1n4148";
  return (
    <g>
      <Lead x1={0} x2={1.15} />
      <Lead x1={2.85} x2={4} />
      <Shadow>
        <rect x={1.05} y={-0.34} width={1.9} height={0.68} rx={0.3} />
      </Shadow>
      {glass ? (
        <>
          <rect x={1.05} y={-0.32} width={1.9} height={0.64} rx={0.3} fill="#e0a25e" opacity={0.55} />
          <rect x={1.6} y={-0.12} width={0.8} height={0.24} rx={0.05} fill="#6b4a2a" />
          <rect x={2.5} y={-0.32} width={0.2} height={0.64} fill="#151515" />
        </>
      ) : (
        <>
          <rect x={1.05} y={-0.34} width={1.9} height={0.68} rx={0.16} fill="#1b1c1f" />
          <rect x={2.45} y={-0.34} width={0.22} height={0.68} fill="#c7ccd3" />
        </>
      )}
      <rect x={1.05} y={-0.34} width={1.9} height={0.68} rx={0.3} fill="url(#nxbb-cyl)" opacity={0.75} />
      <Entry x={0} />
      <Entry x={4} />
    </g>
  );
}

function Switch({ part }: ArtProps) {
  const closed = paramOf(part, "closed") === true;
  return (
    <g>
      <Shadow>
        <rect x={-0.65} y={-0.8} width={3.3} height={1.6} rx={0.15} />
      </Shadow>
      <rect x={-0.65} y={-0.8} width={3.3} height={1.6} rx={0.15} fill="#1d2026" stroke="#9aa3ae" strokeWidth={0.07} />
      <rect x={0.05} y={-0.28} width={1.9} height={0.56} rx={0.08} fill="#06080b" />
      <rect x={closed ? 1.05 : 0.15} y={-0.24} width={0.8} height={0.48} rx={0.07} fill="#e6e9ee" />
      <rect x={closed ? 1.05 : 0.15} y={-0.24} width={0.8} height={0.48} rx={0.07} fill="url(#nxbb-cyl)" />
      <circle cx={2.35} cy={-0.52} r={0.1} fill={closed ? BB_COLOURS.accent : "#3a404a"} />
      <Entry x={0} />
      <Entry x={2} />
    </g>
  );
}

function Pot({ part }: ArtProps) {
  const pos = Math.max(0, Math.min(1, numParam(part, "position")));
  const a = ((-135 + 270 * pos) * Math.PI) / 180;
  const dx = Math.sin(a) * 1.15;
  const dy = -Math.cos(a) * 1.15;
  return (
    <g>
      <Lead x1={0} y1={0} x2={0} y2={-0.5} />
      <Lead x1={2} y1={0} x2={2} y2={-0.5} />
      <Lead x1={4} y1={0} x2={4} y2={-0.5} />
      <Shadow>
        <rect x={-0.4} y={-4.45} width={4.8} height={4.0} rx={0.3} />
      </Shadow>
      <rect x={-0.4} y={-4.45} width={4.8} height={4.0} rx={0.3} fill="#2b5bb5" />
      <rect x={-0.4} y={-4.45} width={4.8} height={4.0} rx={0.3} fill="url(#nxbb-cyl)" opacity={0.35} />
      <circle cx={2} cy={-2.45} r={1.5} fill="#ebe6da" />
      <circle cx={2} cy={-2.45} r={1.5} fill="url(#nxbb-dome)" opacity={0.6} />
      <line x1={2 - dx} y1={-2.45 - dy} x2={2 + dx} y2={-2.45 + dy} stroke="#5d5a52" strokeWidth={0.3} strokeLinecap="round" />
      <circle cx={2 + dx * 0.78} cy={-2.45 + dy * 0.78} r={0.1} fill={BB_COLOURS.gold} />
      <Entry x={0} />
      <Entry x={2} />
      <Entry x={4} />
    </g>
  );
}

function To92({ part }: ArtProps) {
  const label = ({ npn: "3904", pnp: "3906", nmos: "7000", pmos: "PMOS" } as Record<string, string>)[part.kind] ?? "";
  return (
    <g>
      <Lead x1={0} y1={0} x2={0} y2={0.3} />
      <Lead x1={1} y1={0} x2={1} y2={0.3} />
      <Lead x1={2} y1={0} x2={2} y2={0.3} />
      <Shadow>
        <path d="M-0.45 0.4 L2.45 0.4 L2.45 -0.15 A1.45 1.0 0 0 0 -0.45 -0.15 Z" />
      </Shadow>
      <path d="M-0.45 0.4 L2.45 0.4 L2.45 -0.15 A1.45 1.0 0 0 0 -0.45 -0.15 Z" fill="#141518" />
      <path d="M-0.45 0.4 L2.45 0.4 L2.45 -0.15 A1.45 1.0 0 0 0 -0.45 -0.15 Z" fill="url(#nxbb-dome)" opacity={0.35} />
      <text x={1} y={0.02} textAnchor="middle" fontSize={0.42} fill="#8a909a">
        {label}
      </text>
      <Entry x={0} />
      <Entry x={1} />
      <Entry x={2} />
    </g>
  );
}

function Dip({ part }: ArtProps) {
  const spec = specOf(part.kind)!;
  const n = spec.pins.length;
  const half = n / 2;
  const w = half - 1 + 1.1;
  return (
    <g>
      {spec.pins.map((p) => (
        <rect key={p.id} x={p.bb[0] - 0.17} y={p.bb[1] === 0 ? -0.3 : -2.05} width={0.34} height={0.35} rx={0.04} fill="url(#nxbb-metal)">
          <title>{`Pin ${spec.pins.indexOf(p) + 1}: ${p.name}`}</title>
        </rect>
      ))}
      <Shadow>
        <rect x={-0.55} y={-1.78} width={w} height={1.56} rx={0.12} />
      </Shadow>
      <rect x={-0.55} y={-1.78} width={w} height={1.56} rx={0.12} fill="#18191c" />
      <rect x={-0.55} y={-1.78} width={w} height={1.56} rx={0.12} fill="url(#nxbb-cyl)" opacity={0.25} />
      <path d="M-0.55 -1.28 A0.28 0.28 0 0 1 -0.55 -0.72 Z" fill="#08090b" />
      <circle cx={0} cy={-0.52} r={0.12} fill="#2d3036" />
      <text x={(half - 1) / 2} y={-0.82} textAnchor="middle" fontSize={0.5} fill="#a2a8b2">
        {part.kind === "ne555" ? "NE555" : "74HC00"}
      </text>
    </g>
  );
}

function Supply({ part, current }: ArtProps) {
  const isV = part.kind === "vsource";
  const value = isV ? numParam(part, "voltage") : numParam(part, "current");
  const main = isV ? `${value.toFixed(Math.abs(value) >= 10 ? 2 : 3)} V` : `${engNumber(value)}A`;
  return (
    <g>
      <Shadow>
        <rect x={-1.45} y={-4.35} width={5.9} height={5.25} rx={0.4} />
      </Shadow>
      <rect x={-1.45} y={-4.35} width={5.9} height={5.25} rx={0.4} fill="url(#nxbb-case)" stroke="#2f3643" strokeWidth={0.06} />
      <rect x={-0.95} y={-3.85} width={4.9} height={2.2} rx={0.18} fill="#041016" stroke="#12303a" strokeWidth={0.05} />
      <text x={1.5} y={-2.62} textAnchor="middle" fontSize={0.95} fill="#86ecf8" style={{ fontVariantNumeric: "tabular-nums" }}>
        {main}
      </text>
      <text x={-0.7} y={-1.92} fontSize={0.36} fill="#4f8d99">
        {isV ? "CV · DC SUPPLY" : "CC · CURRENT SRC"}
      </text>
      {current !== undefined && current !== null && (
        <text x={3.75} y={-1.92} textAnchor="end" fontSize={0.36} fill={BB_COLOURS.gold}>
          {isV ? `${engNumber(Math.abs(current))}A` : ""}
        </text>
      )}
      <text x={0} y={-0.75} textAnchor="middle" fontSize={0.5} fill="#e0646a">
        {isV ? "+" : "OUT"}
      </text>
      <text x={3} y={-0.75} textAnchor="middle" fontSize={0.5} fill="#9aa4b6">
        {isV ? "−" : "IN"}
      </text>
      <circle cx={0} cy={0} r={0.46} fill="#c7343a" />
      <circle cx={3} cy={0} r={0.46} fill="#16171a" stroke="#3a3f48" strokeWidth={0.05} />
      <circle cx={0} cy={0} r={0.46} fill="url(#nxbb-post)" />
      <circle cx={3} cy={0} r={0.46} fill="url(#nxbb-post)" />
      <circle cx={0} cy={0} r={0.15} fill="url(#nxbb-metal)" />
      <circle cx={3} cy={0} r={0.15} fill="url(#nxbb-metal)" />
    </g>
  );
}

function Ground(_: ArtProps) {
  return (
    <g>
      <Shadow>
        <rect x={-1.05} y={-2.4} width={2.1} height={1.9} rx={0.25} />
      </Shadow>
      <rect x={-1.05} y={-2.4} width={2.1} height={1.9} rx={0.25} fill="url(#nxbb-case)" stroke="#2f3643" strokeWidth={0.05} />
      <g stroke="#9aa4b6" strokeWidth={0.09} strokeLinecap="round">
        <line x1={0} y1={-2.05} x2={0} y2={-1.55} />
        <line x1={-0.55} y1={-1.55} x2={0.55} y2={-1.55} />
        <line x1={-0.35} y1={-1.3} x2={0.35} y2={-1.3} />
        <line x1={-0.15} y1={-1.05} x2={0.15} y2={-1.05} />
      </g>
      <Lead x1={0} y1={-0.5} x2={0} y2={0} />
      <circle cx={0} cy={0} r={0.34} fill="url(#nxbb-metal)" />
      <circle cx={0} cy={0} r={0.12} fill="#2a2e35" />
    </g>
  );
}

function Module({ part }: ArtProps) {
  const spec = specOf(part.kind)!;
  const n = spec.pins.length;
  const half = Math.ceil(n / 2);
  const uno = part.kind === "arduino-uno";
  const w = half - 1 + 2.6;
  return (
    <g>
      <Shadow>
        <rect x={-1.3} y={-1.55} width={w} height={5.8} rx={0.35} />
      </Shadow>
      <rect x={-1.3} y={-1.55} width={w} height={5.8} rx={0.35} fill={uno ? "#0e6b75" : "#141619"} stroke={uno ? "#1a8d99" : "#2c3038"} strokeWidth={0.06} />
      <rect x={-0.55} y={-0.5} width={half - 1 + 1.1} height={1} rx={0.08} fill="#0b0b0c" />
      <rect x={-0.55} y={2.5} width={n - half - 1 + 1.1} height={1} rx={0.08} fill="#0b0b0c" />
      {!uno && <rect x={half / 2 - 2.2} y={0.75} width={4.4} height={1.5} rx={0.1} fill="#a6abb2" opacity={0.85} />}
      <text x={(half - 1) / 2} y={1.75} textAnchor="middle" fontSize={0.55} fill={uno ? "#d9f4f6" : "#1a1c20"} letterSpacing="0.06em">
        {uno ? "ARDUINO UNO R3" : "ESP32-WROOM-32E"}
      </text>
      {spec.pins.map((p) => (
        <rect key={p.id} x={p.bb[0] - 0.2} y={p.bb[1] - 0.2} width={0.4} height={0.4} fill="#d8b25c">
          <title>{p.name}</title>
        </rect>
      ))}
    </g>
  );
}

/** One part's illustration in its local frame. */
export const PartArt = memo(function PartArt(props: ArtProps) {
  switch (props.part.kind) {
    case "resistor":
      return <Resistor {...props} />;
    case "capacitor":
      return <Capacitor {...props} />;
    case "inductor":
      return <Inductor {...props} />;
    case "led":
      return <Led {...props} />;
    case "diode":
      return <Diode {...props} />;
    case "switch":
      return <Switch {...props} />;
    case "pot":
      return <Pot {...props} />;
    case "npn":
    case "pnp":
    case "nmos":
    case "pmos":
      return <To92 {...props} />;
    case "ne555":
    case "74hc00":
      return <Dip {...props} />;
    case "vsource":
    case "isource":
      return <Supply {...props} />;
    case "ground":
      return <Ground {...props} />;
    case "arduino-uno":
    case "esp32":
      return <Module {...props} />;
    default:
      return <circle r={0.6} fill="#555" />;
  }
});
