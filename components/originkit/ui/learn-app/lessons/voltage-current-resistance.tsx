"use client";

import { useRef, useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { currentFrom, powerVR } from "@/lib/nexus/circuit";
import { sci } from "@/lib/nexus/learn/examples";
import { driftVelocity, electronsPerSecond } from "@/lib/nexus/learn/fundamentals";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, CurrentArrow, FlowDots, LabFrame, Wire, flowSpeed, useAnimationTime, type Pt } from "../lab-kit";
import type { LessonContent } from "../types";

const WIRE_AREA = 1e-6; // 1 mm² copper lead, for the drift-speed readout

// Conductor geometry (viewBox 400 × 196).
const X0 = 110;
const X1 = 330;
const YC = 64;
const H = 34;

function VirLab() {
  const [v, setV] = useState(9);
  const [r, setR] = useState(470);
  const f = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useAnimationTime(ref);

  const i = currentFrom(v, r);
  const n = electronsPerSecond(i);
  const vd = driftVelocity(i, WIRE_AREA);
  const p = powerVR(v, r);
  const rText = formatSI(r, "Ω", 3).text;

  // Electrons drift from the 0 V end towards the + end: opposite to conventional current.
  const speed = Math.abs(flowSpeed(i));
  const rows = [YC - 9, YC, YC + 9];
  const strength = Math.min(1, v / 12);

  return (
    <LabFrame
      fig="FIG. 1 · Inside a conductor"
      title="Charge, potential and drift"
      footnote={`Uniform conductor between ideal terminals, I = V/R. Dot speed is a visual (log) scale of the computed current, not real speed. The drift readout is the real mean electron speed if this current flows in a 1 mm² copper lead (n = 8.49 × 10²⁸ m⁻³): v = I/(n·e·A).`}
      readouts={
        <>
          <Cell label="Current I" value={f(i, "A")} tone="accent" />
          <Cell label="Electrons / s" value={v > 0 ? sci(n, 3) : "0"} note="N = I / e" />
          <Cell label="Drift, 1 mm² Cu" value={f(vd, "m/s", 3)} note="Real mean speed" />
          <Cell label="Power P" value={f(p, "W")} />
        </>
      }
      controls={
        <>
          <Slider label="Voltage V" value={v} min={0} max={12} step={0.1} onChange={(x) => setV(Math.round(x * 10) / 10)} display={`${v.toFixed(1)} V`} />
          <Slider label="Resistance R" value={r} min={1} max={10000} log onChange={(x) => setR(Number(x.toPrecision(3)))} display={rText} />
        </>
      }
    >
      <div ref={ref}>
        <svg
          viewBox="0 0 400 196"
          className="block h-auto w-full"
          role="img"
          aria-label={`A conductor of ${rText} across ${v.toFixed(1)} volts. Potential falls from ${v.toFixed(1)} V at the left end to 0 V at the right. Conventional current ${f(i, "A")} flows left to right; electrons drift right to left.`}
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <defs>
            <linearGradient id="vir-potential" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#d4a64a" stopOpacity={0.08 + 0.5 * strength} />
              <stop offset="1" stopColor="#d4a64a" stopOpacity="0.03" />
            </linearGradient>
          </defs>

          <Wire d={`M72 112V${YC}H${X0}M${X1} ${YC}H370V182H72V146`} />
          <Battery x={72} y1={112} y2={146} label="V" value={`${v.toFixed(1)} V`} />

          {/* The conductor, shaded by its potential */}
          <rect x={X0} y={YC - H / 2} width={X1 - X0} height={H} rx="5" fill="url(#vir-potential)" stroke="#2a3550" />
          {/* fixed lattice ions */}
          {Array.from({ length: 12 }, (_, k) =>
            [YC - 9, YC, YC + 9].map((y, j) => <circle key={`${k}-${j}`} cx={X0 + 12 + k * 18 + (j % 2) * 9} cy={y} r="1.4" fill="#5b6478" />),
          )}
          {v > 0 &&
            rows.map((y, j) => (
              <FlowDots key={y} poly={[[X1 - 2, y], [X0 + 2, y]] as Pt[]} t={t + j * 0.37} speed={speed} spacing={19} colour="#a5b4fc" r={2.4} />
            ))}

          <text x={X0} y={YC - H / 2 - 8} fontSize="12" fill="var(--gold)">+ end</text>
          <text x={X1} y={YC - H / 2 - 8} textAnchor="end" fontSize="12" fill="var(--muted)">0 V end</text>
          <text x={(X0 + X1) / 2} y={YC - H / 2 - 8} textAnchor="middle" fontSize="12" fill="var(--fg)">R {rText}</text>

          {/* conventional current and electron drift */}
          {v > 0 && (
            <>
              <CurrentArrow x={94} y={YC} angle={0} />
              <CurrentArrow x={370} y={96} angle={90} />
              <CurrentArrow x={250} y={182} angle={180} label={`I = ${f(i, "A")}`} labelDy={-8} />
              <path d={`M${X1 - 30} ${YC + H / 2 + 12}H${X0 + 30}`} stroke="#a5b4fc" strokeWidth="1.4" />
              <path d={`M${X0 + 36} ${YC + H / 2 + 7}l-6 5 6 5`} fill="none" stroke="#a5b4fc" strokeWidth="1.4" />
              <text x={(X0 + X1) / 2} y={YC + H / 2 + 28} textAnchor="middle" fontSize="11.5" fill="#a5b4fc">electron drift (e⁻)</text>
            </>
          )}

          {/* potential axis along the conductor */}
          <g>
            <line x1={X0} x2={X1} y1={138} y2={138} stroke="#2a3550" />
            {[0, 0.5, 1].map((fr) => (
              <g key={fr}>
                <line x1={X0 + fr * (X1 - X0)} x2={X0 + fr * (X1 - X0)} y1={134} y2={142} stroke="#5b6478" />
                <text x={X0 + fr * (X1 - X0)} y={130} textAnchor="middle" fontSize="11" fill={fr === 0 ? "var(--gold)" : "var(--muted)"}>
                  {formatSI(v * (1 - fr), "V", 3, { trim: true }).text}
                </text>
              </g>
            ))}
            <text x={(X0 + X1) / 2} y={158} textAnchor="middle" fontSize="11" fill="var(--muted)">potential along the conductor (falls linearly)</text>
          </g>
        </svg>
      </div>
    </LabFrame>
  );
}

export const voltageCurrentResistance: LessonContent = {
  Lab: VirLab,
  concept: (
    <>
      <p>
        Every circuit is built from three ideas. <strong>Charge</strong> is what moves, <strong>voltage</strong> is the push that makes it move, and{" "}
        <strong>resistance</strong> is how strongly the material opposes the motion. Get these straight and Ohm&apos;s law, power and every circuit law that follows
        are just bookkeeping.
      </p>
      <h3>Charge and current</h3>
      <p>
        Charge is measured in coulombs (C). One electron carries −e = −1.602 × 10⁻¹⁹ C, so a coulomb is about 6.24 × 10¹⁸ electrons. <strong>Current</strong> is the rate
        at which charge passes a cross-section of the conductor: one ampere is one coulomb per second. In a metal the charge carriers are free (conduction) electrons; in
        an electrolyte or a semiconductor they can also be ions or holes.
      </p>
      <p>
        By convention, current direction is the direction <strong>positive</strong> charge would move: out of a source&apos;s + terminal, through the external circuit
        and back into its − terminal. In a metal wire the electrons actually drift the opposite way. The convention predates the discovery of the electron and every
        circuit equation, schematic arrow and datasheet uses it, so NEXUS does too.
      </p>
      <h3>Voltage: energy per charge</h3>
      <p>
        Voltage (potential difference) between two points is the energy given to, or taken from, each coulomb that moves between them: 1 V = 1 J/C. A 9 V battery
        does 9 J of work on every coulomb it pushes round the circuit, and that energy is given up in the load. Voltage is always <em>between two points</em>; when we
        say &ldquo;the node is at 5 V&rdquo; we mean 5 V above a chosen reference, usually ground.
      </p>
      <h3>Resistance and the drift picture</h3>
      <p>
        Applying a voltage across a conductor sets up an electric field inside it. Free electrons accelerate in the field, collide with the vibrating lattice of
        ions, and set off again: the net effect is a slow average <strong>drift</strong> superimposed on their fast random thermal motion. Those collisions are
        resistance, and they turn electrical energy into heat.
      </p>
      <p>
        The drift is astonishingly slow: well under a millimetre per second in an ordinary wire, even at amperes. A lamp still lights almost instantly because the field travels along the wire at
        a large fraction of the speed of light and starts electrons moving everywhere at once. Resistance depends on the material (its resistivity ρ), and on the
        conductor&apos;s shape: longer conductors resist more, thicker ones less.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Current">I = Q / t   [A] = [C]/[s]</Equation>
      <p className="mt-3">A steady current I moves a charge Q = I·t in time t.</p>
      <Equation label="Voltage">V = W / Q   [V] = [J]/[C]</Equation>
      <p className="mt-3">The work W done on (or by) a charge Q moving through a potential difference V.</p>
      <Equation label="Resistance of a conductor">R = ρ · L / A   [Ω] = [Ω·m]·[m]/[m²]</Equation>
      <p className="mt-3">
        ρ is resistivity (copper 1.68 × 10⁻⁸ Ω·m at 20 °C), L the length and A the cross-sectional area. The lab&apos;s readout uses the result, I = V/R.
      </p>
      <Equation label="Drift speed">I = n · e · A · v   →   v = I / (n·e·A)   [m/s]</Equation>
      <p className="mt-3">
        n is the density of free carriers (about 8.49 × 10²⁸ m⁻³ for copper), e the elementary charge and v the mean drift speed.
      </p>
    </>
  ),
  explore: (
    <>
      <p>The figure is a uniform conductor of resistance R connected across a source V. Every readout comes from I = V/R and the relations above.</p>
      <ul>
        <li>Raise V: the + end of the conductor brightens (higher potential), the current and electron count rise in proportion, and the dots drift faster.</li>
        <li>Watch the arrows: conventional current points from the + end to the 0 V end; the electrons drift the other way.</li>
        <li>Read the drift speed: even at amperes in a 1 mm² copper lead it is a fraction of a millimetre per second, while billions of billions of electrons pass each second.</li>
        <li>The potential axis shows V falling linearly from V to 0 along the conductor: each equal length drops an equal share of the voltage.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Wire sizing", detail: "R = ρL/A tells you how much voltage a long, thin cable drops: 1 m of 0.5 mm² copper carrying 2 A loses about 67 mV, which matters on 3.3 V rails." },
    { title: "Battery capacity", detail: "A 2000 mAh cell can deliver 2 A for one hour: Q = I·t = 7200 C of charge, each coulomb carrying the cell's voltage in joules." },
    { title: "Fuses and PCB traces", detail: "Heat from collisions sets how much current a trace or fuse wire can carry before it gets too hot; trace width calculators are built on R = ρL/A." },
    { title: "Strain gauges", detail: "Stretching a thin metal foil increases L and shrinks A, so its resistance rises slightly: a measurable signal for force and weight." },
  ],
  assumptions: [
    "The conductor is uniform and ohmic at constant temperature.",
    "Ideal source and connections (no internal or contact resistance).",
    "Drift speed uses copper's free-electron density, one conduction electron per atom.",
  ],
};
