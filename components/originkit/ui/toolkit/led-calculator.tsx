"use client";

import { useId, useState } from "react";
import { Arrow, Battery, Caption, Field, Formula, INK, Part, Readout, Screen, svgText, useHotPart, type PartInfo } from "@/components/originkit/ui/toolkit/parts";
import { colourBands, fmt, ledResistor, parseValue, ratingLabel, si } from "@/components/originkit/ui/toolkit/units";
import { flowDuration } from "@/components/originkit/ui/toolkit/ohm-calculator";

// LED series resistor: R = (Vs − Vf) / If, rounded up to E12, then the real current, power and rating.

const PRESETS = [
  { name: "Red", vf: 2.0, color: "#ff5a52" },
  { name: "Yellow", vf: 2.1, color: "#ffd23f" },
  { name: "Green", vf: 2.2, color: "#3ee07a" },
  { name: "Blue/White", vf: 3.0, color: "#8cc8ff" },
] as const;

function ledColour(vf: number) {
  if (!Number.isFinite(vf) || vf < 2.05) return PRESETS[0].color;
  if (vf < 2.15) return PRESETS[1].color;
  if (vf < 2.6) return PRESETS[2].color;
  return PRESETS[3].color;
}

const HALO = { className: "tk-halo", fill: "rgba(34,211,238,0.06)", stroke: "rgba(34,211,238,0.5)", rx: 8 } as const;
const BODY = "#c8b38a";

export default function LedCalculator() {
  const id = useId();
  const gid = `tk-led-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [vals, setVals] = useState({ vs: "5", vf: "2.0", ifm: "20" });
  const [hot, setHot] = useHotPart();
  const set = (k: keyof typeof vals) => (x: string) => setVals((s) => ({ ...s, [k]: x }));

  const vs = parseValue(vals.vs);
  const vf = parseValue(vals.vf);
  const ifm = parseValue(vals.ifm);

  const errVf = !Number.isFinite(vf) ? "Enter the LED's forward voltage as a number, for example 2.0." : vf <= 0 ? "Forward voltage must be greater than 0 V." : "";
  const errIf = !Number.isFinite(ifm)
    ? "Enter the current in milliamps, for example 20."
    : ifm <= 0
      ? "Current must be greater than 0 mA."
      : ifm > 1000
        ? "Keep the current at or below 1000 mA. Indicator LEDs usually want 2 to 20 mA."
        : "";
  const errVs = !Number.isFinite(vs)
    ? "Enter the supply voltage as a number, for example 5."
    : !errVf && vs <= vf
      ? "Supply must exceed the LED's forward voltage."
      : "";
  const ok = !errVs && !errVf && !errIf;
  const res = ok ? ledResistor(vs, vf, ifm / 1000) : null;
  const bands = res ? colourBands(res.rE12) : null;

  const vsTxt = Number.isFinite(vs) ? fmt(vs, "V", { trim: true }) : "— V";
  const vfTxt = Number.isFinite(vf) ? `${vals.vf.trim()} V` : "— V";
  const ifTxt = Number.isFinite(ifm) ? fmt(ifm / 1000, "A", { trim: true }) : "— mA";
  const rExactTxt = res ? fmt(res.rExact, "Ω") : "—";
  const rTxt = res ? fmt(res.rE12, "Ω", { trim: true }) : "— Ω";
  const iTxt = res ? fmt(res.i, "A") : "—";
  const pTxt = res ? fmt(res.pR, "W") : "—";
  const ratingTxt = res ? (res.rating ? ratingLabel(res.rating) : "over 2 W") : "—";
  const bandNames = bands ? bands.map((b) => b.name).join(" · ") : "";

  const colour = ledColour(vf);
  const glow = res ? Math.min(Math.max(res.i / 0.02, 0), 1) : 0;

  const info: Record<string, PartInfo> = {
    source: { name: `Supply · ${vsTxt}`, text: res ? `${fmt(vs - vf, "V")} more than the LED needs. The resistor takes up the difference.` : "Powers the loop." },
    resistor: {
      name: `Resistor · ${rTxt} (E12)`,
      text: res
        ? `${bandNames}. Limits the current, dissipating ${pTxt}; ${res.rating ? `a ${ratingTxt} part gives 2× headroom` : "more than a 2 W part can take with 2× headroom"}.`
        : "Limits the LED's current. Its value is rounded up to the E12 series.",
    },
    led: {
      name: `LED · Vf ${vfTxt}`,
      text: res ? `Drops its forward voltage and runs at ${iTxt}, dissipating ${fmt(res.pLed, "W")}. Glow is drawn relative to 20 mA.` : "Drops its forward voltage; the rest falls across the resistor.",
    },
    current: { name: `Current · ${iTxt}`, text: "The same everywhere in the loop, set by the resistor: (Vs − Vf) / R." },
  };

  return (
    <div className="flex flex-col gap-[var(--space-5)]">
      <div className="grid gap-[var(--space-5)] md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Screen
          title="LED loop · schematic"
          readout={res ? `I ${iTxt}` : "NO READING"}
          caption={<Caption info={hot ? info[hot] : null} idle="Hover or focus a part: the resistor shows its colour code." />}
        >
          <svg viewBox="0 0 400 230" className="block h-auto w-full" role="group" aria-label={`LED circuit: ${vsTxt} supply, ${rTxt} resistor, LED at ${vfTxt}, current ${iTxt}`}>
            <defs>
              <radialGradient id={`${gid}-glow`}>
                <stop offset="0" stopColor={colour} stopOpacity={0.75} />
                <stop offset="0.45" stopColor={colour} stopOpacity={0.22} />
                <stop offset="1" stopColor={colour} stopOpacity={0} />
              </radialGradient>
              <linearGradient id={`${gid}-body`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#e6d6b4" />
                <stop offset="0.5" stopColor={BODY} />
                <stop offset="1" stopColor="#8f7c5a" />
              </linearGradient>
            </defs>

            <path d="M60 115 V56 H340 V186 H60 V127" fill="none" stroke={INK.wire} strokeWidth={2} />
            {res && (
              <path
                d="M60 115 V56 H340 V186 H60 V127"
                fill="none"
                stroke={INK.live}
                strokeWidth={2}
                strokeDasharray="3 13"
                strokeLinecap="round"
                className="tk-flow"
                style={{ ["--tk-dur" as string]: flowDuration(res.i), opacity: 0.85 }}
              />
            )}

            <Part id="source" hot={hot} setHot={setHot} info={info.source}>
              <rect {...HALO} x={30} y={93} width={100} height={56} />
              <Battery x={60} y={121} />
              <text x={88} y={119} style={{ ...svgText, fontSize: 12 }}>Vs</text>
              <text x={88} y={136} style={{ ...svgText, fontSize: 15 }} fill={INK.part}>{vsTxt}</text>
            </Part>

            <Part id="resistor" hot={hot} setHot={setHot} info={info.resistor}>
              <rect {...HALO} x={128} y={14} width={124} height={66} />
              <rect x={140} y={42} width={100} height={28} rx={11} fill={`url(#${gid}-body)`} />
              {bands ? (
                <>
                  {bands.slice(0, 3).map((b, n) => (
                    <rect key={n} x={156 + n * 16} y={42} width={9} height={28} fill={b.color} />
                  ))}
                  <rect x={219} y={42} width={9} height={28} fill={bands[3].color} />
                </>
              ) : null}
              <rect x={140} y={42} width={100} height={28} rx={11} fill="none" stroke="rgba(0,0,0,0.35)" />
              <text x={190} y={32} textAnchor="middle" style={{ ...svgText, fontSize: 15 }} fill={INK.part}>
                {rTxt}
                <tspan style={{ fontSize: 11 }} fill={INK.muted}> E12</tspan>
              </text>
            </Part>

            <Part id="led" hot={hot} setHot={setHot} info={info.led}>
              <rect {...HALO} x={250} y={84} width={130} height={74} />
              <circle cx={340} cy={120} r={44} fill={`url(#${gid}-glow)`} className="tk-fade" style={{ opacity: glow }} />
              <path d="M326 108 H354 L340 132 Z" fill={INK.ground} />
              <path d="M326 108 H354 L340 132 Z" fill={colour} fillOpacity={0.18 + 0.72 * glow} stroke={INK.part} strokeWidth={2} strokeLinejoin="round" className="tk-fade" />
              <line x1={326} x2={354} y1={132} y2={132} stroke={INK.part} strokeWidth={2.5} />
              <g className="tk-fade" style={{ opacity: 0.25 + 0.75 * glow }} stroke={colour} strokeWidth={1.75} strokeLinecap="round" fill="none">
                <path d="M358 112 L370 102 M364 102 H370 V108" />
                <path d="M360 124 L372 114 M366 114 H372 V120" />
              </g>
              <text x={314} y={114} textAnchor="end" style={{ ...svgText, fontSize: 12 }}>LED</text>
              <text x={314} y={131} textAnchor="end" style={{ ...svgText, fontSize: 15 }} fill={INK.part}>{vfTxt}</text>
            </Part>

            <Part id="current" hot={hot} setHot={setHot} info={info.current}>
              <rect {...HALO} x={140} y={170} width={120} height={50} />
              <g className="tk-fade" style={{ opacity: res ? 1 : 0.3 }}>
                <Arrow x={200} y={186} dir="left" />
                <Arrow x={100} y={56} dir="right" />
              </g>
              <text x={200} y={210} textAnchor="middle" style={{ ...svgText, fontSize: 15 }} fill={res ? INK.live : INK.muted}>{iTxt}</text>
            </Part>
          </svg>
        </Screen>

        <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
          <Field id={`${id}-vs`} label="Supply · Vs" unit="V" value={vals.vs} onChange={set("vs")} error={errVs} />
          <div className="flex flex-col gap-[var(--space-2)]">
            <Field id={`${id}-vf`} label="LED forward voltage · Vf" unit="V" value={vals.vf} onChange={set("vf")} error={errVf} />
            <div role="group" aria-label="Typical forward voltages" className="flex flex-wrap gap-[var(--space-2)]">
              {PRESETS.map((p) => {
                const on = Number.isFinite(vf) && Math.abs(vf - p.vf) < 1e-9;
                return (
                  <button
                    key={p.name}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${p.name}, ${p.vf.toFixed(1)} V`}
                    onClick={() => set("vf")(p.vf.toFixed(1))}
                    className={`inline-flex min-h-8 items-center gap-2 rounded-[var(--radius-pill)] border px-3 text-[13px] transition-colors duration-[var(--dur-fast)] ${
                      on ? "border-[rgba(34,211,238,0.5)] bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "border-[var(--border)] text-[var(--muted)] hover:border-[#2a3550] hover:text-[var(--fg)]"
                    }`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ background: p.color }} />
                    {p.name} {p.vf.toFixed(1)}
                  </button>
                );
              })}
            </div>
            <span className="text-[length:var(--text-small)] text-[var(--muted)]">Typical values; check your LED&apos;s datasheet.</span>
          </div>
          <Field id={`${id}-if`} label="Desired current · If" unit="mA" value={vals.ifm} onChange={set("ifm")} error={errIf} />
        </div>
      </div>

      <dl aria-live="polite" className="m-0 grid gap-[var(--space-3)] sm:grid-cols-2">
        <Readout label="Resistor · E12, rounded up" out={res ? si(res.rE12, "Ω", { trim: true }) : null} primary note={res ? `Exact ${rExactTxt}${bands ? ` · ${bandNames}` : ""}` : undefined} />
        <Readout label="Actual current · I" out={res ? si(res.i, "A") : null} primary note={res ? `Asked for ${ifTxt}` : undefined} />
        <Readout
          label="Resistor power · P"
          out={res ? si(res.pR, "W") : null}
          note={res ? (res.rating ? `Use a ${ratingTxt} resistor (≥ 2× headroom)` : "Over 2 W: use a power resistor or a constant-current driver") : undefined}
        />
        <Readout label="LED power" out={res ? si(res.pLed, "W") : null} note={res ? `Vf × I` : undefined} />
      </dl>

      <Formula
        lines={[
          { general: "R = (Vs − Vf) / If", worked: res ? `R = (${vsTxt} − ${vfTxt}) / ${ifTxt} = ${rExactTxt} → E12 ${rTxt}` : null },
          { general: "I = (Vs − Vf) / R(E12)", worked: res ? `I = ${fmt(vs - vf, "V")} / ${rTxt} = ${iTxt}` : null },
          {
            general: "P = I² × R · rating ≥ 2 × P",
            worked: res ? `P = (${iTxt})² × ${rTxt} = ${pTxt} → 2 × P = ${fmt(2 * res.pR, "W")} → ${ratingTxt}` : null,
          },
          { general: "P(LED) = Vf × I", worked: res ? `P = ${vfTxt} × ${iTxt} = ${fmt(res.pLed, "W")}` : null },
        ]}
      />
    </div>
  );
}
