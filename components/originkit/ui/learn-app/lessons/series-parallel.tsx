"use client";

import { useRef, useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { currentDivider, currentFrom, parallelResistance, seriesResistance, voltageDivider } from "@/lib/nexus/circuit";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, Choice, CurrentArrow, FlowDots, LabFrame, Resistor, Wire, flowSpeed, useAnimationTime, type Pt } from "../lab-kit";
import type { LessonContent } from "../types";

type Topology = "series" | "parallel";

function SeriesParallelLab() {
  const [topo, setTopo] = useState<Topology>("series");
  const [v, setV] = useState(12);
  const [rs, setRs] = useState<[number, number, number]>([100, 220, 330]);
  const f = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useAnimationTime(ref);

  const setR = (k: number, x: number) => setRs((prev) => prev.map((r, j) => (j === k ? Number(x.toPrecision(3)) : r)) as [number, number, number]);

  // Solve the chosen topology with the library.
  let req: number, itotal: number, rows: { r: number; v: number; i: number; p: number }[];
  if (topo === "series") {
    req = seriesResistance(rs);
    itotal = currentFrom(v, req);
    // Each resistor's share by the divider rule: Vk = Vs · Rk / Rtotal (the others act as the "top" resistor).
    rows = rs.map((r) => {
      const vk = voltageDivider(v, req - r, r).vout;
      return { r, v: vk, i: itotal, p: vk * itotal };
    });
  } else {
    req = parallelResistance(rs);
    itotal = currentFrom(v, req);
    const div = currentDivider(itotal, rs);
    rows = rs.map((r, k) => ({ r, v: div.v, i: div.branches[k], p: div.v * div.branches[k] }));
  }
  const sumV = rows.reduce((s, x) => s + x.v, 0);
  const sumI = rows.reduce((s, x) => s + x.i, 0);
  const rText = (r: number) => formatSI(r, "Ω", 3).text;
  const names = ["R1", "R2", "R3"];

  const series = (
    <svg viewBox="0 0 400 196" className="block h-auto w-full" role="img" aria-label={`Series circuit: ${v} volts across R1 ${rText(rs[0])}, R2 ${rText(rs[1])} and R3 ${rText(rs[2])} in series. One current ${f(itotal, "A")} flows through all three.`} style={{ fontFamily: "var(--font-mono)" }}>
      <Wire d="M50 86V40H80M170 40H200M290 40H350V64M350 144V172H50V130" />
      <Battery x={50} y1={86} y2={130} label="Vs" value={`${v} V`} />
      <Resistor x1={80} y1={40} x2={170} y2={40} label="R1" value={rText(rs[0])} />
      <Resistor x1={200} y1={40} x2={290} y2={40} label="R2" value={rText(rs[1])} />
      <Resistor x1={350} y1={64} x2={350} y2={144} label="R3" labelSide="left" value={rText(rs[2])} />
      {v > 0 && <FlowDots poly={[[50, 86], [50, 40], [350, 40], [350, 172], [50, 172], [50, 130]]} t={t} speed={flowSpeed(itotal)} spacing={24} />}
      <CurrentArrow x={185} y={40} angle={0} />
      <CurrentArrow x={200} y={172} angle={180} label={`I = ${f(itotal, "A")} everywhere`} labelDy={-9} />
      <text x={125} y={66} textAnchor="middle" fontSize="11.5" fill="var(--accent)">{f(rows[0].v, "V", 3)}</text>
      <text x={245} y={66} textAnchor="middle" fontSize="11.5" fill="var(--accent)">{f(rows[1].v, "V", 3)}</text>
      <text x={336} y={140} textAnchor="end" fontSize="11.5" fill="var(--accent)">{f(rows[2].v, "V", 3)}</text>
    </svg>
  );

  const xs = [150, 250, 350];
  const parallel = (
    <svg viewBox="0 0 400 196" className="block h-auto w-full" role="img" aria-label={`Parallel circuit: R1 ${rText(rs[0])}, R2 ${rText(rs[1])} and R3 ${rText(rs[2])} each directly across ${v} volts. Branch currents ${rows.map((x) => f(x.i, "A")).join(", ")}, total ${f(itotal, "A")}.`} style={{ fontFamily: "var(--font-mono)" }}>
      <Wire d="M50 86V40H350M350 160H50V130" />
      <Battery x={50} y1={86} y2={130} label="Vs" value={`${v} V`} />
      {xs.map((x, k) => (
        <g key={x}>
          <Resistor x1={x} y1={40} x2={x} y2={160} label={names[k]} value={rText(rs[k])} labelSide="left" />
          <circle cx={x} cy={40} r="3" fill="#c7d0de" />
          <circle cx={x} cy={160} r="3" fill="#c7d0de" />
          {v > 0 && <FlowDots poly={[[x, 42], [x, 158]] as Pt[]} t={t + k * 0.21} speed={flowSpeed(rows[k].i)} spacing={20} />}
          <CurrentArrow x={x} y={140} angle={90} label={f(rows[k].i, "A", 3)} labelDx={-9} labelDy={4} anchor="end" />
        </g>
      ))}
      {v > 0 && <FlowDots poly={[[50, 86], [50, 40], [150, 40]]} t={t} speed={flowSpeed(itotal)} spacing={20} />}
      {v > 0 && <FlowDots poly={[[150, 160], [50, 160], [50, 130]]} t={t} speed={flowSpeed(itotal)} spacing={20} />}
      <CurrentArrow x={100} y={40} angle={0} label={`It = ${f(itotal, "A")}`} labelDy={-10} />
      <text x={250} y={186} textAnchor="middle" fontSize="11.5" fill="var(--muted)">every branch sees Vs = {v} V</text>
    </svg>
  );

  return (
    <LabFrame
      fig="FIG. 3 · Series and parallel"
      title="Three resistors, two ways"
      toolbar={<Choice label="Topology" value={topo} onChange={setTopo} options={[{ v: "series", label: "Series" }, { v: "parallel", label: "Parallel" }]} />}
      footnote="Ideal source and ideal wires; resistors are ohmic. Marker speed is a visual (log) scale of each computed current. Every value comes from the series, parallel and divider functions of the NEXUS circuit library."
      readouts={
        <>
          <Cell label={topo === "series" ? "R_eq = ΣR" : "R_eq = 1/Σ(1/R)"} value={f(req, "Ω")} tone="accent" />
          <Cell label="Total current" value={f(itotal, "A")} />
          <Cell label="Total power" value={f(v * itotal, "W")} />
        </>
      }
      controls={
        <>
          <Slider label="Source Vs" value={v} min={0} max={24} step={0.5} onChange={(x) => setV(Math.round(x * 2) / 2)} display={`${v.toFixed(1)} V`} />
          {rs.map((r, k) => (
            <Slider key={k} label={`Resistor ${names[k]}`} value={r} min={10} max={10000} log onChange={(x) => setR(k, x)} display={rText(r)} />
          ))}
        </>
      }
    >
      <div ref={ref}>
        {topo === "series" ? series : parallel}
        <div className="overflow-x-auto border-t border-[var(--border)] px-3 py-2">
          <table className="w-full border-collapse font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums">
            <caption className="sr-only">Voltage, current and power for each resistor</caption>
            <thead>
              <tr className="text-left text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
                <th scope="col" className="py-1 font-normal"> </th>
                <th scope="col" className="py-1 font-normal">R</th>
                <th scope="col" className="py-1 font-normal">V</th>
                <th scope="col" className="py-1 font-normal">I</th>
                <th scope="col" className="py-1 font-normal">P</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x, k) => (
                <tr key={k} className="border-t border-[var(--border)] text-[var(--fg)]">
                  <th scope="row" className="py-1 text-left font-normal text-[var(--muted)]">{names[k]}</th>
                  <td className="py-1">{rText(x.r)}</td>
                  <td className="py-1">{f(x.v, "V", 3)}</td>
                  <td className="py-1">{f(x.i, "A", 3)}</td>
                  <td className="py-1">{f(x.p, "W", 3)}</td>
                </tr>
              ))}
              <tr className="border-t border-[#2a3550] text-[var(--accent)]">
                <th scope="row" className="py-1 pr-3 text-left font-normal text-[var(--muted)]">Check</th>
                <td className="py-1 text-[var(--muted)]" colSpan={2}>
                  {topo === "series" ? `ΣV = ${f(sumV, "V", 4)}` : `V = ${f(v, "V", 3)} each`}
                </td>
                <td className="py-1" colSpan={2}>
                  {topo === "series" ? `= Vs ${f(v, "V", 3)}` : `ΣI = ${f(sumI, "A", 4)} = It`}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </LabFrame>
  );
}

export const seriesParallel: LessonContent = {
  Lab: SeriesParallelLab,
  concept: (
    <>
      <p>
        Real circuits rarely contain a single resistor. Two arrangements cover most of what you meet: components in <strong>series</strong>, one after another on a
        single path, and components in <strong>parallel</strong>, side by side between the same two nodes. Recognising which is which lets you replace a whole network
        with one equivalent resistance and work out every voltage and current with Ohm&apos;s law.
      </p>
      <h3>Series: one current, shared voltage</h3>
      <p>
        In series there is only one path, so the <strong>same current</strong> flows through every element: charge cannot pile up between them. Each resistor drops
        V = I·R, and those drops add up to the source voltage. Resistances therefore simply add, and the largest resistor takes the largest share of the voltage. This
        sharing is the <strong>voltage divider</strong>, the most used two-resistor circuit in electronics.
      </p>
      <h3>Parallel: one voltage, shared current</h3>
      <p>
        In parallel every branch connects across the same two nodes, so every branch has the <strong>same voltage</strong>. Each draws its own current V/R, and the
        source supplies the sum. Conductances (1/R) add, so the equivalent resistance is always <em>smaller than the smallest branch</em>. The smallest resistor
        carries the largest current: the <strong>current divider</strong>.
      </p>
      <h3>Reducing a network</h3>
      <p>
        Mixed networks are solved from the inside out: combine any parallel group into one resistance, add it to whatever is in series with it, and repeat until one
        resistor remains. Find the total current from the source, then work back outwards to each branch. Conventional current leaves the source&apos;s + terminal,
        splits at each junction in inverse proportion to the branch resistances, and recombines before returning to the − terminal.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Series">R_eq = R1 + R2 + … + Rn   [Ω]</Equation>
      <p className="mt-3">Same current I through each; V_k = I·R_k and ΣV_k = Vs.</p>
      <Equation label="Parallel">1 / R_eq = 1/R1 + 1/R2 + … + 1/Rn   [1/Ω = S]</Equation>
      <p className="mt-3">
        For two resistors this becomes <code>R1·R2 / (R1 + R2)</code> (&ldquo;product over sum&rdquo;); n equal resistors give R/n.
      </p>
      <Equation label="Voltage divider">V2 = Vs · R2 / (R1 + R2)   [V]</Equation>
      <p className="mt-3">The fraction of the supply across R2 in a series pair. Loading V2 with another resistor puts it in parallel with R2 and lowers the output.</p>
      <Equation label="Current divider">I_k = I_t · R_eq / R_k   [A]</Equation>
      <p className="mt-3">Branch k of a parallel group carries the total current scaled by R_eq/R_k: smaller resistance, larger share.</p>
    </>
  ),
  explore: (
    <>
      <p>The bench solves the same three resistors in either topology with the library&apos;s series, parallel and divider functions.</p>
      <ul>
        <li>In series, make R3 ten times R1: R3 now takes most of the supply, but the current is identical in all three. The check row shows the drops summing to Vs.</li>
        <li>Switch to parallel: every resistor now has the full Vs across it and R_eq drops below the smallest resistor. The check row shows the branch currents summing to It.</li>
        <li>In parallel, raise one resistor to 10 kΩ: its branch current almost vanishes and R_eq barely changes, because the low-value branches dominate.</li>
        <li>Compare total power: the same three resistors draw far more power from the source in parallel than in series.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Sensor voltage dividers", detail: "A thermistor or LDR in series with a fixed resistor turns resistance into a voltage an ADC can read: V = Vs·R2/(R1 + R2)." },
    { title: "Feedback networks", detail: "A regulator's output is set by a resistor divider feeding its feedback pin; op-amp gain is set by the ratio of two resistors." },
    { title: "Household wiring", detail: "Mains loads are wired in parallel so each gets the full supply voltage and can be switched independently; total current is the sum." },
    { title: "Making odd values", detail: "Two standard E12 resistors in series or parallel give values between the standard steps, or share power so neither runs hot." },
  ],
  assumptions: ["Ideal source with no internal resistance.", "Ideal wires and junctions (0 Ω).", "Resistors are ohmic at constant temperature; DC conditions."],
};
