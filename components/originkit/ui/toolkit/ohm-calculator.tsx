"use client";

import { useId, useState } from "react";
import { Arrow, Battery, Caption, Field, Formula, INK, Part, Readout, Screen, svgText, useHotPart, type PartInfo } from "@/components/originkit/ui/toolkit/parts";
import { fmt, ohm, parseValue, si } from "@/components/originkit/ui/toolkit/units";

// Ohm's law: I = V / R, P = V × I, with R > 0.

/** Dash speed follows the current: about 1.6 s a lap at 20 mA, quicker for more, slower for less. */
export function flowDuration(i: number) {
  const a = Math.abs(i);
  if (!(a > 0)) return "0s";
  return `${Math.min(3, Math.max(0.6, 1.6 * Math.pow(0.02 / a, 0.3))).toFixed(2)}s`;
}

export default function OhmCalculator() {
  const id = useId();
  const [vals, setVals] = useState({ v: "5", r: "220" });
  const [hot, setHot] = useHotPart();

  const v = parseValue(vals.v);
  const r = parseValue(vals.r, true);
  const errV = !Number.isFinite(v) ? "Enter the voltage as a number, for example 5." : "";
  const errR = !Number.isFinite(r)
    ? "Enter the resistance as a number, for example 220 or 4.7k."
    : r <= 0
      ? "Resistance must be greater than 0 Ω, otherwise the current is unbounded."
      : "";
  const ok = !errV && !errR;
  const res = ok ? ohm(v, r) : null;

  const vTxt = Number.isFinite(v) ? fmt(v, "V", { trim: true }) : "— V";
  const rTxt = Number.isFinite(r) && r > 0 ? fmt(r, "Ω", { trim: true }) : "— Ω";
  const iTxt = res ? fmt(res.i, "A") : "—";
  const pTxt = res ? fmt(res.p, "W") : "—";

  const info: Record<string, PartInfo> = {
    source: { name: `Source · ${vTxt}`, text: "Pushes charge around the loop. All of its voltage drops across the resistor." },
    resistor: { name: `Resistor · ${rTxt}`, text: res ? `Limits the current and turns ${pTxt} into heat (P = V × I).` : "Limits the current and turns power into heat." },
    meter: { name: `Ammeter · ${iTxt}`, text: "Reads the loop current, I = V / R. The same current flows through every part of a series loop." },
  };

  const heat = res ? Math.min(Math.abs(res.p) / 0.5, 1) * 0.45 : 0;

  return (
    <div className="flex flex-col gap-[var(--space-5)]">
      <div className="grid gap-[var(--space-5)] md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Screen
          title="Series loop · schematic"
          readout={res ? `I ${iTxt}` : "NO READING"}
          caption={<Caption info={hot ? info[hot] : null} idle="Hover or focus a part of the circuit to see what it does." />}
        >
          <svg viewBox="0 0 400 230" className="block h-auto w-full" role="group" aria-label={`Circuit: a ${vTxt} source driving ${rTxt}, current ${iTxt}`}>
            {/* wires */}
            <path d="M60 115 V56 H340 V186 H60 V127" fill="none" stroke={INK.wire} strokeWidth={2} />
            {res && res.i !== 0 && (
              <path
                d="M60 115 V56 H340 V186 H60 V127"
                fill="none"
                stroke={INK.live}
                strokeWidth={2}
                strokeDasharray="3 13"
                strokeLinecap="round"
                className="tk-flow"
                style={{ ["--tk-dur" as string]: flowDuration(res.i), animationDirection: res.i < 0 ? "reverse" : "normal", opacity: 0.85 }}
              />
            )}
            <g className="tk-fade" style={{ opacity: res ? 1 : 0 }}>
              <Arrow x={110} y={56} dir={res && res.i < 0 ? "left" : "right"} />
              <Arrow x={200} y={186} dir={res && res.i < 0 ? "right" : "left"} />
              <text x={110} y={44} textAnchor="middle" style={{ ...svgText, fontSize: 13 }} fill={INK.live}>I</text>
            </g>

            <Part id="source" hot={hot} setHot={setHot} info={info.source}>
              <rect className="tk-halo" x={30} y={93} width={100} height={56} rx={8} fill="rgba(34,211,238,0.06)" stroke="rgba(34,211,238,0.5)" />
              <rect x={36} y={110} width={48} height={22} fill={INK.ground} />
              <Battery x={60} y={121} />
              <text x={88} y={119} style={{ ...svgText, fontSize: 12 }}>V</text>
              <text x={88} y={136} style={{ ...svgText, fontSize: 15 }} fill={INK.part}>{vTxt}</text>
            </Part>

            <Part id="resistor" hot={hot} setHot={setHot} info={info.resistor}>
              <rect className="tk-halo" x={152} y={18} width={96} height={60} rx={8} fill="rgba(34,211,238,0.06)" stroke="rgba(34,211,238,0.5)" />
              <rect x={164} y={45} width={72} height={22} rx={3} fill={INK.ground} stroke={INK.part} strokeWidth={2} />
              <rect x={166} y={47} width={68} height={18} rx={2} fill={INK.gold} className="tk-fade" style={{ opacity: heat }} />
              <text x={200} y={36} textAnchor="middle" style={{ ...svgText, fontSize: 15 }} fill={INK.part}>{rTxt}</text>
            </Part>

            <Part id="meter" hot={hot} setHot={setHot} info={info.meter}>
              <rect className="tk-halo" x={236} y={93} width={130} height={56} rx={8} fill="rgba(34,211,238,0.06)" stroke="rgba(34,211,238,0.5)" />
              <circle cx={340} cy={121} r={18} fill={INK.ground} stroke={INK.part} strokeWidth={2} />
              <text x={340} y={126} textAnchor="middle" style={{ ...svgText, fontSize: 14 }} fill={INK.part}>A</text>
              <text x={312} y={126} textAnchor="end" style={{ ...svgText, fontSize: 15 }} fill={res ? INK.live : INK.muted}>{iTxt}</text>
            </Part>
          </svg>
        </Screen>

        <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
          <Field id={`${id}-v`} label="Voltage · V" unit="V" value={vals.v} onChange={(x) => setVals((s) => ({ ...s, v: x }))} error={errV} />
          <Field
            id={`${id}-r`}
            label="Resistance · R"
            unit="Ω"
            value={vals.r}
            onChange={(x) => setVals((s) => ({ ...s, r: x }))}
            error={errR}
            hint="Accepts k and M, e.g. 4.7k"
          />
        </div>
      </div>

      <dl aria-live="polite" className="m-0 grid gap-[var(--space-3)] sm:grid-cols-2">
        <Readout label="Current · I" out={res ? si(res.i, "A") : null} primary />
        <Readout label="Power · P" out={res ? si(res.p, "W") : null} primary />
      </dl>

      <Formula
        lines={[
          { general: "I = V / R", worked: res ? `I = ${vTxt} / ${rTxt} = ${iTxt}` : null },
          { general: "P = V × I", worked: res ? `P = ${vTxt} × ${iTxt} ≈ ${pTxt}` : null },
        ]}
      />
    </div>
  );
}
