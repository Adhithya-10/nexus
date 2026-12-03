"use client";

import { useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { shockley, thermalVoltage } from "@/lib/nexus/circuit";
import { LED_COLOURS, ledDesign } from "@/lib/nexus/learn/semiconductors";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, Choice, CurrentArrow, LabFrame, Marker, Plot, Resistor, Wire, niceTicks, sample, siAxis } from "../lab-kit";
import type { LessonContent } from "../types";

const T = 300; // K
const VT = thermalVoltage(T);
const LIN_MAX = 0.05; // A, top of the linear current axis

type View = "iv" | "led";
type Scale = "lin" | "log";

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const pow10 = (k: number) => `10${String(k).replace(/./g, (c) => SUP[c] ?? c)}`;

function DiodeLab() {
  const f = useFormat();
  const [view, setView] = useState<View>("iv");
  // Shockley view
  const [isat, setIs] = useState(2.5e-9);
  const [n, setN] = useState(1.75);
  const [v, setV] = useState(0.65);
  const [scale, setScale] = useState<Scale>("lin");
  // LED view
  const [colourId, setColour] = useState("red");
  const [vs, setVs] = useState(5);
  const [iT, setIT] = useState(0.015);

  const i = shockley(v, isat, n, VT);
  const perDecade = n * VT * Math.LN10;
  const v1mA = n * VT * Math.log1p(1e-3 / isat);
  const rd = (n * VT) / (i + isat);
  const ax = siAxis(LIN_MAX, "A");
  const curve = sample((x) => shockley(x, isat, n, VT), 0, 1, 240);
  const logCurve = curve.map(([x, y]) => [x, y > 0 ? Math.log10(y) : Number.NaN] as const);

  const led = LED_COLOURS.find((c) => c.id === colourId) ?? LED_COLOURS[1];
  const d = ledDesign(vs, led.vfTyp, iT);
  const ok = Number.isFinite(d.rE12);
  const glow = ok ? Math.min(1, Math.max(0, d.iActual / 0.02)) : 0;

  const ivFigure = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <Choice label="Current axis" value={scale} onChange={setScale} options={[{ v: "lin", label: "Linear" }, { v: "log", label: "Log" }]} />
        <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">T = 300 K · Vt = {f(VT, "V")}</span>
      </div>
      {scale === "lin" ? (
        <Plot
          x={{ min: 0, max: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], format: (x) => x.toFixed(1), label: "Forward voltage V (V)" }}
          y={{ min: 0, max: LIN_MAX, ticks: niceTicks(0, LIN_MAX, 5), format: ax.tick, label: `Current I (${ax.unit})` }}
          series={[{ id: "iv", points: curve, colour: "var(--accent)", width: 2.2 }]}
          ariaLabel={`Shockley diode curve, Is ${formatSI(isat, "A", 3).text}, n ${n.toFixed(2)}. At ${v.toFixed(3)} volts the current is ${f(i, "A")}.`}
        >
          {({ sx, sy }) =>
            i <= LIN_MAX ? (
              <Marker x={sx(v)} y={sy(i)} label={`${v.toFixed(3)} V, ${f(i, "A")}`} anchor={v > 0.5 ? "end" : "start"} dy={-12} />
            ) : (
              <text x={Math.min(sx(v), 380)} y={sy(LIN_MAX) + 14} textAnchor="end" fontSize="11.5" fill="var(--gold)">
                {f(i, "A")}: off scale ↑
              </text>
            )
          }
        </Plot>
      ) : (
        <Plot
          x={{ min: 0, max: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], format: (x) => x.toFixed(1), label: "Forward voltage V (V)" }}
          y={{ min: -15, max: 1, ticks: [-15, -12, -9, -6, -3, 0], format: (k) => pow10(k), label: "Current I (A, log)" }}
          pad={{ l: 46, r: 12, t: 14, b: 38 }}
          series={[{ id: "iv", points: logCurve, colour: "var(--accent)", width: 2.2 }]}
          ariaLabel={`Shockley curve on a log current axis: a straight line rising one decade every ${f(perDecade, "V")}.`}
        >
          {({ sx, sy }) => (i > 0 ? <Marker x={sx(v)} y={sy(Math.log10(i))} label={f(i, "A")} anchor={v > 0.5 ? "end" : "start"} dy={-12} /> : null)}
        </Plot>
      )}
    </>
  );

  const ledFigure = (
    <>
      <svg viewBox="0 0 400 170" className="block h-auto w-full" role="img" aria-label={`${led.name} LED with typical forward voltage ${led.vfTyp} volts on a ${vs.toFixed(1)} volt supply through ${ok ? formatSI(d.rE12, "Ω", 3).text : "no valid resistor"}; current ${ok ? f(d.iActual, "A") : "none"}.`} style={{ fontFamily: "var(--font-mono)" }}>
        <Wire d="M80 66V36H160M280 36H320V64M320 100V140H80V110" />
        <Battery x={80} y1={66} y2={110} label="Vs" value={`${vs.toFixed(1)} V`} />
        <Resistor x1={160} y1={36} x2={280} y2={36} label="R" value={ok ? formatSI(d.rE12, "Ω", 3).text : "—"} />
        {/* LED: anode on top, cathode bar below; conventional current anode → cathode. */}
        <circle cx={320} cy={82} r={30} fill={led.hex} opacity={glow * 0.28} />
        <path d="M306 68H334L320 92Z" fill={led.hex} fillOpacity={0.15 + glow * 0.75} stroke="#c7d0de" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M306 92H334M320 64V68M320 92V100" stroke="#c7d0de" strokeWidth="1.8" />
        <path d="M340 72l14 -10M348 61l6 1 -2 6M342 84l14 -10M350 73l6 1 -2 6" stroke={led.hex} strokeWidth="1.4" fill="none" opacity={0.35 + glow * 0.65} />
        <text x={298} y={74} textAnchor="end" fontSize="11" fill="var(--muted)">A</text>
        <text x={298} y={98} textAnchor="end" fontSize="11" fill="var(--muted)">K</text>
        {ok && <CurrentArrow x={320} y={124} angle={90} label={`I = ${f(d.iActual, "A")}`} labelDx={-10} labelDy={4} anchor="end" />}
        <text x={362} y={92} fontSize="11.5" fill="var(--fg)">Vf</text>
        <text x={362} y={106} fontSize="11" fill="var(--muted)">{led.vfTyp} V</text>
        <text x={200} y={162} textAnchor="middle" fontSize="11" fill={ok ? "var(--muted)" : "var(--gold)"}>
          {ok ? "conventional current: + → R → anode → cathode" : "Supply must exceed Vf for the LED to conduct"}
        </text>
      </svg>
      <div className="overflow-x-auto border-t border-[var(--border)] px-3 py-2">
        <table className="w-full border-collapse font-[family-name:var(--font-mono)] text-[12px]">
          <caption className="pb-1 text-left text-[11.5px] text-[var(--muted)]">Typical Vf of indicator LEDs at about 20 mA. Typical ranges only: check your LED&apos;s datasheet.</caption>
          <thead>
            <tr className="text-[var(--muted)]">
              <th scope="col" className="py-1 text-left font-normal">Colour</th>
              <th scope="col" className="py-1 text-right font-normal">Vf range</th>
              <th scope="col" className="py-1 text-right font-normal">Used</th>
            </tr>
          </thead>
          <tbody>
            {LED_COLOURS.map((c) => (
              <tr key={c.id} className={c.id === led.id ? "text-[var(--fg)]" : "text-[var(--muted)]"} aria-current={c.id === led.id ? "true" : undefined}>
                <td className="py-0.5">
                  <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full" style={{ background: c.hex }} />
                  {c.name}
                </td>
                <td className="py-0.5 text-right tabular-nums">
                  {c.vfMin.toFixed(1)}–{c.vfMax.toFixed(1)} V
                </td>
                <td className={`py-0.5 text-right tabular-nums ${c.id === led.id ? "text-[var(--accent)]" : ""}`}>{c.vfTyp.toFixed(1)} V</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );

  return (
    <LabFrame
      fig="FIG. 8 · Diodes and LEDs"
      title={view === "iv" ? "Shockley diode curve" : "LED series-resistor designer"}
      toolbar={
        <>
          <Choice label="View" value={view} onChange={setView} options={[{ v: "iv", label: "I–V curve" }, { v: "led", label: "LED designer" }]} />
          {view === "led" && (
            <Choice label="LED colour" value={colourId} onChange={setColour} options={LED_COLOURS.map((c) => ({ v: c.id, label: <><span aria-hidden="true" className="size-2 rounded-full" style={{ background: c.hex }} />{c.name}</> }))} />
          )}
        </>
      }
      footnote={
        view === "iv"
          ? "Educational model: no series resistance or breakdown, T = 300 K. The default Is and n are of the order used in small-signal silicon diode models, not a fit to a specific part."
          : "Vf values are typical ranges for standard indicator LEDs at about 20 mA, not specifications: check the datasheet. The resistor is rounded up to the next E12 value so the current stays at or below target."
      }
      readouts={
        view === "iv" ? (
          <>
            <Cell label="Current I" value={f(i, "A")} tone="accent" />
            <Cell label="V per decade" value={f(perDecade, "V")} note="n·Vt·ln 10" />
            <Cell label="V at 1 mA" value={f(v1mA, "V")} />
            <Cell label="Dynamic r_d" value={f(rd, "Ω")} note="n·Vt / I" />
          </>
        ) : (
          <>
            <Cell label="Exact R" value={ok ? f(d.rExact, "Ω") : "—"} />
            <Cell label="E12 R (next up)" value={ok ? f(d.rE12, "Ω") : "—"} tone="accent" />
            <Cell label="Actual current" value={ok ? f(d.iActual, "A") : "—"} tone="accent" />
            <Cell label="Resistor power" value={ok ? f(d.pResistor, "W") : "—"} tone={ok && d.pResistor > 0.125 ? "gold" : "fg"} note={ok && d.pResistor > 0.125 ? "Over half a ¼ W rating" : undefined} />
            <Cell label="LED power ≈ Vf·I" value={ok ? f(d.pLed, "W") : "—"} />
          </>
        )
      }
      controls={
        view === "iv" ? (
          <>
            <Slider label="Forward voltage V" value={v} min={0} max={1} step={0.005} onChange={(x) => setV(Math.round(x * 1000) / 1000)} display={`${v.toFixed(3)} V`} />
            <Slider label="Saturation current Is" value={isat} min={1e-15} max={1e-8} log onChange={(x) => setIs(Number(x.toPrecision(2)))} display={formatSI(isat, "A", 2).text} />
            <Slider label="Ideality factor n" value={n} min={1} max={2} step={0.01} onChange={(x) => setN(Math.round(x * 100) / 100)} display={n.toFixed(2)} />
          </>
        ) : (
          <>
            <Slider label="Supply Vs" value={vs} min={3} max={12} step={0.1} onChange={(x) => setVs(Math.round(x * 10) / 10)} display={`${vs.toFixed(1)} V`} />
            <Slider label="Target current" value={iT} min={0.001} max={0.03} step={0.0005} onChange={(x) => setIT(Math.round(x * 2000) / 2000)} display={formatSI(iT, "A", 3).text} />
          </>
        )
      }
    >
      {view === "iv" ? ivFigure : ledFigure}
    </LabFrame>
  );
}

export const diodesLeds: LessonContent = {
  Lab: DiodeLab,
  concept: (
    <>
      <p>
        A diode is a one-way valve for current. It is made by joining <strong>p-type</strong> silicon (doped so that holes are the majority carriers) to{" "}
        <strong>n-type</strong> silicon (where free electrons are). At the junction, electrons and holes diffuse across and recombine, leaving a thin{" "}
        <strong>depletion region</strong> of fixed, uncovered dopant ions. Their charge sets up a built-in potential barrier that stops further diffusion.
      </p>
      <h3>Forward and reverse bias</h3>
      <p>
        Make the <strong>anode</strong> (p side) positive with respect to the <strong>cathode</strong> (n side) and the barrier is lowered: carriers cross in numbers
        that grow exponentially with the applied voltage. Conventional current then flows from anode to cathode, into the triangle of the symbol and out through the
        bar. For a silicon diode at small-signal currents this happens around 0.6–0.7 V, which is why 0.7 V is the usual rule-of-thumb drop.
      </p>
      <p>
        Reverse the voltage and the barrier grows: only a tiny leakage current flows (nanoamps for small silicon diodes, rising steeply with temperature) until the
        field becomes strong enough for <strong>breakdown</strong>. Ordinary rectifiers must stay below their rated peak reverse voltage; Zener diodes are built to
        break down at a controlled voltage and are used as references.
      </p>
      <h3>The Shockley equation</h3>
      <p>
        The ideal diode law ties current to voltage through the thermal voltage Vt = kT/q, about 25.85 mV at 300 K. Two parameters describe a given junction: the
        saturation current Is (tiny, femtoamps to nanoamps, and strongly temperature dependent) and the ideality factor n (between 1 and 2). Because the curve is
        exponential, the current rises by a factor of ten for every n·Vt·ln 10 of extra voltage: about 60 mV for n = 1. That is the key fact behind every LED
        circuit: you cannot set a diode&apos;s current by setting its voltage precisely, because a few tens of millivolts change it several-fold. Real diodes also
        have series resistance, which straightens the curve at high current, and their forward voltage falls by roughly 2 mV per kelvin as they warm.
      </p>
      <h3>LEDs</h3>
      <p>
        In a light-emitting diode the semiconductor (GaAs, AlGaInP, InGaN…) has a direct band gap, so electrons and holes recombining at the junction emit photons
        with energy close to the gap. A larger gap means a shorter wavelength and a higher forward voltage: red LEDs drop about 2 V, blue and white (blue chip plus
        phosphor) about 3 V. Brightness follows current, not voltage, so an LED is always driven through something that sets the current: a series resistor from a
        fixed supply, or a constant-current driver.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Shockley">I = Is · (e^(V / (n·Vt)) − 1)   [A]</Equation>
      <p className="mt-3">
        I and Is in amperes, V the anode-to-cathode voltage in volts, n dimensionless (1–2). Educational model: it ignores series resistance and breakdown.
      </p>
      <Equation label="Thermal voltage">Vt = k·T / q ≈ 25.85 mV at 300 K</Equation>
      <p className="mt-3">k = 1.380649 × 10⁻²³ J/K, q = 1.602176634 × 10⁻¹⁹ C, T in kelvin.</p>
      <Equation label="Per decade">ΔV = n · Vt · ln 10 ≈ 59.5 mV × n   (×10 current)</Equation>
      <Equation label="Small-signal">r_d = n · Vt / I   [Ω]</Equation>
      <p className="mt-3">The slope resistance at a bias current: 1 mA with n = 1 gives about 26 Ω.</p>
      <Equation label="LED resistor">R = (Vs − Vf) / I_F   [Ω]</Equation>
      <Equation label="Power">P_R = I_F² · R,   P_LED ≈ Vf · I_F   [W]</Equation>
    </>
  ),
  explore: (
    <>
      <p>The I–V view plots the Shockley equation itself; the LED view applies Ohm&apos;s law to the voltage left over for the resistor.</p>
      <ul>
        <li>On the linear axis, sweep V: almost nothing flows below about 0.5 V, then the current shoots up. That &ldquo;knee&rdquo; is just an exponential seen on a linear scale.</li>
        <li>Switch to the log axis: the same curve becomes a straight line, rising one decade every n·Vt·ln 10. Change n and watch the slope readout.</li>
        <li>Raise Is by ten times: the whole curve slides left by one &ldquo;per decade&rdquo; step, the way a hotter diode&apos;s forward voltage falls.</li>
        <li>In the LED designer, switch from red to blue at 5 V: the resistor shrinks because only about 2 V is left for it instead of 3 V. Drop the supply to 3 V and a blue LED cannot be driven at all.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Rectifiers", detail: "Four diodes (a bridge) turn AC into pulsating DC in mains adaptors; a 1N4007 is rated for 1 A and 1000 V peak reverse voltage." },
    { title: "Reverse-polarity protection", detail: "A series diode (or a Schottky, for less drop) blocks current if a battery is inserted backwards." },
    { title: "Flyback clamps", detail: "A diode across a relay coil or motor carries the inductor's current when the driver switches off, clamping the voltage spike." },
    { title: "Indicators and lighting", detail: "Every status LED has a series resistor or constant-current driver; LED lighting uses switching current regulators." },
  ],
  assumptions: [
    "Shockley model only: no series resistance, reverse breakdown or high-injection effects.",
    "Temperature fixed at 300 K; real Is rises steeply with temperature.",
    "LED forward voltage taken as a typical constant; a real LED's Vf varies with current, temperature and part.",
  ],
};
