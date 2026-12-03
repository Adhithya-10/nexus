"use client";

// Live schematic diagrams for the Toolkit's 27 instruments. Each draws the circuit (or the physical picture) the
// calculator models and labels it with the current values. Plots are computed from the same formulas, never sketched.

import type { ReactNode } from "react";

import { COLOURS, type BandColour } from "@/lib/nexus/colour-code";
import { fq, sub, type ComputeResult, type SIInputs } from "@/lib/nexus/toolkit";
import {
  AcSource,
  Arrow,
  Battery,
  Capacitor,
  CurrentSource,
  Dot,
  Ground,
  INK,
  Inductor,
  Label,
  Led,
  OpAmp,
  PartLabel,
  Resistor,
  Terminal,
  Wire,
} from "./symbols";

type Props = { id: string; si: SIInputs; result: ComputeResult };

const W = 420;
const H = 220;

function useValues(si: SIInputs, result: ComputeResult) {
  const outs = result.ok ? result.outputs : [];
  const n = (k: string): number => (typeof si[k] === "number" ? (si[k] as number) : Number.NaN);
  const o = (k: string): number => outs.find((x) => x.key === k)?.value ?? Number.NaN;
  const list = (k: string): number[] => (Array.isArray(si[k]) ? [...(si[k] as number[])] : []);
  const f = (v: number, unit: string, digits = 3): string => (Number.isFinite(v) ? fq(v, unit, digits) : "—");
  return { n, o, list, f, ok: result.ok };
}

function Svg({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
      {children}
    </svg>
  );
}

/** A plot frame: axes box with optional grid. */
function Frame({ x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }) {
  return <rect x={x0} y={y1} width={x1 - x0} height={y0 - y1} fill="none" stroke={INK.grid} strokeWidth={1} />;
}

const pathOf = (pts: ReadonlyArray<readonly [number, number]>) => pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

export default function ToolDiagram({ id, si, result }: Props) {
  const v = useValues(si, result);
  switch (id) {
    case "ohms-law":
    case "power":
      return <OhmLoop id={id} v={v} />;
    case "series-resistance":
    case "series-capacitance":
      return <SeriesChain cap={id === "series-capacitance"} v={v} />;
    case "parallel-resistance":
    case "parallel-capacitance":
      return <ParallelBank cap={id === "parallel-capacitance"} v={v} />;
    case "voltage-divider":
      return <Divider v={v} />;
    case "current-divider":
      return <CurrentDivider v={v} />;
    case "led-resistor":
      return <LedLoop v={v} />;
    case "colour-code-decoder":
    case "colour-code-encoder":
      return <ColourBody v={v} bands={result.ok ? result.bands : id === "colour-code-decoder" && typeof si.bands === "string" ? (si.bands.split(",") as BandColour[]) : undefined} />;
    case "rc-time-constant":
    case "rl-time-constant":
      return <TimeConstant rl={id === "rl-time-constant"} v={v} />;
    case "capacitive-reactance":
    case "inductive-reactance":
      return <Reactance ind={id === "inductive-reactance"} v={v} />;
    case "rlc-resonance":
      return <Resonance v={v} />;
    case "impedance":
      return <ImpedancePhasor v={v} />;
    case "rc-low-pass":
    case "rc-high-pass":
      return <RcFilter high={id === "rc-high-pass"} v={v} />;
    case "inverting-amplifier":
      return <Inverting v={v} />;
    case "non-inverting-amplifier":
      return <NonInverting v={v} />;
    case "frequency-wavelength":
      return <Wave v={v} />;
    case "decibels":
      return <Decibel v={v} />;
    case "dbm-watts":
      return <DbmRuler v={v} />;
    case "fspl":
      return <RadioLink v={v} />;
    case "shannon-capacity":
      return <Capacity v={v} />;
    case "nyquist-sampling":
      return <Sampling v={v} />;
    default:
      return null;
  }
}

type V = ReturnType<typeof useValues>;

// ---------- Circuit ----------

function OhmLoop({ id, v }: { id: string; v: V }) {
  const pick = (k: string) => (Number.isFinite(v.o(k)) ? v.o(k) : v.n(k));
  const V_ = pick("v"), I = pick("i"), R = pick("r"), P = v.o("p");
  return (
    <Svg label={`Resistor across a source: V ${v.f(V_, "V")}, I ${v.f(I, "A")}, R ${v.f(R, "Ω")}, P ${v.f(P, "W")}`}>
      <Wire d="M90 70 V40 H320 V70" live={v.ok} />
      <Wire d="M320 150 V180 H90 V150" />
      <Battery x={90} y={70} len={80} />
      <Resistor x={320} y={70} len={80} v hot={v.ok} />
      <PartLabel x={70} y={104} anchor="end" sym="V" value={v.f(V_, "V")} />
      <PartLabel x={340} y={104} sym="R" value={v.f(R, "Ω")} />
      <Arrow x={205} y={40} dir="right" />
      <Label x={205} y={28} anchor="middle" tone="live" size={13}>{`I = ${v.f(I, "A")}`}</Label>
      <Label x={205} y={204} anchor="middle" tone={id === "power" ? "live" : "part"} size={13}>{`P = ${v.f(P, "W")}`}</Label>
    </Svg>
  );
}

function SeriesChain({ cap, v }: { cap: boolean; v: V }) {
  const items = v.list(cap ? "cs" : "rs");
  const shown = items.slice(0, 6);
  const n = Math.max(shown.length, 1);
  const seg = 300 / n;
  const unit = cap ? "F" : "Ω";
  const total = v.o(cap ? "cs" : "rs");
  return (
    <Svg label={`${items.length} ${cap ? "capacitors" : "resistors"} in series, total ${v.f(total, unit)}`}>
      <Wire d="M30 105 H60 M360 105 H390" />
      <Terminal x={30} y={105} />
      <Terminal x={390} y={105} />
      <Label x={30} y={90} anchor="middle">A</Label>
      <Label x={390} y={90} anchor="middle">B</Label>
      {shown.map((x, k) => (
        <g key={k}>
          {cap ? <Capacitor x={60 + k * seg} y={105} len={seg} /> : <Resistor x={60 + k * seg} y={105} len={seg} />}
          <PartLabel x={60 + k * seg + seg / 2} y={cap ? 62 : 70} anchor="middle" sym={`${cap ? "C" : "R"}${sub(k + 1)}`} value={v.f(x, unit, 3)} />
        </g>
      ))}
      {items.length > shown.length && <Label x={210} y={140} anchor="middle">{`+ ${items.length - shown.length} more in the chain`}</Label>}
      <path d="M60 158 V168 H360 V158" fill="none" stroke={INK.indigo} strokeWidth={1.25} />
      <Label x={210} y={194} anchor="middle" tone="live" size={14}>{`${cap ? "Cs" : "Rs"} = ${v.f(total, unit, 4)}`}</Label>
    </Svg>
  );
}

function ParallelBank({ cap, v }: { cap: boolean; v: V }) {
  const items = v.list(cap ? "cs" : "rs");
  const shown = items.slice(0, 5);
  const n = Math.max(shown.length, 1);
  const ys = shown.map((_, k) => (n === 1 ? 100 : 36 + (k * 128) / (n - 1)));
  const top = ys[0] ?? 100, bot = ys[ys.length - 1] ?? 100;
  const unit = cap ? "F" : "Ω";
  const total = v.o(cap ? "cp" : "rp");
  return (
    <Svg label={`${items.length} ${cap ? "capacitors" : "resistors"} in parallel, total ${v.f(total, unit)}`}>
      <Wire d={`M110 ${top} V${bot} M310 ${top} V${bot} M40 100 H110 M310 100 H380`} />
      <Terminal x={40} y={100} />
      <Terminal x={380} y={100} />
      <Label x={40} y={85} anchor="middle">A</Label>
      <Label x={380} y={85} anchor="middle">B</Label>
      {shown.map((x, k) => (
        <g key={k}>
          <Wire d={`M110 ${ys[k]} H150 M270 ${ys[k]} H310`} />
          {cap ? <Capacitor x={150} y={ys[k]} len={120} /> : <Resistor x={150} y={ys[k]} len={120} />}
          <Dot x={110} y={ys[k]} />
          <Dot x={310} y={ys[k]} />
          <Label x={cap ? 226 : 236} y={ys[k] - (cap ? 4 : 9)} tone="part" size={12}>{`${cap ? "C" : "R"}${sub(k + 1)} ${v.f(x, unit, 3)}`}</Label>
        </g>
      ))}
      {items.length > shown.length && <Label x={210} y={186} anchor="middle">{`+ ${items.length - shown.length} more branches`}</Label>}
      <Label x={210} y={208} anchor="middle" tone="live" size={14}>{`${cap ? "Cp" : "Rp"} = ${v.f(total, unit, 4)}`}</Label>
    </Svg>
  );
}

function Divider({ v }: { v: V }) {
  const rl = v.n("rl");
  const hasLoad = Number.isFinite(rl);
  return (
    <Svg label={`Voltage divider: Vin ${v.f(v.n("vin"), "V")}, R1 ${v.f(v.n("r1"), "Ω")}, R2 ${v.f(v.n("r2"), "Ω")}, Vout ${v.f(v.o("vout"), "V")}`}>
      <Wire d="M60 70 V24 H220 V40" live={v.ok} />
      <Resistor x={220} y={40} len={60} v />
      <Wire d="M220 100 V130" />
      <Resistor x={220} y={130} len={60} v />
      <Wire d="M220 190 V204 H60 V150" />
      <Battery x={60} y={70} len={80} />
      <Ground x={140} y={204} />
      <Dot x={220} y={115} />
      <Wire d="M220 115 H390" live={v.ok} />
      <Terminal x={390} y={115} />
      <g opacity={hasLoad ? 1 : 0.35}>
        <Wire d="M320 115 V130 M320 190 V204 H220" dashed={!hasLoad} />
        <Dot x={320} y={115} />
        <Resistor x={320} y={130} len={60} v />
        <PartLabel x={336} y={156} sym="RL" value={hasLoad ? v.f(rl, "Ω") : "none"} />
      </g>
      <PartLabel x={44} y={104} anchor="end" sym="Vin" value={v.f(v.n("vin"), "V")} />
      <PartLabel x={236} y={64} sym="R₁" value={v.f(v.n("r1"), "Ω")} />
      <PartLabel x={236} y={156} sym="R₂" value={v.f(v.n("r2"), "Ω")} />
      <Label x={390} y={100} anchor="end" size={11}>Vout</Label>
      <Label x={390} y={138} anchor="end" tone="live" size={14}>{v.f(v.o("vout"), "V", 4)}</Label>
    </Svg>
  );
}

function CurrentDivider({ v }: { v: V }) {
  const rs = v.list("rs").slice(0, 4);
  const n = Math.max(rs.length, 2);
  const xs = rs.map((_, k) => 140 + (k * 200) / (n - 1));
  const last = xs[xs.length - 1] ?? 340;
  return (
    <Svg label={`Current divider: ${v.f(v.n("it"), "A")} into ${rs.length} branches`}>
      <Wire d={`M60 65 V36 H${last} M60 155 V192 H${last}`} live={v.ok} />
      <CurrentSource x={60} y={65} len={90} />
      <PartLabel x={42} y={104} anchor="end" sym="It" value={v.f(v.n("it"), "A")} />
      {rs.map((r, k) => (
        <g key={k}>
          <Wire d={`M${xs[k]} 36 V82 M${xs[k]} 142 V192`} />
          {k > 0 && k < rs.length - 1 && <Dot x={xs[k]} y={36} />}
          <Arrow x={xs[k]} y={62} dir="down" />
          <Resistor x={xs[k]} y={82} len={60} v />
          <Label x={xs[k] + 12} y={108} tone="part" size={11}>{`R${sub(k + 1)}`}</Label>
          <Label x={xs[k] + 12} y={122} tone="part" size={11}>{v.f(r, "Ω")}</Label>
          <Label x={xs[k] + 8} y={60} tone="live" size={12}>{v.f(v.o(`i${k + 1}`), "A")}</Label>
        </g>
      ))}
      {v.list("rs").length > 4 && <Label x={380} y={212} anchor="end">{`+ ${v.list("rs").length - 4} more branches`}</Label>}
      <Label x={210} y={212} anchor="middle">{`V = ${v.f(v.o("v"), "V")}`}</Label>
    </Svg>
  );
}

function ledColour(vf: number) {
  if (!Number.isFinite(vf) || vf < 2.05) return "#ff5a52";
  if (vf < 2.15) return "#ffd23f";
  if (vf < 2.6) return "#3ee07a";
  return "#8cc8ff";
}

function LedLoop({ v }: { v: V }) {
  return (
    <Svg label={`LED circuit: ${v.f(v.n("vs"), "V")} supply, ${v.f(v.o("r"), "Ω")} resistor, LED Vf ${v.f(v.n("vf"), "V")}, current ${v.f(v.o("i"), "A")}`}>
      <Wire d="M80 70 V40 H150 M250 40 H340 V68" live={v.ok} />
      <Resistor x={150} y={40} len={100} hot={v.ok} />
      <Led x={340} y={68} len={84} v colour={ledColour(v.n("vf"))} />
      <Wire d="M340 152 V188 H80 V150" />
      <Battery x={80} y={70} len={80} />
      <PartLabel x={62} y={104} anchor="end" sym="Vs" value={v.f(v.n("vs"), "V")} />
      <Label x={200} y={18} anchor="middle" size={11}>R (E12)</Label>
      <Label x={200} y={70} anchor="middle" tone="live" size={14}>{v.f(v.o("r"), "Ω")}</Label>
      <PartLabel x={322} y={100} anchor="end" sym="Vf" value={v.f(v.n("vf"), "V")} />
      <Arrow x={300} y={40} dir="right" />
      <Label x={210} y={210} anchor="middle" tone="live" size={13}>{`I = ${v.f(v.o("i"), "A")} · P_R = ${v.f(v.o("pr"), "W")}`}</Label>
    </Svg>
  );
}

function ColourBody({ v, bands }: { v: V; bands?: ReadonlyArray<BandColour> }) {
  const bs = (bands ?? []).filter((b) => b in COLOURS);
  const nBody = bs.length;
  const pos = nBody === 6 ? [138, 160, 182, 204, 262, 286] : nBody === 5 ? [136, 160, 184, 208, 272] : [142, 168, 194, 220, 272];
  const r = v.o("r");
  const value = Number.isFinite(r) ? r : v.o("encoded");
  return (
    <Svg label={`Resistor with bands ${bs.map((b) => COLOURS[b].name).join(", ")}: ${v.f(value, "Ω")}`}>
      <defs>
        <linearGradient id="tk-body" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#e9dbb9" />
          <stop offset="0.5" stopColor="#c8b38a" />
          <stop offset="1" stopColor="#8f7c5a" />
        </linearGradient>
      </defs>
      <path d="M30 92 H110 M310 92 H390" stroke="#b8bec9" strokeWidth={3} strokeLinecap="round" />
      <rect x={108} y={58} width={204} height={68} rx={26} fill="url(#tk-body)" />
      {bs.map((b, k) =>
        b === "none" ? null : <rect key={k} x={pos[k] - 7} y={58} width={14} height={68} fill={COLOURS[b].hex} stroke={b === "black" ? "#2a2a2a" : "none"} />,
      )}
      <rect x={108} y={58} width={204} height={68} rx={26} fill="none" stroke="rgba(0,0,0,0.35)" />
      <Label x={210} y={164} anchor="middle" tone="live" size={18}>{v.ok ? v.f(value, "Ω", 4) : "—"}</Label>
      <Label x={210} y={190} anchor="middle" size={11}>{bs.map((b) => COLOURS[b].name).join(" · ")}</Label>
    </Svg>
  );
}

// ---------- AC ----------

function TimeConstant({ rl, v }: { rl: boolean; v: V }) {
  const tau = v.o("tau");
  const x0 = 240, x1 = 404, y0 = 180, y1 = 44;
  const pts = Array.from({ length: 81 }, (_, k) => {
    const t = (k / 80) * 5;
    return [x0 + (t / 5) * (x1 - x0), y0 - (1 - Math.exp(-t)) * (y0 - y1)] as const;
  });
  const ty = y0 - (1 - Math.exp(-1)) * (y0 - y1);
  const tx = x0 + (x1 - x0) / 5;
  return (
    <Svg label={`${rl ? "RL" : "RC"} circuit with τ = ${v.f(tau, "s")}; step response plotted over 5τ`}>
      <Wire d="M40 70 V40 H64 M144 40 H176 V68" live={v.ok} />
      <Resistor x={64} y={40} len={80} />
      {rl ? <Inductor x={176} y={68} len={84} v /> : <Capacitor x={176} y={68} len={84} v />}
      <Wire d="M176 152 V186 H40 V150" />
      <Battery x={40} y={70} len={80} />
      <PartLabel x={104} y={64} anchor="middle" sym="R" value={v.f(v.n("r"), "Ω")} />
      <PartLabel x={162} y={196} anchor="end" sym={rl ? "L" : "C"} value={v.f(v.n(rl ? "l" : "c"), rl ? "H" : "F")} />
      <Frame x0={x0} x1={x1} y0={y0} y1={y1} />
      {[1, 2, 3, 4].map((k) => (
        <line key={k} x1={x0 + (k * (x1 - x0)) / 5} x2={x0 + (k * (x1 - x0)) / 5} y1={y1} y2={y0} stroke={INK.grid} strokeDasharray="2 4" />
      ))}
      <line x1={x0} x2={tx} y1={ty} y2={ty} stroke={INK.indigo} strokeDasharray="3 3" />
      <path d={pathOf(pts)} fill="none" stroke={INK.live} strokeWidth={2} />
      <circle cx={tx} cy={ty} r={3.5} fill={INK.live} />
      <Label x={x0} y={y1 - 8} size={11}>{rl ? "i_L(t) / I∞" : "v_C(t) / Vs"}</Label>
      <Label x={x0 - 4} y={ty + 4} anchor="end" size={10}>63%</Label>
      <Label x={tx} y={y0 + 16} anchor="middle" size={11} tone="live">{`τ ${v.f(tau, "s")}`}</Label>
      <Label x={x1} y={y0 + 16} anchor="end" size={11}>5τ</Label>
    </Svg>
  );
}

function Reactance({ ind, v }: { ind: boolean; v: V }) {
  const x = v.o(ind ? "xl" : "xc");
  return (
    <Svg label={`AC source driving ${ind ? "an inductor" : "a capacitor"}: reactance ${v.f(x, "Ω")}`}>
      <Wire d="M90 70 V40 H300 V68" live={v.ok} />
      <AcSource x={90} y={70} len={80} />
      {ind ? <Inductor x={300} y={68} len={84} v hot={v.ok} /> : <Capacitor x={300} y={68} len={84} v hot={v.ok} />}
      <Wire d="M300 152 V180 H90 V150" />
      <PartLabel x={64} y={104} anchor="end" sym="f" value={v.f(v.n("f"), "Hz")} />
      <PartLabel x={322} y={104} sym={ind ? "L" : "C"} value={v.f(v.n(ind ? "l" : "c"), ind ? "H" : "F")} />
      <Label x={195} y={104} anchor="middle" size={11}>{ind ? "XL" : "XC"}</Label>
      <Label x={195} y={126} anchor="middle" tone="live" size={18}>{v.f(x, "Ω", 4)}</Label>
      <Label x={195} y={206} anchor="middle" size={11}>{ind ? "current lags voltage by 90°" : "current leads voltage by 90°"}</Label>
    </Svg>
  );
}

function RlcSchematic({ v, skipZero = false }: { v: V; skipZero?: boolean }) {
  const l = v.n("l"), c = v.n("c");
  const hasL = !skipZero || l > 0, hasC = !skipZero || c > 0;
  return (
    <g>
      <Wire d="M36 70 V40 H52 M172 40 H188 V68" live={v.ok} />
      <Resistor x={52} y={40} len={60} />
      {hasL ? <Inductor x={112} y={40} len={60} /> : <Wire d="M112 40 H172" />}
      {hasC ? <Capacitor x={188} y={68} len={84} v /> : <Wire d="M188 68 V152" />}
      <Wire d="M188 152 V186 H36 V150" />
      <AcSource x={36} y={70} len={80} />
      <PartLabel x={82} y={64} anchor="middle" sym="R" value={v.f(v.n("r"), "Ω")} />
      <PartLabel x={142} y={64} anchor="middle" sym="L" value={hasL ? v.f(l, "H") : "none"} />
      <PartLabel x={176} y={200} anchor="end" sym="C" value={hasC ? v.f(c, "F") : "none"} />
    </g>
  );
}

function Resonance({ v }: { v: V }) {
  const R = v.n("r"), L = v.n("l"), C = v.n("c"), f0 = v.o("f0");
  const x0 = 236, x1 = 404, y0 = 176, y1 = 44;
  const ok = v.ok && f0 > 0;
  const span = 1; // decades each side
  const pts: Array<readonly [number, number]> = [];
  if (ok) {
    const N = 320;
    for (let k = 0; k <= N; k++) {
      const lg = -span + (2 * span * k) / N;
      const f = f0 * 10 ** lg;
      const w = 2 * Math.PI * f;
      const mag = R / Math.hypot(R, w * L - 1 / (w * C));
      pts.push([x0 + ((lg + span) / (2 * span)) * (x1 - x0), y0 - mag * (y0 - y1)]);
    }
  }
  const xh = (f: number) => x0 + ((Math.log10(f / f0) + span) / (2 * span)) * (x1 - x0);
  const yh = y0 - Math.SQRT1_2 * (y0 - y1);
  return (
    <Svg label={`Series RLC: f0 ${v.f(f0, "Hz")}, Q ${v.f(v.o("q"), "")}; current response plotted`}>
      <RlcSchematic v={v} />
      <Frame x0={x0} x1={x1} y0={y0} y1={y1} />
      <line x1={x0} x2={x1} y1={yh} y2={yh} stroke={INK.indigo} strokeDasharray="3 3" />
      {ok && <path d={pathOf(pts)} fill="none" stroke={INK.live} strokeWidth={2} />}
      {ok && (
        <>
          <line x1={(x0 + x1) / 2} x2={(x0 + x1) / 2} y1={y1} y2={y0} stroke={INK.live} strokeDasharray="2 4" />
          {Number.isFinite(v.o("f1")) && xh(v.o("f1")) > x0 && <line x1={xh(v.o("f1"))} x2={xh(v.o("f2"))} y1={yh} y2={yh} stroke={INK.gold} strokeWidth={2} />}
        </>
      )}
      <Label x={x0} y={y1 - 8} size={11}>|I| / I_max</Label>
      <Label x={x1} y={yh - 5} anchor="end" size={10}>−3 dB</Label>
      <Label x={(x0 + x1) / 2} y={y0 + 16} anchor="middle" size={11} tone="live">{`f₀ ${v.f(f0, "Hz")}`}</Label>
      <Label x={x0} y={y0 + 16} size={10}>f₀/10</Label>
      <Label x={x1} y={y0 + 16} anchor="end" size={10}>10f₀</Label>
    </Svg>
  );
}

function ImpedancePhasor({ v }: { v: V }) {
  const R = v.o("re"), X = v.o("im"), ph = v.o("phase");
  const ox = 250, oy = 110;
  const ok = v.ok && Number.isFinite(R) && Number.isFinite(X);
  const s = ok ? Math.min(140 / Math.max(R, 1e-30), 72 / Math.max(Math.abs(X), 1e-30)) : 1;
  const tx = ox + (ok ? R * s : 0), ty = oy - (ok ? X * s : 0);
  const a = Math.atan2(X, R);
  const ar = 34;
  return (
    <Svg label={`Series RLC impedance: |Z| ${v.f(v.o("mag"), "Ω")} at ${v.f(ph, "°")}`}>
      <RlcSchematic v={v} skipZero />
      <line x1={ox - 6} x2={404} y1={oy} y2={oy} stroke={INK.grid} />
      <line x1={ox} x2={ox} y1={30} y2={190} stroke={INK.grid} />
      <Label x={404} y={oy + 16} anchor="end" size={10}>Re</Label>
      <Label x={ox + 6} y={38} size={10}>+jX</Label>
      <Label x={ox + 6} y={190} size={10}>−jX</Label>
      {ok && (
        <>
          <line x1={ox} x2={tx} y1={oy} y2={oy} stroke={INK.indigo} strokeWidth={2.5} />
          <line x1={tx} x2={tx} y1={oy} y2={ty} stroke={INK.gold} strokeWidth={2.5} />
          <line x1={ox} x2={tx} y1={oy} y2={ty} stroke={INK.live} strokeWidth={2.5} />
          <circle cx={tx} cy={ty} r={3.5} fill={INK.live} />
          {Math.abs(a) > 0.02 && (
            <path d={`M${ox + ar} ${oy} A${ar} ${ar} 0 0 ${a > 0 ? 0 : 1} ${ox + ar * Math.cos(a)} ${oy - ar * Math.sin(a)}`} fill="none" stroke={INK.muted} />
          )}
          <Label x={ox + ar + 6} y={oy + (a > 0 ? -6 : 16)} size={11}>{`φ ${v.f(ph, "°")}`}</Label>
          <Label x={(ox + tx) / 2} y={oy + (X >= 0 ? 16 : -8)} anchor="middle" size={10} tone="indigo">R</Label>
          <Label x={Math.min(tx + 6, 380)} y={(oy + ty) / 2 + 4} size={10} tone="gold">X</Label>
        </>
      )}
      <Label x={404} y={212} anchor="end" tone="live" size={13}>{`|Z| = ${v.f(v.o("mag"), "Ω")}`}</Label>
    </Svg>
  );
}

function RcFilter({ high, v }: { high: boolean; v: V }) {
  const fc = v.o("fc"), ft = v.n("f");
  const x0 = 228, x1 = 404, y0 = 176, y1 = 44; // 0 dB at y1, −40 dB at y0
  const dec = 2;
  const ok = v.ok && fc > 0;
  const xOf = (f: number) => x0 + ((Math.log10(f / fc) + dec) / (2 * dec)) * (x1 - x0);
  const yOf = (db: number) => y1 + (clamp(-db, 0, 40) / 40) * (y0 - y1);
  const H = (f: number) => {
    const x = f / fc;
    const m = high ? x / Math.sqrt(1 + x * x) : 1 / Math.sqrt(1 + x * x);
    return 20 * Math.log10(m);
  };
  const pts = ok ? Array.from({ length: 161 }, (_, k) => { const f = fc * 10 ** (-dec + (2 * dec * k) / 160); return [xOf(f), yOf(H(f))] as const; }) : [];
  const tf = ok && ft > 0 ? clamp(ft, fc * 10 ** -dec, fc * 10 ** dec) : Number.NaN;
  return (
    <Svg label={`RC ${high ? "high" : "low"}-pass: fc ${v.f(fc, "Hz")}; gain at ${v.f(ft, "Hz")} is ${v.f(v.o("db"), "dB")}`}>
      <Terminal x={24} y={56} />
      <Label x={24} y={40} anchor="middle" size={11}>Vin</Label>
      {high ? (
        <>
          <Wire d="M24 56 H44 M124 56 H184" live={v.ok} />
          <Capacitor x={44} y={56} len={80} />
          <Wire d="M144 56 V80" />
          <Resistor x={144} y={80} len={70} v />
          <Wire d="M144 150 V160" />
          <PartLabel x={84} y={86} anchor="middle" sym="C" value={v.f(v.n("c"), "F")} />
          <PartLabel x={158} y={110} sym="R" value={v.f(v.n("r"), "Ω")} />
        </>
      ) : (
        <>
          <Wire d="M24 56 H44 M124 56 H184" live={v.ok} />
          <Resistor x={44} y={56} len={80} />
          <Wire d="M144 56 V80" />
          <Capacitor x={144} y={80} len={70} v />
          <Wire d="M144 150 V160" />
          <PartLabel x={84} y={86} anchor="middle" sym="R" value={v.f(v.n("r"), "Ω")} />
          <PartLabel x={160} y={110} sym="C" value={v.f(v.n("c"), "F")} />
        </>
      )}
      <Dot x={144} y={56} />
      <Ground x={144} y={160} />
      <Terminal x={188} y={56} />
      <Label x={188} y={40} anchor="middle" size={11}>Vout</Label>
      <Frame x0={x0} x1={x1} y0={y0} y1={y1} />
      {[-20, -40].map((d) => <line key={d} x1={x0} x2={x1} y1={yOf(d)} y2={yOf(d)} stroke={INK.grid} strokeDasharray="2 4" />)}
      <line x1={x0} x2={x1} y1={yOf(-3.0103)} y2={yOf(-3.0103)} stroke={INK.indigo} strokeDasharray="3 3" />
      {ok && <line x1={xOf(fc)} x2={xOf(fc)} y1={y1} y2={y0} stroke={INK.indigo} strokeDasharray="2 4" />}
      {ok && <path d={pathOf(pts)} fill="none" stroke={INK.live} strokeWidth={2} />}
      {Number.isFinite(tf) && <circle cx={xOf(tf)} cy={yOf(H(tf))} r={4} fill={INK.gold} />}
      <Label x={x0} y={y1 - 8} size={11}>|H| dB</Label>
      <Label x={x0 - 4} y={y1 + 4} anchor="end" size={10}>0</Label>
      <Label x={x0 - 4} y={yOf(-20) + 4} anchor="end" size={10}>−20</Label>
      <Label x={x0 - 4} y={y0 + 4} anchor="end" size={10}>−40</Label>
      <Label x={(x0 + x1) / 2} y={y0 + 16} anchor="middle" size={11} tone="live">{`fc ${v.f(fc, "Hz")}`}</Label>
      <Label x={x0} y={208} size={11} tone="gold">{`● f ${v.f(ft, "Hz")}: ${v.f(v.o("db"), "dB")}, ${v.f(v.o("phase"), "°")}`}</Label>
    </Svg>
  );
}

function Inverting({ v }: { v: V }) {
  return (
    <Svg label={`Inverting amplifier: gain ${v.f(v.o("g"), "")}, Vout ${v.f(v.o("vout"), "V")}`}>
      <Terminal x={30} y={102} />
      <Wire d="M30 102 H70 M170 102 H222" />
      <Resistor x={70} y={102} len={100} />
      <Dot x={190} y={102} />
      <Wire d="M190 102 V44 H206 M296 44 H330 V120" />
      <Resistor x={206} y={44} len={90} />
      <Wire d="M222 138 H200 V156" />
      <Ground x={200} y={156} />
      <OpAmp x={222} y={80} w={78} h={80} />
      <Wire d="M300 120 H392" live={v.ok} />
      <Dot x={330} y={120} />
      <Terminal x={392} y={120} />
      <PartLabel x={120} y={76} anchor="middle" sym="Rin" value={v.f(v.n("rin"), "Ω")} />
      <PartLabel x={251} y={18} anchor="middle" sym="Rf" value={v.f(v.n("rf"), "Ω")} />
      <PartLabel x={30} y={124} anchor="start" sym="Vin" value={v.f(v.n("vin"), "V")} />
      <PartLabel x={392} y={140} anchor="end" sym="Vout" value={v.f(v.o("vout"), "V")} live />
      <Label x={210} y={206} anchor="middle" tone="live" size={13}>{`G = ${v.f(v.o("g"), "", 4)} V/V`}</Label>
      <Label x={404} y={206} anchor="end" size={10}>{`rails ${v.f(v.n("vneg"), "V")} … ${v.f(v.n("vpos"), "V")}`}</Label>
    </Svg>
  );
}

function NonInverting({ v }: { v: V }) {
  return (
    <Svg label={`Non-inverting amplifier: gain ${v.f(v.o("g"), "")}, Vout ${v.f(v.o("vout"), "V")}`}>
      <Terminal x={30} y={78} />
      <Wire d="M30 78 H222" />
      <OpAmp x={222} y={60} w={78} h={76} minusTop={false} />
      <Wire d="M222 114 H190 V168 M190 168 H206 M296 168 H330 V98" />
      <Resistor x={206} y={168} len={90} />
      <Dot x={190} y={168} />
      <Wire d="M190 168 H170" />
      <Resistor x={90} y={168} len={80} />
      <Wire d="M90 168 H76 V176" />
      <Ground x={76} y={176} />
      <Wire d="M300 98 H392" live={v.ok} />
      <Dot x={330} y={98} />
      <Terminal x={392} y={98} />
      <PartLabel x={30} y={50} sym="Vin" value={v.f(v.n("vin"), "V")} />
      <PartLabel x={251} y={192} anchor="middle" sym="Rf" value={v.f(v.n("rf"), "Ω")} />
      <PartLabel x={130} y={192} anchor="middle" sym="Rg" value={v.f(v.n("rg"), "Ω")} />
      <PartLabel x={392} y={118} anchor="end" sym="Vout" value={v.f(v.o("vout"), "V")} live />
      <Label x={392} y={26} anchor="end" tone="live" size={13}>{`G = ${v.f(v.o("g"), "", 4)} V/V`}</Label>
      <Label x={392} y={42} anchor="end" size={10}>{`rails ${v.f(v.n("vneg"), "V")} … ${v.f(v.n("vpos"), "V")}`}</Label>
    </Svg>
  );
}

// ---------- Communications ----------

function Wave({ v }: { v: V }) {
  const x0 = 30, x1 = 390, yc = 118, A = 48;
  const pts = Array.from({ length: 181 }, (_, k) => [x0 + (k / 180) * (x1 - x0), yc - A * Math.sin((k / 180) * 4 * Math.PI)] as const);
  const p1 = x0 + (x1 - x0) / 8, p2 = p1 + (x1 - x0) / 2;
  return (
    <Svg label={`Wave of frequency ${v.f(v.o("f"), "Hz")} and wavelength ${v.f(v.o("lambda"), "m")}`}>
      <line x1={x0} x2={x1} y1={yc} y2={yc} stroke={INK.grid} />
      <path d={pathOf(pts)} fill="none" stroke={INK.live} strokeWidth={2} />
      <path d={`M${p1} 52 V40 H${p2} V52`} fill="none" stroke={INK.gold} strokeWidth={1.25} />
      <Label x={(p1 + p2) / 2} y={32} anchor="middle" tone="gold" size={13}>{`λ = ${v.f(v.o("lambda"), "m", 4)}`}</Label>
      <Label x={x0} y={196} size={12} tone="part">{`f = ${v.f(v.o("f"), "Hz", 4)}`}</Label>
      <Label x={x1} y={196} anchor="end" size={12}>{`v = ${v.f(v.o("v"), "m/s", 4)} (VF ${v.f(v.n("vf"), "", 3)})`}</Label>
      <Label x={x0} y={214} size={10}>{`λ/2 ${v.f(v.o("half"), "m")} · λ/4 ${v.f(v.o("quarter"), "m")}`}</Label>
    </Svg>
  );
}

function Decibel({ v }: { v: V }) {
  const db = v.o("db");
  const x0 = 40, x1 = 380, yR = 182;
  const xOf = (d: number) => x0 + ((clamp(d, -60, 60) + 60) / 120) * (x1 - x0);
  return (
    <Svg label={`${v.f(db, "dB")}: power ratio ${v.f(v.o("pr"), "")}, voltage ratio ${v.f(v.o("vr"), "")}`}>
      <Wire d="M30 70 H140 M280 70 H390" live={v.ok} />
      <Arrow x={130} y={70} dir="right" />
      <Arrow x={382} y={70} dir="right" />
      <rect x={140} y={40} width={140} height={60} rx={10} fill={INK.bg} stroke={INK.part} strokeWidth={1.5} />
      <Label x={210} y={66} anchor="middle" size={11}>G</Label>
      <Label x={210} y={86} anchor="middle" tone="live" size={16}>{v.f(db, "dB", 4)}</Label>
      <PartLabel x={30} y={42} sym="in" value="P₁, V₁" />
      <PartLabel x={390} y={42} anchor="end" sym="out" value="P₂, V₂" />
      <Label x={210} y={128} anchor="middle" tone="part" size={12}>{`P₂/P₁ = ${v.f(v.o("pr"), "", 4)}   V₂/V₁ = ${v.f(v.o("vr"), "", 4)}`}</Label>
      <line x1={x0} x2={x1} y1={yR} y2={yR} stroke={INK.wire} strokeWidth={1.5} />
      {[-60, -40, -20, 0, 20, 40, 60].map((d) => (
        <g key={d}>
          <line x1={xOf(d)} x2={xOf(d)} y1={yR - 5} y2={yR + 5} stroke={INK.wire} />
          <Label x={xOf(d)} y={yR + 20} anchor="middle" size={10}>{d}</Label>
        </g>
      ))}
      {Number.isFinite(db) && <path d={`M${xOf(db)} ${yR - 6} l-6 -10 h12 z`} fill={INK.live} />}
      <Label x={x0} y={yR - 22} size={10}>dB</Label>
    </Svg>
  );
}

function DbmRuler({ v }: { v: V }) {
  const dbm = v.o("dbm");
  const x0 = 34, x1 = 386, y = 120;
  const xOf = (d: number) => x0 + ((clamp(d, -90, 60) + 90) / 150) * (x1 - x0);
  const ticks: Array<[number, string]> = [[-90, "1 pW"], [-60, "1 nW"], [-30, "1 µW"], [0, "1 mW"], [30, "1 W"], [60, "1 kW"]];
  return (
    <Svg label={`${v.f(dbm, "dBm")} equals ${v.f(v.o("w"), "W")}`}>
      <rect x={x0} y={y - 6} width={x1 - x0} height={12} rx={6} fill="url(#tk-dbm)" opacity={0.5} />
      <defs>
        <linearGradient id="tk-dbm" x1="0" x2="1">
          <stop offset="0" stopColor={INK.indigo} stopOpacity={0.2} />
          <stop offset="1" stopColor={INK.live} stopOpacity={0.8} />
        </linearGradient>
      </defs>
      {ticks.map(([d, w]) => (
        <g key={d}>
          <line x1={xOf(d)} x2={xOf(d)} y1={y - 12} y2={y + 12} stroke={INK.wire} strokeWidth={1.5} />
          <Label x={xOf(d)} y={y + 30} anchor="middle" size={10}>{`${d} dBm`}</Label>
          <Label x={xOf(d)} y={y + 46} anchor="middle" size={10} tone="part">{w}</Label>
        </g>
      ))}
      {Number.isFinite(dbm) && (
        <g>
          <path d={`M${xOf(dbm)} ${y - 10} l-7 -12 h14 z`} fill={INK.live} />
          <Label x={clamp(xOf(dbm), 70, 350)} y={y - 34} anchor="middle" tone="live" size={14}>{`${v.f(dbm, "dBm", 4)} = ${v.f(v.o("w"), "W", 4)}`}</Label>
        </g>
      )}
      {Number.isFinite(dbm) && (dbm < -90 || dbm > 60) && <Label x={210} y={206} anchor="middle" size={10}>off the drawn scale</Label>}
    </Svg>
  );
}

function Antenna({ x, y }: { x: number; y: number }) {
  return <path d={`M${x} ${y} V${y - 62} M${x - 14} ${y - 80} L${x} ${y - 62} L${x + 14} ${y - 80}`} fill="none" stroke={INK.part} strokeWidth={2} strokeLinejoin="round" />;
}

function RadioLink({ v }: { v: V }) {
  const pr = v.o("pr");
  return (
    <Svg label={`Radio link over ${v.f(v.n("d"), "m")} at ${v.f(v.n("f"), "Hz")}: path loss ${v.f(v.o("fspl"), "dB")}`}>
      <Antenna x={60} y={160} />
      <Antenna x={360} y={160} />
      {[30, 54, 78].map((r) => (
        <path key={r} d={`M${60 + r * 0.7} ${98 - r * 0.7} A${r} ${r} 0 0 1 ${60 + r * 0.7} ${98 + r * 0.7}`} fill="none" stroke={INK.live} strokeOpacity={0.9 - r / 120} strokeWidth={1.5} />
      ))}
      <path d="M78 98 H342" stroke={INK.live} strokeDasharray="2 6" strokeWidth={1.5} />
      <path d="M90 186 H330" stroke={INK.wire} strokeWidth={1.25} />
      <Arrow x={96} y={186} dir="left" colour={INK.muted} />
      <Arrow x={324} y={186} dir="right" colour={INK.muted} />
      <Label x={210} y={204} anchor="middle" tone="part" size={12}>{`d = ${v.f(v.n("d"), "m")} · f = ${v.f(v.n("f"), "Hz")}`}</Label>
      <Label x={210} y={84} anchor="middle" size={11}>FSPL</Label>
      <Label x={210} y={126} anchor="middle" tone="live" size={18}>{v.f(v.o("fspl"), "dB", 4)}</Label>
      <PartLabel x={30} y={176} sym={Number.isFinite(v.n("pt")) ? `Tx ${v.f(v.n("pt"), "dBm")}` : "Tx"} value={v.f(v.n("gt"), "dBi")} />
      <PartLabel x={390} y={176} anchor="end" sym={Number.isFinite(pr) ? `Rx ${v.f(pr, "dBm")}` : "Rx"} value={v.f(v.n("gr"), "dBi")} live={Number.isFinite(pr)} />
    </Svg>
  );
}

function Capacity({ v }: { v: V }) {
  const snrDb = v.o("snrdb");
  const x0 = 48, x1 = 404, y0 = 176, y1 = 32;
  const dbMin = -10, dbMax = 40, effMax = Math.log2(1 + 10 ** (dbMax / 10));
  const xOf = (d: number) => x0 + ((clamp(d, dbMin, dbMax) - dbMin) / (dbMax - dbMin)) * (x1 - x0);
  const yOf = (e: number) => y0 - (e / effMax) * (y0 - y1);
  const pts = Array.from({ length: 101 }, (_, k) => { const d = dbMin + (k / 100) * (dbMax - dbMin); return [xOf(d), yOf(Math.log2(1 + 10 ** (d / 10)))] as const; });
  const on = Number.isFinite(snrDb);
  const mx = on ? xOf(snrDb) : 0, my = on ? yOf(Math.log2(1 + 10 ** (clamp(snrDb, dbMin, dbMax) / 10))) : 0;
  return (
    <Svg label={`Capacity ${v.f(v.o("c"), "bit/s")} at SNR ${v.f(snrDb, "dB")}`}>
      <Frame x0={x0} x1={x1} y0={y0} y1={y1} />
      {[0, 10, 20, 30].map((d) => <line key={d} x1={xOf(d)} x2={xOf(d)} y1={y1} y2={y0} stroke={INK.grid} strokeDasharray="2 4" />)}
      <path d={pathOf(pts)} fill="none" stroke={INK.live} strokeWidth={2} />
      {on && <path d={`M${mx} ${y0} V${my} H${x0}`} fill="none" stroke={INK.gold} strokeDasharray="3 3" />}
      {on && <circle cx={mx} cy={my} r={4} fill={INK.gold} />}
      {[-10, 0, 10, 20, 30, 40].map((d) => <Label key={d} x={xOf(d)} y={y0 + 16} anchor="middle" size={10}>{d}</Label>)}
      <Label x={x1} y={y0 + 32} anchor="end" size={10}>SNR (dB)</Label>
      <Label x={x0} y={y1 - 10} size={10}>bit/s/Hz</Label>
      <Label x={x0 - 6} y={yOf(10) + 4} anchor="end" size={10}>10</Label>
      <Label x={x0 - 6} y={y0 + 4} anchor="end" size={10}>0</Label>
      <Label x={x0 + 12} y={y1 + 20} tone="live" size={14}>{`C = ${v.f(v.o("c"), "bit/s", 4)}`}</Label>
      <Label x={x0 + 12} y={y1 + 38} size={11} tone="part">{`B = ${v.f(v.n("b"), "Hz")} · ${v.f(v.o("eff"), "bit/s/Hz")}`}</Label>
    </Svg>
  );
}

function Sampling({ v }: { v: V }) {
  const fmax = v.n("fmax");
  const fsIn = v.n("fs");
  const fs = Number.isFinite(fsIn) && fsIn > 0 ? fsIn : 2.5 * fmax;
  const alias = Number.isFinite(fsIn) ? v.o("alias") : Number.NaN;
  const aliased = Number.isFinite(alias) && fs < 2 * fmax && Math.abs(alias - fmax) > fmax * 1e-6;
  const x0 = 24, x1 = 404, yc = 104, A = 56;
  const ok = v.ok && fmax > 0;
  const periods = aliased && alias > 0 ? Math.min(Math.max(3, 1.2 * (fmax / alias)), 12) : 3;
  const T = periods / fmax;
  const xt = (t: number) => x0 + (t / T) * (x1 - x0);
  const sig = ok ? Array.from({ length: 481 }, (_, k) => { const t = (k / 480) * T; return [xt(t), yc - A * Math.cos(2 * Math.PI * fmax * t)] as const; }) : [];
  const ali = ok && aliased ? Array.from({ length: 241 }, (_, k) => { const t = (k / 240) * T; return [xt(t), yc - A * Math.cos(2 * Math.PI * alias * t)] as const; }) : [];
  const nS = ok ? Math.min(Math.floor(T * fs), 80) : 0;
  return (
    <Svg label={`Sampling a ${v.f(fmax, "Hz")} tone at ${v.f(fs, "Hz")}${aliased ? `: it aliases to ${v.f(alias, "Hz")}` : ""}`}>
      <line x1={x0} x2={x1} y1={yc} y2={yc} stroke={INK.grid} />
      {ok && <path d={pathOf(sig)} fill="none" stroke={INK.live} strokeWidth={1.75} strokeOpacity={0.85} />}
      {ok && aliased && <path d={pathOf(ali)} fill="none" stroke={INK.gold} strokeWidth={2} strokeDasharray="5 4" />}
      {Array.from({ length: nS + 1 }, (_, k) => {
        const t = k / fs;
        const y = yc - A * Math.cos(2 * Math.PI * fmax * t);
        return (
          <g key={k}>
            <line x1={xt(t)} x2={xt(t)} y1={yc} y2={y} stroke={INK.part} strokeOpacity={0.35} />
            <circle cx={xt(t)} cy={y} r={3.5} fill={INK.part} />
          </g>
        );
      })}
      <Label x={x0} y={186} tone="live" size={12}>{`f_max ${v.f(fmax, "Hz")}`}</Label>
      <Label x={x0} y={204} tone="part" size={12}>{`fs ${v.f(fs, "Hz")}${Number.isFinite(fsIn) ? "" : " (illustrated at 2.5 × f_max)"}`}</Label>
      <Label x={x1} y={186} anchor="end" tone={aliased ? "gold" : "muted"} size={12}>{aliased ? `aliases to ${v.f(alias, "Hz")}` : "no aliasing"}</Label>
      <Label x={x1} y={204} anchor="end" size={11}>{`need fs > ${v.f(v.o("fsmin"), "Hz")}`}</Label>
    </Svg>
  );
}
