"use client";

import { useRef, useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { solveTwoLoop, twoLoopSystem } from "@/lib/nexus/learn/kirchhoff";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, CurrentArrow, FlowDots, Ground, LabFrame, Node, Resistor, Wire, flowSpeed, useAnimationTime } from "../lab-kit";
import type { LessonContent } from "../types";

/** Sums that are zero up to floating-point rounding read as exactly 0. */
const clean = (x: number, tiny: number) => (Math.abs(x) < tiny ? 0 : x);

function KirchhoffLab() {
  const [v1, setV1] = useState(10);
  const [v2, setV2] = useState(5);
  const [r1, setR1] = useState(1000);
  const [r2, setR2] = useState(2000);
  const [r3, setR3] = useState(1000);
  const f = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useAnimationTime(ref);

  const input = { v1, v2, r1, r2, r3 };
  const s = solveTwoLoop(input);
  const sys = twoLoopSystem(input);
  const rText = (r: number) => formatSI(r, "Ω", 3).text;
  const num = (x: number) => String(Number(x.toPrecision(4)));

  if (!s) return <LabFrame fig="FIG. 4 · Two-loop network" title="Kirchhoff's laws, solved">{<p className="p-4 text-[14px] text-[var(--gold)]">No unique solution for these values.</p>}</LabFrame>;

  const kvl1 = clean(s.kvl1, 1e-9);
  const kvl2 = clean(s.kvl2, 1e-9);
  const kcl = clean(s.kcl, 1e-12);
  const mag = (i: number) => f(Math.abs(i), "A", 3);

  const loopTable = (title: string, terms: ReadonlyArray<{ label: string; v: number }>, sum: number) => (
    <div className="min-w-0 flex-1">
      <div className="mb-1 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]">{title}</div>
      <table className="w-full border-collapse font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums">
        <tbody>
          {terms.map((x) => (
            <tr key={x.label} className="border-t border-[var(--border)]">
              <th scope="row" className="py-0.5 pr-2 text-left font-normal text-[var(--muted)]">{x.label}</th>
              <td className="py-0.5 text-right text-[var(--fg)]">{f(clean(x.v, 1e-12), "V", 4)}</td>
            </tr>
          ))}
          <tr className="border-t border-[#2a3550]">
            <th scope="row" className="py-0.5 pr-2 text-left font-normal text-[var(--accent)]">Σ</th>
            <td className="py-0.5 text-right text-[var(--accent)]">{f(sum, "V", 4)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <LabFrame
      fig="FIG. 4 · Two-loop network"
      title="Kirchhoff's laws, solved"
      footnote="Ideal sources and resistors. Solved by the branch-current method: KCL at node A plus KVL round each loop, as a 3 × 3 linear system (Gaussian elimination, lib/nexus/circuit solveLinear). Arrows show the actual conventional-current direction; the signed values use the assumed directions (I1 and I3 into A, I2 down). Sums below 1 nV / 1 pA of rounding display as 0. Marker speed is a visual scale."
      readouts={
        <>
          <Cell label="I1 (via R1)" value={f(s.i1, "A", 4)} tone="accent" />
          <Cell label="I2 (via R2)" value={f(s.i2, "A", 4)} tone="accent" />
          <Cell label="I3 (via R3)" value={f(s.i3, "A", 4)} tone={s.i3 < 0 ? "gold" : "accent"} note={s.i3 < 0 ? "Negative: flows into V2" : undefined} />
          <Cell label="Node A" value={f(s.va, "V", 4)} />
          <Cell label="KCL at A" value={f(kcl, "A")} note="I1 + I3 − I2" />
          <Cell label="Power balance" value={`${f(s.p1 + s.p2, "W", 3)} = ${f(s.pr, "W", 3)}`} note="sources = resistors" />
        </>
      }
      controls={
        <>
          <Slider label="V1" value={v1} min={0} max={24} step={0.5} onChange={(x) => setV1(Math.round(x * 2) / 2)} display={`${v1.toFixed(1)} V`} />
          <Slider label="V2" value={v2} min={0} max={24} step={0.5} onChange={(x) => setV2(Math.round(x * 2) / 2)} display={`${v2.toFixed(1)} V`} />
          <Slider label="R1" value={r1} min={100} max={10000} log onChange={(x) => setR1(Number(x.toPrecision(2)))} display={rText(r1)} />
          <Slider label="R2" value={r2} min={100} max={10000} log onChange={(x) => setR2(Number(x.toPrecision(2)))} display={rText(r2)} />
          <Slider label="R3" value={r3} min={100} max={10000} log onChange={(x) => setR3(Number(x.toPrecision(2)))} display={rText(r3)} />
        </>
      }
    >
      <div ref={ref}>
        <svg
          viewBox="0 0 400 200"
          className="block h-auto w-full"
          role="img"
          aria-label={`Two-loop network. V1 ${v1} V through R1 ${rText(r1)} to node A; V2 ${v2} V through R3 ${rText(r3)} to node A; R2 ${rText(r2)} from A to ground. Node A is at ${f(s.va, "V")}. I1 ${f(s.i1, "A")}, I2 ${f(s.i2, "A")}, I3 ${f(s.i3, "A")}.`}
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <Wire d="M70 92V40H95M175 40H245M315 40H340V92M340 136V164H70V136" />
          <Battery x={70} y1={92} y2={136} label="V1" value={`${v1.toFixed(1)} V`} />
          <Battery x={340} y1={92} y2={136} />
          <text x={356} y={128} fontSize="12.5" fill="var(--fg)">V2</text>
          <text x={356} y={143} fontSize="12" fill="var(--muted)">{v2.toFixed(1)} V</text>
          <Resistor x1={95} y1={40} x2={175} y2={40} label="R1" value={rText(r1)} />
          <Resistor x1={245} y1={40} x2={315} y2={40} label="R3" value={rText(r3)} />
          <Resistor x1={210} y1={40} x2={210} y2={164} label="R2" value={rText(r2)} />
          <Ground x={210} y={164} />

          {/* flow markers: each branch at its own computed current, sign gives direction */}
          <FlowDots poly={[[70, 92], [70, 40], [208, 40]]} t={t} speed={flowSpeed(s.i1)} spacing={22} />
          <FlowDots poly={[[208, 164], [70, 164], [70, 136]]} t={t} speed={flowSpeed(s.i1)} spacing={22} />
          <FlowDots poly={[[340, 92], [340, 40], [212, 40]]} t={t} speed={flowSpeed(s.i3)} spacing={22} />
          <FlowDots poly={[[212, 164], [340, 164], [340, 136]]} t={t} speed={flowSpeed(s.i3)} spacing={22} />
          <FlowDots poly={[[210, 42], [210, 162]]} t={t} speed={flowSpeed(s.i2)} spacing={22} />

          {/* actual conventional-current directions */}
          {Math.abs(s.i1) > 1e-12 && <CurrentArrow x={70} y={66} angle={s.i1 > 0 ? -90 : 90} label={`I1 ${mag(s.i1)}`} labelDx={9} labelDy={4} anchor="start" />}
          {Math.abs(s.i3) > 1e-12 && <CurrentArrow x={340} y={66} angle={s.i3 > 0 ? -90 : 90} label={`I3 ${mag(s.i3)}`} labelDx={-9} labelDy={4} anchor="end" colour={s.i3 < 0 ? "var(--gold)" : "var(--accent)"} />}
          {Math.abs(s.i2) > 1e-12 && <CurrentArrow x={210} y={146} angle={s.i2 > 0 ? 90 : -90} label={`I2 ${mag(s.i2)}`} labelDx={-9} labelDy={4} anchor="end" />}

          <circle cx={210} cy={40} r="9" fill="var(--accent)" opacity="0.15" />
          <Node x={210} y={40} colour="var(--accent)" />
          <text x={217} y={57} fontSize="12" fill="var(--accent)">A = {f(s.va, "V", 3)}</text>
          <text x={210} y={194} textAnchor="middle" fontSize="11" fill="var(--muted)">0 V reference</text>
          <text x={135} y={118} textAnchor="middle" fontSize="11" fill="var(--muted)">loop 1 ↻</text>
          <text x={284} y={146} textAnchor="middle" fontSize="11" fill="var(--muted)">↺ loop 2</text>
        </svg>

        <div className="flex flex-col gap-3 border-t border-[var(--border)] px-3 py-3">
          <div className="flex flex-wrap gap-4">
            {loopTable("KVL loop 1 (V1, R1, R2)", s.loop1, kvl1)}
            {loopTable("KVL loop 2 (V2, R3, R2)", s.loop2, kvl2)}
          </div>
          <div className="min-w-0">
            <div className="mb-1 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]">A · x = b (rows: KVL 1, KVL 2, KCL at A)</div>
            <div className="overflow-x-auto">
              <table className="whitespace-nowrap border-collapse font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--fg)]">
                <tbody>
                  {sys.A.map((row, k) => (
                    <tr key={k}>
                      <td className="pr-1 text-[var(--muted)]">{k === 0 ? "⎡" : k === 2 ? "⎣" : "⎢"}</td>
                      {row.map((a, j) => (
                        <td key={j} className="px-1.5 text-right">{num(a)}</td>
                      ))}
                      <td className="pr-3 text-[var(--muted)]">{k === 0 ? "⎤" : k === 2 ? "⎦" : "⎥"}</td>
                      <td className="pr-3 text-[var(--muted)]">{["I1", "I2", "I3"][k]}</td>
                      <td className="pr-1 text-[var(--muted)]">{k === 1 ? "=" : ""}</td>
                      <td className="px-1.5 text-right">{num(sys.b[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--accent)]">
              <span className="text-[var(--muted)]">solved →</span>
              <span>I1 = {f(s.i1, "A", 4)}</span>
              <span>I2 = {f(s.i2, "A", 4)}</span>
              <span>I3 = {f(s.i3, "A", 4)}</span>
            </div>
          </div>
        </div>
      </div>
    </LabFrame>
  );
}

export const kirchhoffsLaws: LessonContent = {
  Lab: KirchhoffLab,
  concept: (
    <>
      <p>
        Series and parallel rules run out quickly: put a second source in a network, or a resistor bridging two branches, and nothing is simply in series or in
        parallel any more. In 1845 Gustav Kirchhoff stated two laws that work for <em>any</em> lumped circuit, however tangled. They are nothing more than conservation
        of charge and conservation of energy, written as equations.
      </p>
      <h3>The current law (KCL)</h3>
      <p>
        Charge cannot accumulate at a junction (a <strong>node</strong>): whatever flows in must flow out. So the algebraic sum of the currents entering any node is
        zero, counting currents leaving as negative entries. If 3 mA and 5 mA arrive at a node with one other connection, 8 mA must leave through it.
      </p>
      <h3>The voltage law (KVL)</h3>
      <p>
        Potential is like height: walk round any closed loop and you arrive back at the level you started from. So the algebraic sum of the voltage rises and drops
        round any closed loop is zero. Going through a source from − to + is a rise; going through a resistor in the direction of its current is a drop of I·R.
      </p>
      <h3>Solving a network</h3>
      <p>
        The <strong>branch-current method</strong> assigns a current with an assumed direction to every branch, writes KCL at enough nodes and KVL round enough
        independent loops to have as many equations as unknowns, and solves them together. The assumed directions are just bookkeeping: if a current comes out negative,
        the real conventional current flows the other way with the same size. Larger networks are solved the same way by computers, as a matrix equation A·x = b; this is
        the heart of nodal analysis and of circuit simulators such as SPICE.
      </p>
      <p>
        A useful consequence: a source can <em>absorb</em> power. When current is pushed into a source&apos;s + terminal (as in a battery being charged), V·I for that
        source is negative, and the total power delivered by the sources still equals the power dissipated in the resistors.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="KCL">Σ I_in = 0   (at every node)   [A]</Equation>
      <p className="mt-3">At node A here: <code>I1 + I3 − I2 = 0</code>, with I1 and I3 assumed to flow in and I2 out.</p>
      <Equation label="KVL">Σ V = 0   (round every closed loop)   [V]</Equation>
      <p className="mt-3">
        Left loop: <code>V1 − I1·R1 − I2·R2 = 0</code>. Right loop: <code>V2 − I3·R3 − I2·R2 = 0</code>.
      </p>
      <Equation label="Matrix form">[R1 R2 0; 0 R2 R3; 1 −1 1] · [I1 I2 I3]ᵀ = [V1 V2 0]ᵀ</Equation>
      <p className="mt-3">Three independent equations, three unknown currents (in amperes when R is in ohms and V in volts). Solve once and every other quantity follows.</p>
      <Equation label="Power balance">Σ P_sources = Σ I²R   [W]</Equation>
      <p className="mt-3">With P = V·I for each source, negative when it absorbs power.</p>
    </>
  ),
  explore: (
    <>
      <p>The network is solved from the three equations every time you move a slider. The tables show each loop&apos;s terms and their sum.</p>
      <ul>
        <li>At the defaults (10 V, 5 V, 1 kΩ, 2 kΩ, 1 kΩ) I3 comes out at −1 mA: current is pushed into V2, so V2 absorbs power. Its arrow turns gold and points into V2.</li>
        <li>Raise V2: I3 crosses zero at V2 = V1·R2/(R1 + R2) (about 6.67 V at the defaults), where node A sits at exactly V2 and no current flows in R3. Above that, V2 delivers power.</li>
        <li>Whatever you set, both KVL sums and the KCL sum stay at zero, and the sources&apos; total power equals the resistors&apos; dissipation.</li>
        <li>Make R2 very large: almost no current flows down the middle and the circuit approaches a single loop with V1 and V2 in opposition.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Battery charging", detail: "A charger and a battery are two sources in a loop: KVL sets the charging current from the voltage difference and the loop resistance." },
    { title: "Paralleled supplies", detail: "Two regulators feeding one load share current according to KVL through their output and ballast resistances, not equally by default." },
    { title: "Circuit simulators", detail: "SPICE writes KCL at every node (modified nodal analysis) and solves the matrix, exactly like this lab but with thousands of unknowns." },
    { title: "Fault finding", detail: "Measured node voltages must satisfy KVL; a loop that doesn't add up points to a bad joint, a wrong value or a missing ground." },
  ],
  assumptions: ["Ideal voltage sources (no internal resistance).", "Ideal wires and nodes; lumped elements (circuit much smaller than a wavelength).", "Ohmic resistors; DC steady state."],
};
