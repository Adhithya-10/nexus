"use client";

import { useRef, useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { currentFrom, powerVR } from "@/lib/nexus/circuit";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, CurrentArrow, FlowDots, LabFrame, Marker, Plot, Resistor, Wire, flowSpeed, niceTicks, sample, siAxis, useAnimationTime } from "../lab-kit";
import type { LessonContent } from "../types";

const RATING = 0.25; // W, a common through-hole resistor rating

function OhmsLab() {
  const [v, setV] = useState(9);
  const [r, setR] = useState(470);
  const f = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useAnimationTime(ref);

  const i = currentFrom(v, r);
  const p = powerVR(v, r);
  const g = 1 / r;
  const load = p / RATING;

  // Plot: V from 0 to 24 V; the current axis scales to this R so the line spans the plot and its slope reads as 1/R.
  const iMax = 24 / r;
  const ax = siAxis(iMax, "A");
  const yTicks = niceTicks(0, iMax * 1.05, 4);
  const yTop = Math.max(iMax * 1.05, yTicks[yTicks.length - 1]);
  const rText = formatSI(r, "Ω", 3).text;


  return (
    <LabFrame
      fig="FIG. 2 · Ohm's law bench"
      title="Resistor on a variable supply"
      footnote="Ideal source and an ohmic resistor at constant temperature. Marker speed is a visual (log) scale of the computed current, not the electrons' real drift speed. The ¼ W check uses a common through-hole rating; check your part's datasheet."
      readouts={
        <>
          <Cell label="Current I" value={f(i, "A")} tone="accent" />
          <Cell label="Power P" value={f(p, "W")} tone={load > 1 ? "gold" : "fg"} />
          <Cell label="Conductance G" value={f(g, "S")} />
          <Cell label="¼ W rating used" value={`${Number((load * 100).toPrecision(3))} %`} tone={load > 1 ? "gold" : load > 0.5 ? "fg" : "muted"} note={load > 1 ? "Over rating: the resistor overheats" : load > 0.5 ? "Above 50 %: runs hot" : "Comfortable"} />
        </>
      }
      controls={
        <>
          <Slider label="Voltage V" value={v} min={0} max={24} step={0.1} onChange={(x) => setV(Math.round(x * 10) / 10)} display={`${v.toFixed(1)} V`} />
          <Slider label="Resistance R" value={r} min={10} max={10000} log onChange={(x) => setR(Number(x.toPrecision(3)))} display={rText} />
        </>
      }
    >
      <div ref={ref}>
        <svg viewBox="0 0 400 168" className="block h-auto w-full" role="img" aria-label={`Battery of ${v.toFixed(1)} volts across a ${rText} resistor; current ${f(i, "A")} flows clockwise from the positive terminal.`} style={{ fontFamily: "var(--font-mono)" }}>
          <Wire d="M80 66V36H170M290 36H360V140H80V110" />
          <Battery x={80} y1={66} y2={110} label="V" value={`${v.toFixed(1)} V`} />
          <Resistor x1={170} y1={36} x2={290} y2={36} label="R" value={rText} labelSide="below" />
          <text x={176} y={22} textAnchor="middle" fontSize="13" fill="var(--gold)">+</text>
          <text x={284} y={22} textAnchor="middle" fontSize="13" fill="var(--muted)">−</text>
          <text x={230} y={20} textAnchor="middle" fontSize="12" fill="var(--fg)">V_R = {v.toFixed(1)} V</text>
          {v > 0 && <FlowDots poly={[[80, 66], [80, 36], [360, 36], [360, 140], [80, 140], [80, 110]]} t={t} speed={flowSpeed(i)} spacing={26} />}
          <CurrentArrow x={360} y={88} angle={90} label={`I = ${f(i, "A")}`} labelDx={-10} labelDy={4} anchor="end" />
          <CurrentArrow x={125} y={36} angle={0} />
          <CurrentArrow x={220} y={140} angle={180} />
          <text x={220} y={160} textAnchor="middle" fontSize="11" fill="var(--muted)">conventional current: + → R → −</text>
        </svg>
        <div className="border-t border-[var(--border)] px-1 pb-1">
          <Plot
            x={{ min: 0, max: 24, ticks: [0, 4, 8, 12, 16, 20, 24], format: (x) => `${x}`, label: "Voltage V (V)" }}
            y={{ min: 0, max: yTop, ticks: yTicks, format: ax.tick, label: `Current I (${ax.unit})` }}
            series={[
              { id: "half", points: sample((x) => x / (r / 2), 0, 24, 2), colour: "#6366f1", width: 1.2, dash: "4 4", opacity: 0.7 },
              { id: "double", points: sample((x) => x / (r * 2), 0, 24, 2), colour: "#6366f1", width: 1.2, dash: "4 4", opacity: 0.7 },
              { id: "r", points: sample((x) => currentFrom(x, r), 0, 24, 2), colour: "var(--accent)", width: 2.2 },
            ]}
            ariaLabel={`I–V line for ${rText}: slope 1/R. Operating point ${v.toFixed(1)} V, ${f(i, "A")}.`}
          >
            {({ sx, sy }) => (
              <g>
                <line x1={sx(v)} x2={sx(v)} y1={sy(0)} y2={sy(i)} stroke="var(--accent)" strokeOpacity="0.35" strokeDasharray="3 3" />
                <line x1={sx(0)} x2={sx(v)} y1={sy(i)} y2={sy(i)} stroke="var(--accent)" strokeOpacity="0.35" strokeDasharray="3 3" />
                <text x={sx(9) + 6} y={sy(currentFrom(9, r / 2))} fontSize="11" fill="#a5b4fc">R/2</text>
                <text x={sx(21)} y={sy(currentFrom(21, r * 2)) - 6} fontSize="11" fill="#a5b4fc">2R</text>
                <text x={sx(21)} y={sy(currentFrom(21, r)) - 8} textAnchor="end" fontSize="11" fill="var(--accent)">slope 1/R</text>
                <Marker x={sx(v)} y={sy(i)} label={`${v.toFixed(1)} V, ${f(i, "A")}`} anchor={v > 12 ? "end" : "start"} dy={v > 12 ? -10 : 16} />
              </g>
            )}
          </Plot>
        </div>
      </div>
    </LabFrame>
  );
}

export const ohmsLaw: LessonContent = {
  Lab: OhmsLab,
  concept: (
    <>
      <p>
        In 1827 Georg Ohm reported that, for a metal conductor at constant temperature, the current is proportional to the voltage across it. The constant of
        proportionality is the conductor&apos;s <strong>resistance</strong>: double the voltage and the current doubles; double the resistance and it halves.
      </p>
      <p>
        That proportionality is a property of the <em>material and conditions</em>, not a law of nature that every component obeys. Metal-film, carbon-film and
        wirewound resistors are designed to be <strong>ohmic</strong> over their working range. Diodes, LEDs, transistors and lamp filaments are not: a filament&apos;s
        resistance rises several-fold as it heats, and a diode&apos;s current grows exponentially with voltage.
      </p>
      <h3>Power: where the energy goes</h3>
      <p>
        Every coulomb that falls through a potential difference V gives up V joules. With I coulombs per second flowing, the resistor turns electrical energy into heat
        at P = V·I watts. Combining that with Ohm&apos;s law gives two more forms, P = I²R and P = V²/R, which are often more convenient. Resistors are sold with a power
        rating (⅛ W, ¼ W, ½ W…) and good practice is to keep the dissipation well below it, because the rating assumes free air at a specified ambient temperature.
      </p>
      <p>
        Conventional current flows out of the source&apos;s + terminal, through the resistor from its higher-potential end to its lower-potential end, and back into the
        − terminal. In a metal the electrons themselves drift the opposite way.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Ohm's law">V = I · R   [V] = [A]·[Ω]</Equation>
      <p className="mt-3">
        V in volts, I in amperes, R in ohms (1 Ω = 1 V/A). Rearranged: <code>I = V / R</code> and <code>R = V / I</code>.
      </p>
      <Equation label="Conductance">G = 1 / R   [S]</Equation>
      <p className="mt-3">Conductance in siemens is the slope of the I–V line: a steeper line means a smaller resistance.</p>
      <Equation label="Power">P = V · I = I² · R = V² / R   [W]</Equation>
      <p className="mt-3">
        All three are the same quantity for a resistor. For a fixed resistor, power goes with the <strong>square</strong> of voltage or current: double the voltage and
        the resistor dissipates four times as much heat.
      </p>
    </>
  ),
  explore: (
    <>
      <p>The bench applies a DC voltage across one resistor. Every readout is calculated from I = V/R and P = V²/R as you move the sliders.</p>
      <ul>
        <li>Hold R and sweep V: the operating point slides along a straight line through the origin. That straightness is what &ldquo;ohmic&rdquo; means.</li>
        <li>Change R and watch the dashed R/2 and 2R lines: halving R doubles the slope (the conductance), doubling it halves the slope.</li>
        <li>Set R near 100 Ω and raise V. The power climbs with V², and the ¼ W check turns gold long before the current looks large.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Current limiting", detail: "An LED's series resistor sets its current: R = (Vs − Vf)/I is Ohm's law applied to the voltage the resistor sees." },
    { title: "Current sensing", detail: "A low-value shunt (e.g. 0.1 Ω) in a supply line turns current into a small voltage, V = I·R, that an ADC or amplifier can measure." },
    { title: "Pull-up resistors", detail: "A 10 kΩ pull-up on a button input lets only 0.5 mA flow from 5 V when the button shorts it to ground: P = 2.5 mW." },
    { title: "Heating elements", detail: "Kettles and 3-D printer hot-ends are resistors chosen for their P = V²/R at the supply voltage." },
  ],
  assumptions: ["The resistor is ohmic: R does not change with voltage, current or temperature.", "The source is ideal: no internal resistance.", "DC (steady) conditions."],
};
