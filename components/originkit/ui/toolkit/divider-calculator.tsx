"use client";

import { useId, useState } from "react";
import { Battery, Caption, Field, Formula, INK, Part, Readout, Screen, svgText, useHotPart, type PartInfo } from "@/components/originkit/ui/toolkit/parts";
import { divider, fmt, parseValue, si } from "@/components/originkit/ui/toolkit/units";
import { flowDuration } from "@/components/originkit/ui/toolkit/ohm-calculator";

// Voltage divider: Vout = Vin·R2/(R1+R2); with a load RL, R2' = R2‖RL replaces R2.

const HALO = { className: "tk-halo", fill: "rgba(34,211,238,0.06)", stroke: "rgba(34,211,238,0.5)", rx: 8 } as const;

// Geometry (viewBox 400 × 300).
const TOP = 40;
const GND = 262;
const NODE = 150;
const BAR = { x: 116, y: TOP, w: 12, h: GND - TOP };

function resistorError(name: string, r: number) {
  if (!Number.isFinite(r)) return `Enter ${name} as a number, for example 10k or 4700.`;
  if (r <= 0) return `${name} must be greater than 0 Ω.`;
  return "";
}

export default function DividerCalculator() {
  const id = useId();
  const [vals, setVals] = useState({ vin: "12", r1: "10k", r2: "4.7k", rl: "" });
  const [hot, setHot] = useHotPart();
  const set = (k: keyof typeof vals) => (x: string) => setVals((s) => ({ ...s, [k]: x }));

  const vin = parseValue(vals.vin);
  const r1 = parseValue(vals.r1, true);
  const r2 = parseValue(vals.r2, true);
  const loadBlank = vals.rl.trim() === "";
  const rl = loadBlank ? NaN : parseValue(vals.rl, true);

  const errVin = !Number.isFinite(vin) ? "Enter the input voltage as a number, for example 12." : "";
  const errR1 = resistorError("R1", r1);
  const errR2 = resistorError("R2", r2);
  const errRl = loadBlank
    ? ""
    : !Number.isFinite(rl)
      ? "Enter the load as a number, or leave it blank for no load."
      : rl <= 0
        ? "The load must be greater than 0 Ω. Leave it blank for no load."
        : "";
  const ok = !errVin && !errR1 && !errR2 && !errRl;
  const loaded = ok && !loadBlank;
  const res = ok ? divider(vin, r1, r2, loaded ? rl : undefined) : null;

  const t = (v: number, u: string) => (Number.isFinite(v) ? fmt(v, u, { trim: true }) : `— ${u}`);
  const vinTxt = t(vin, "V");
  const r1Txt = !errR1 ? t(r1, "Ω") : "— Ω";
  const r2Txt = !errR2 ? t(r2, "Ω") : "— Ω";
  const rlTxt = loaded ? t(rl, "Ω") : "open";
  const voutTxt = res ? fmt(res.vout, "V") : "—";
  const r2eTxt = res ? fmt(res.r2eff, "Ω") : "—";
  const iTxt = res ? fmt(res.i, "A") : "—";
  const pTxt = res ? fmt(res.p, "W") : "—";
  const pct = res ? `${(res.ratio * 100).toPrecision(3)} %` : "—";
  const ratio = res ? Math.min(Math.max(res.ratio, 0), 1) : 0;

  const info: Record<string, PartInfo> = {
    source: { name: `Source · ${vinTxt}`, text: res ? `Drives the chain, which draws ${iTxt} and ${pTxt} from it.` : "Drives the divider chain." },
    r1: { name: `R1 · ${r1Txt}`, text: res ? `Upper leg. It drops Vin − Vout = ${fmt(vin - res.vout, "V")}.` : "Upper leg: drops the difference between Vin and Vout." },
    r2: {
      name: `R2 · ${r2Txt}`,
      text: loaded && res ? `Lower leg. With the load in parallel it behaves as ${r2eTxt}, and Vout appears across it.` : "Lower leg. Vout appears across it.",
    },
    rl: loaded
      ? { name: `Load · ${rlTxt}`, text: `In parallel with R2, so the lower leg becomes ${r2eTxt} and Vout falls to ${voutTxt}.` }
      : { name: "Load · none", text: "Drawn dashed: no load connected. Enter RL to see how a load pulls Vout down." },
    meter: { name: `Voltmeter · ${voutTxt}`, text: "Reads Vout at the node between R1 and R2. An ideal meter draws no current." },
    bar: { name: `Potential · ${pct} of Vin`, text: "Where Vout sits between the supply (top) and ground (bottom): R2′ / (R1 + R2′)." },
  };

  const rlStroke = loaded ? INK.part : INK.muted;

  return (
    <div className="flex flex-col gap-[var(--space-5)]">
      <div className="grid gap-[var(--space-5)] md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Screen
          title={loaded ? "Loaded divider · schematic" : "Unloaded divider · schematic"}
          readout={res ? `VOUT ${voutTxt}` : "NO READING"}
          caption={<Caption info={hot ? info[hot] : null} idle="Hover or focus a part, or the potential bar, to see its role." />}
        >
          <svg viewBox="0 0 400 300" className="block h-auto w-full" role="group" aria-label={`Divider: ${vinTxt} across ${r1Txt} over ${r2Txt}, load ${rlTxt}, Vout ${voutTxt}`}>
            {/* wires */}
            <path d={`M40 ${TOP} H170 V${GND} M40 ${TOP} V${GND} H366 M170 ${NODE} H366 V${GND}`} fill="none" stroke={INK.wire} strokeWidth={2} />
            {/* RL's leads: dashed while no load is connected */}
            <path
              d={`M270 ${NODE} V176 M270 232 V${GND}`}
              fill="none"
              stroke={loaded ? INK.wire : "rgba(154,164,182,0.45)"}
              strokeWidth={2}
              strokeDasharray={loaded ? undefined : "4 4"}
            />
            {res && res.i !== 0 && (
              <path
                d={`M40 145 V${TOP} H170 V${GND} H40 V157`}
                fill="none"
                stroke={INK.live}
                strokeWidth={2}
                strokeDasharray="3 13"
                strokeLinecap="round"
                className="tk-flow"
                style={{ ["--tk-dur" as string]: flowDuration(res.i * 10), animationDirection: res.i < 0 ? "reverse" : "normal", opacity: 0.75 }}
              />
            )}
            {/* ground symbol */}
            <g stroke={INK.muted} strokeWidth={2}>
              <line x1={170} x2={170} y1={GND} y2={GND + 8} />
              <line x1={156} x2={184} y1={GND + 8} y2={GND + 8} />
              <line x1={162} x2={178} y1={GND + 14} y2={GND + 14} />
              <line x1={167} x2={173} y1={GND + 20} y2={GND + 20} />
            </g>
            {/* Vout node */}
            <circle cx={170} cy={NODE} r={4} fill={INK.live} />
            <text x={180} y={NODE - 8} style={{ ...svgText, fontSize: 12 }} fill={INK.live}>Vout</text>

            <Part id="source" hot={hot} setHot={setHot} info={info.source}>
              <rect {...HALO} x={14} y={118} width={92} height={62} />
              <Battery x={40} y={151} />
              <text x={64} y={146} style={{ ...svgText, fontSize: 12 }}>Vin</text>
              <text x={64} y={164} style={{ ...svgText, fontSize: 14 }} fill={INK.part}>{vinTxt}</text>
            </Part>

            <Part id="bar" hot={hot} setHot={setHot} info={info.bar}>
              <rect {...HALO} x={BAR.x - 8} y={BAR.y - 8} width={BAR.w + 16} height={BAR.h + 16} />
              <rect x={BAR.x} y={BAR.y} width={BAR.w} height={BAR.h} rx={3} fill="#0a1222" stroke={INK.wire} />
              <rect
                x={BAR.x + 2}
                y={BAR.y + 2}
                width={BAR.w - 4}
                height={BAR.h - 4}
                rx={2}
                fill="url(#tk-div-bar)"
                className="tk-bar"
                style={{ transform: `scaleY(${ratio})` }}
              />
              <g className="tk-bar" style={{ transform: `translateY(${-(BAR.h - 4) * ratio}px)`, transformOrigin: "0 0" }}>
                <line x1={BAR.x - 5} x2={BAR.x + BAR.w + 5} y1={GND - 2} y2={GND - 2} stroke={INK.live} strokeWidth={2} />
              </g>
            </Part>

            <Part id="r1" hot={hot} setHot={setHot} info={info.r1}>
              <rect {...HALO} x={150} y={56} width={100} height={68} />
              <rect x={159} y={62} width={22} height={56} rx={3} fill={INK.ground} stroke={INK.part} strokeWidth={2} />
              <text x={190} y={84} style={{ ...svgText, fontSize: 12 }}>R1</text>
              <text x={190} y={102} style={{ ...svgText, fontSize: 14 }} fill={INK.part}>{r1Txt}</text>
            </Part>

            <Part id="r2" hot={hot} setHot={setHot} info={info.r2}>
              <rect {...HALO} x={150} y={170} width={100} height={68} />
              <rect x={159} y={176} width={22} height={56} rx={3} fill={INK.ground} stroke={INK.part} strokeWidth={2} />
              <text x={190} y={198} style={{ ...svgText, fontSize: 12 }}>R2</text>
              <text x={190} y={216} style={{ ...svgText, fontSize: 14 }} fill={INK.part}>{r2Txt}</text>
            </Part>

            <Part id="rl" hot={hot} setHot={setHot} info={info.rl}>
              <rect {...HALO} x={254} y={170} width={86} height={68} />
              <rect x={259} y={176} width={22} height={56} rx={3} fill={INK.ground} stroke={rlStroke} strokeWidth={2} strokeDasharray={loaded ? undefined : "4 4"} />
              <text x={288} y={198} style={{ ...svgText, fontSize: 12 }}>RL</text>
              <text x={288} y={216} style={{ ...svgText, fontSize: 14 }} fill={loaded ? INK.part : INK.muted}>{rlTxt}</text>
            </Part>

            <Part id="meter" hot={hot} setHot={setHot} info={info.meter}>
              <rect {...HALO} x={326} y={114} width={70} height={116} />
              <circle cx={366} cy={206} r={16} fill={INK.ground} stroke={INK.part} strokeWidth={2} />
              <text x={366} y={211} textAnchor="middle" style={{ ...svgText, fontSize: 14 }} fill={INK.part}>V</text>
              <text x={392} y={138} textAnchor="end" style={{ ...svgText, fontSize: 14 }} fill={res ? INK.live : INK.muted}>{voutTxt}</text>
            </Part>

            <defs>
              <linearGradient id="tk-div-bar" x1="0" x2="0" y1="1" y2="0">
                <stop offset="0" stopColor={INK.indigo} stopOpacity={0.9} />
                <stop offset="1" stopColor={INK.live} stopOpacity={0.9} />
              </linearGradient>
            </defs>
          </svg>
        </Screen>

        <div className="grid min-w-0 content-start gap-[var(--space-4)] sm:grid-cols-2 md:grid-cols-1">
          <Field id={`${id}-vin`} label="Input · Vin" unit="V" value={vals.vin} onChange={set("vin")} error={errVin} />
          <Field id={`${id}-r1`} label="Upper · R1" unit="Ω" value={vals.r1} onChange={set("r1")} error={errR1} />
          <Field id={`${id}-r2`} label="Lower · R2" unit="Ω" value={vals.r2} onChange={set("r2")} error={errR2} />
          <Field id={`${id}-rl`} label="Load · RL (optional)" unit="Ω" value={vals.rl} onChange={set("rl")} error={errRl} hint="Blank means no load. Accepts k and M." />
        </div>
      </div>

      <dl aria-live="polite" className="m-0 grid gap-[var(--space-3)] sm:grid-cols-2">
        <Readout label="Output · Vout" out={res ? si(res.vout, "V") : null} primary note={res ? (loaded ? `Loaded by ${rlTxt}` : "No load") : undefined} />
        <Readout label="Ratio · Vout / Vin" out={res ? { value: res.ratio.toPrecision(3), unit: "" } : null} primary note={res ? `${pct} of the supply` : undefined} />
        <Readout label="Divider current · I" out={res ? si(res.i, "A") : null} />
        <Readout label="Total power · P" out={res ? si(res.p, "W") : null} />
      </dl>

      <Formula
        lines={[
          ...(loaded
            ? [{ general: "R2′ = R2 × RL / (R2 + RL)", worked: res ? `R2′ = ${r2Txt} × ${rlTxt} / (${r2Txt} + ${rlTxt}) = ${r2eTxt}` : null }]
            : []),
          {
            general: loaded ? "Vout = Vin × R2′ / (R1 + R2′)" : "Vout = Vin × R2 / (R1 + R2)",
            worked: res ? `Vout = ${vinTxt} × ${loaded ? r2eTxt : r2Txt} / (${r1Txt} + ${loaded ? r2eTxt : r2Txt}) = ${voutTxt}` : null,
          },
          {
            general: loaded ? "I = Vin / (R1 + R2′) · P = Vin × I" : "I = Vin / (R1 + R2) · P = Vin × I",
            worked: res ? `I = ${vinTxt} / ${fmt(r1 + res.r2eff, "Ω")} = ${iTxt} · P = ${vinTxt} × ${iTxt} ≈ ${pTxt}` : null,
          },
        ]}
      />
    </div>
  );
}
