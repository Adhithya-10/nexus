"use client";

import { useRef, useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { inductorEnergy, rlRise, rlTau } from "@/lib/nexus/ac";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, CurrentArrow, LabFrame, Marker, Plot, Resistor, Wire, niceTicks, sample, siAxis } from "../lab-kit";
import type { LessonContent } from "../types";
import { PlayButton, usePlayback } from "./capacitors-charging";

const TAUS = [1, 2, 3, 4, 5];

function RlLab() {
  const [l, setL] = useState(0.1);
  const [r, setR] = useState(50);
  const [vs, setVs] = useState(12);
  const [cursor, setCursor] = useState(1);
  const f = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const play = usePlayback(ref, cursor, setCursor);

  const tau = rlTau(l, r);
  const iInf = vs / r;
  const iAt = (t: number) => rlRise(iInf, t, tau);
  // KVL: the inductor takes whatever the resistor does not, v_L = Vs − i·R = Vs·e^(−t/τ).
  const vAt = (t: number) => vs - iAt(t) * r;
  const t = cursor * tau;
  const i = iAt(t);
  const vl = vAt(t);
  const didt = vl / l;
  const e = inductorEnergy(l, i);
  const eInf = inductorEnergy(l, iInf);
  const level = Math.max(0, Math.min(1, i / iInf));

  const tx = siAxis(5 * tau, "s");
  const xTicks = niceTicks(0, 5 * tau, 5);
  const ia = siAxis(iInf, "A");
  const iTicks = niceTicks(0, iInf, 4);
  const vTicks = niceTicks(0, vs, 3);
  const lText = formatSI(l, "H", 3).text;
  const rText = formatSI(r, "Ω", 3).text;

  // Coil: four half-turns bulging right between y 62 and y 110 at x 330.
  const coil = "M296 50V62a9 6 0 0 1 0 12a9 6 0 0 1 0 12a9 6 0 0 1 0 12a9 6 0 0 1 0 12V122";

  return (
    <LabFrame
      fig="FIG. 7 · RL transient"
      title="Switching an inductor onto a DC supply"
      toolbar={<PlayButton playing={play.playing} reduced={play.reduced} onClick={play.toggle} />}
      footnote="Ideal inductor (no core saturation or losses); R is the total series resistance, winding included. The switch closes at t = 0 with no initial current. Play sweeps the time cursor at one τ per second; values are computed at the cursor."
      readouts={
        <>
          <Cell label="τ = L/R" value={f(tau, "s")} tone="accent" />
          <Cell label="I∞ = Vs/R" value={f(iInf, "A")} />
          <Cell label="i(t)" value={f(i, "A")} tone="accent" note={`${Number((level * 100).toFixed(1))} % of I∞`} />
          <Cell label="v_L(t)" value={f(vl, "V")} tone="gold" note="opposes the rise" />
          <Cell label="di/dt = v_L/L" value={f(didt, "A/s")} />
          <Cell label="Energy ½Li²" value={f(e, "J")} note={`${f(eInf, "J")} at I∞`} />
        </>
      }
      controls={
        <>
          <Slider label="Inductance L" value={l} min={1e-3} max={10} log onChange={(x) => setL(Number(x.toPrecision(3)))} display={lText} />
          <Slider label="Resistance R" value={r} min={1} max={1e4} log onChange={(x) => setR(Number(x.toPrecision(3)))} display={rText} />
          <Slider label="Supply Vs" value={vs} min={1} max={24} step={0.5} onChange={(x) => setVs(Math.round(x * 2) / 2)} display={`${vs.toFixed(1)} V`} />
          <Slider label="Time t" value={cursor} min={0} max={5} step={0.01} onChange={(x) => { play.stop(); setCursor(x); }} display={`${cursor.toFixed(2)} τ = ${f(t, "s", 3)}`} />
        </>
      }
    >
      <div ref={ref}>
        <svg viewBox="0 0 400 156" className="block h-auto w-full" role="img" aria-label={`RL circuit: ${vs.toFixed(1)} volt supply, ${rText}, ${lText}. At ${cursor.toFixed(2)} time constants the current is ${f(i, "A")} and the inductor voltage ${f(vl, "V")}.`} style={{ fontFamily: "var(--font-mono)" }}>
          <Wire d="M70 62V30H112M146 30H170M278 30H296V50" />
          <Wire d="M70 106V138H296V122" />
          <Battery x={70} y1={62} y2={106} label="Vs" value={`${vs.toFixed(1)} V`} />
          <circle cx="112" cy="30" r="3" fill="#c7d0de" />
          <circle cx="146" cy="30" r="3" fill="#c7d0de" />
          <line x1="112" y1="30" x2="144" y2="30" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
          <text x="129" y="20" textAnchor="middle" fontSize="11" fill="var(--muted)">t = 0</text>
          <Resistor x1={170} y1={30} x2={278} y2={30} label="R" value={rText} labelSide="below" />
          <path d={coil} fill="none" stroke="#c7d0de" strokeWidth="1.6" strokeLinejoin="round" />
          <text x="286" y="66" textAnchor="end" fontSize="13" fill="var(--gold)">+</text>
          <text x="286" y="116" textAnchor="end" fontSize="13" fill="var(--muted)">−</text>
          <text x="318" y="80" fontSize="12.5" fill="var(--fg)">L {lText}</text>
          <text x="318" y="96" fontSize="12" fill="var(--gold)">v_L {f(vl, "V", 3)}</text>
          {/* magnetic-energy gauge: i / I∞ */}
          <rect x="318" y="106" width="56" height="6" rx="2" fill="none" stroke="#2a3550" />
          <rect x="318" y="106" width={56 * level} height="6" rx="2" fill="var(--accent)" opacity="0.75" />
          {i > 1e-15 && <CurrentArrow x={224} y={30} angle={0} label={`i = ${f(i, "A", 3)}`} labelDy={-10} />}
          {i > 1e-15 && <CurrentArrow x={190} y={138} angle={180} />}
          <text x="200" y="154" textAnchor="middle" fontSize="11" fill="var(--muted)">v_L = Vs − i·R: large at first, falling as i rises</text>
        </svg>
        <div className="border-t border-[var(--border)] px-1">
          <Plot
            height={200}
            x={{ min: 0, max: 5 * tau, ticks: xTicks, format: tx.tick, label: `Time t (${tx.unit})` }}
            y={{ min: 0, max: Math.max(iInf, iTicks[iTicks.length - 1]) * 1.04, ticks: iTicks, format: ia.tick, label: `i (${ia.unit})` }}
            series={[{ id: "i", points: sample(iAt, 0, 5 * tau), colour: "var(--accent)", width: 2.2 }]}
            ariaLabel={`Inductor current rising towards ${f(iInf, "A")} over five time constants; τ = ${f(tau, "s")}.`}
          >
            {({ sx, sy, top, bottom }) => (
              <g>
                {TAUS.map((k) => {
                  const p = rlRise(1, k * tau, tau);
                  return (
                    <g key={k}>
                      <line x1={sx(k * tau)} x2={sx(k * tau)} y1={top} y2={bottom} stroke="#6366f1" strokeOpacity="0.55" strokeDasharray="3 4" />
                      <text x={sx(k * tau) - 3} y={top + 11} textAnchor="end" fontSize="11" fill="#a5b4fc">{k}τ</text>
                      <circle cx={sx(k * tau)} cy={sy(iInf * p)} r="2.6" fill="#a5b4fc" />
                      <text x={sx(k * tau) - 4} y={sy(iInf * p) + 16} textAnchor="end" fontSize="11" fill="var(--fg)" style={{ paintOrder: "stroke" }} stroke="#03060c" strokeWidth="3">
                        {(p * 100).toFixed(1)} %
                      </text>
                    </g>
                  );
                })}
                <line x1={sx(t)} x2={sx(t)} y1={top} y2={bottom} stroke="var(--accent)" strokeOpacity="0.5" />
                <Marker x={sx(t)} y={sy(i)} />
              </g>
            )}
          </Plot>
          <Plot
            height={150}
            pad={{ l: 42, r: 12, t: 10, b: 30 }}
            x={{ min: 0, max: 5 * tau, ticks: xTicks, format: tx.tick, label: "" }}
            y={{ min: 0, max: Math.max(vs, vTicks[vTicks.length - 1]) * 1.05, ticks: vTicks, format: (v) => `${v}`, label: "v_L (V)" }}
            series={[{ id: "v", points: sample(vAt, 0, 5 * tau), colour: "var(--gold)", width: 2 }]}
            ariaLabel={`Inductor voltage falling from ${vs.toFixed(1)} volts towards zero with the same τ.`}
          >
            {({ sx, sy, top, bottom }) => (
              <g>
                <line x1={sx(t)} x2={sx(t)} y1={top} y2={bottom} stroke="var(--accent)" strokeOpacity="0.5" />
                <Marker x={sx(t)} y={sy(vl)} colour="var(--gold)" />
              </g>
            )}
          </Plot>
        </div>
      </div>
    </LabFrame>
  );
}

export const inductors: LessonContent = {
  Lab: RlLab,
  concept: (
    <>
      <p>
        An inductor is usually a coil of wire, often wound on a ferrite or iron core. Current through it sets up a magnetic field, and the flux linking the turns is
        proportional to the current. The constant of proportionality is the <strong>inductance</strong> L, in henries (1 H = 1 V·s/A). Small RF inductors are measured
        in nanohenries, power-supply chokes in micro- to millihenries.
      </p>
      <h3>Back-EMF and Lenz&apos;s law</h3>
      <p>
        Faraday&apos;s law says a changing flux induces a voltage in the coil, and for an inductor that becomes <strong>v = L·di/dt</strong>. Lenz&apos;s law gives its
        direction: the induced voltage always <em>opposes the change</em> of current. Try to increase the current and the inductor develops a voltage, positive at the
        terminal where current enters, that pushes back; try to reduce it and the voltage reverses to keep the current going. This opposing voltage is the
        <strong> back-EMF</strong>. An inductor does not oppose current, only changes in current: with steady DC, di/dt = 0 and an ideal inductor is a short circuit.
      </p>
      <h3>The RL time constant</h3>
      <p>
        Switch a coil onto a DC supply through a resistance R (which always includes the winding&apos;s own resistance). At t = 0 the current is zero, so nothing is
        dropped across R and the full supply appears across L: the current starts rising at Vs/L amperes per second. As it rises, more voltage is dropped across R, less
        is left for L, and the rise slows. The current approaches Vs/R exponentially with time constant <strong>τ = L/R</strong>: 63.2 % after one τ, 99.3 % after 5τ.
        Note the contrast with RC, where a larger R makes things slower; here a larger R makes them faster.
      </p>
      <h3>Energy, and the switch-off spike</h3>
      <p>
        The coil stores ½·L·i² in its magnetic field. That energy has to go somewhere when the circuit is opened. If a switch or transistor tries to stop the current
        abruptly, di/dt becomes enormous and so does v = L·di/dt: the coil&apos;s voltage reverses and rises until something breaks down, typically arcing across a
        switch contact or avalanching a transistor. The cure is a <strong>flyback (freewheeling) diode</strong> across the coil, connected reverse-biased to the supply,
        so the current can keep circulating through it and decay with τ = L/R of that loop, clamping the voltage at about one diode drop.
      </p>
      <p>
        Real inductors also have a <strong>saturation current</strong>, above which the core can carry no more flux and the inductance collapses, plus core losses and
        winding capacitance that limit them at high frequency.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Inductor law">v_L = L · di/dt   [V] = [H]·[A/s]</Equation>
      <p className="mt-3">The voltage depends on how fast current changes. Lenz&apos;s law: its polarity opposes that change.</p>
      <Equation label="Time constant">τ = L / R   [s] = [H]/[Ω]</Equation>
      <Equation label="Step response">i(t) = (Vs/R) · (1 − e^(−t/τ)),  v_L(t) = Vs · e^(−t/τ)</Equation>
      <p className="mt-3">
        By KVL, Vs = i·R + v_L at every instant, so the inductor voltage is whatever the resistor does not take. Initial slope: di/dt = Vs/L at t = 0.
      </p>
      <Equation label="Energy">E = ½ · L · i²   [J]</Equation>
    </>
  ),
  explore: (
    <>
      <p>The figure solves the switch-on transient at the time cursor. Both curves come from the step response above; v_L is computed as Vs − i·R.</p>
      <ul>
        <li>Increase L: τ grows and the rise is slower, but the final current Vs/R is unchanged.</li>
        <li>Increase R: τ = L/R shrinks, so the rise is faster, but it settles at a lower current.</li>
        <li>Watch di/dt: it is largest at t = 0 (Vs/L) and falls in step with v_L, as v = L·di/dt says it must.</li>
        <li>Compare energy at 1τ with the final value: i is at 63.2 %, but the stored energy only at about 40 %, because E ∝ i².</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Relay and solenoid drivers", detail: "A 1N4148 or 1N4007 across a relay coil carries the coil current at switch-off, protecting the driving transistor from the back-EMF spike." },
    { title: "Switching regulators", detail: "Buck and boost converters store energy in an inductor each cycle; v = L·di/dt sets the ripple current for a given switching frequency." },
    { title: "Filtering and chokes", detail: "Ferrite beads and common-mode chokes present rising impedance at high frequency, keeping switching noise off supply and signal lines." },
    { title: "Ignition coils", detail: "A car's ignition deliberately interrupts coil current; the resulting L·di/dt, stepped up by a transformer winding, fires the spark plug." },
  ],
  assumptions: ["Ideal inductor: constant L, no core saturation, no core loss, no winding capacitance.", "R is the total series resistance including the winding.", "Ideal DC source; the switch closes at t = 0 with zero initial current."],
};
