"use client";

import { useState } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { bjtCollectorCurrent, bjtOperatingPoint, mosfetDrainCurrent, mosfetGm, mosfetRdsOn, type BjtRegion, type MosfetRegion } from "@/lib/nexus/learn/semiconductors";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, Choice, CurrentArrow, Ground, LabFrame, Marker, Plot, Resistor, Wire, niceTicks, sample, siAxis } from "../lab-kit";
import type { LessonContent } from "../types";

type Kind = "bjt" | "mos";

const REGION_TEXT: Record<BjtRegion | MosfetRegion, string> = {
  cutoff: "Cutoff",
  active: "Active",
  saturation: "Saturation",
  triode: "Triode",
};

const VGS_FAMILY = [2, 2.5, 3, 3.5, 4, 4.5, 5];

function TransistorLab() {
  const f = useFormat();
  const [kind, setKind] = useState<Kind>("bjt");
  // BJT
  const [vbb, setVbb] = useState(2);
  const [rb, setRb] = useState(100e3);
  const [rc, setRc] = useState(1e3);
  const [vcc, setVcc] = useState(12);
  const [beta, setBeta] = useState(100);
  // MOSFET
  const [vgs, setVgs] = useState(3.5);
  const [vds, setVds] = useState(5);
  const [vth, setVth] = useState(2);
  const [k, setK] = useState(0.1);

  // ----- BJT -----
  const op = bjtOperatingPoint({ vbb, rb, vcc, rc, beta });
  const ibAxisMax = Math.max((2 * op.icSat) / beta, op.ib * 1.25, 1e-6);
  const ibTicks = niceTicks(0, ibAxisMax, 4);
  const ibMax = Math.max(ibAxisMax, ibTicks[ibTicks.length - 1]);
  const ibAx = siAxis(ibMax, "A");
  const icTop = op.icSat * 1.3 || 1e-3;
  const icTicks = niceTicks(0, icTop, 4);
  const icMax = Math.max(icTop, icTicks[icTicks.length - 1]);
  const icAx = siAxis(icMax, "A");
  const bjtTone = op.region === "saturation" ? "accent" : op.region === "active" ? "fg" : "muted";

  // ----- MOSFET -----
  const p = { vth, k };
  const m = mosfetDrainCurrent(vgs, vds, p);
  const family = VGS_FAMILY.filter((g) => g > vth && Math.abs(g - vgs) > 1e-9);
  const idTop = Math.max((k / 2) * Math.max(5 - vth, vgs - vth, 0.5) ** 2 * 1.1, m.id * 1.1, 1e-3);
  const idTicks = niceTicks(0, idTop, 4);
  const idMax = Math.max(idTop, idTicks[idTicks.length - 1]);
  const idAx = siAxis(idMax, "A");
  const gm = mosfetGm(vgs, p);
  const rds = mosfetRdsOn(vgs, p);

  const bjtFigure = (
    <>
      <svg viewBox="0 0 400 200" className="block h-auto w-full" role="img" aria-label={`Common-emitter NPN: base drive ${vbb.toFixed(2)} volts through ${formatSI(rb, "Ω", 3).text}, collector load ${formatSI(rc, "Ω", 3).text} from ${vcc.toFixed(1)} volts. ${REGION_TEXT[op.region]}: IB ${f(op.ib, "A")}, IC ${f(op.ic, "A")}, VCE ${f(op.vce, "V")}.`} style={{ fontFamily: "var(--font-mono)" }}>
        {/* VCC rail and collector load */}
        <text x={268} y={16} fontSize="12" fill="var(--fg)">VCC {vcc.toFixed(1)} V</text>
        <path d="M246 22H266" stroke="#c7d0de" strokeWidth="1.8" />
        <Resistor x1={256} y1={22} x2={256} y2={82} label="RC" value={formatSI(rc, "Ω", 3).text} />
        {/* NPN symbol: base bar at x 236, collector up, emitter down with arrow out */}
        <circle cx={248} cy={112} r={24} fill="none" stroke="#2a3550" strokeWidth="1.4" />
        <Wire d="M256 82V94L238 104M238 120L256 130V176" />
        <path d="M236 98V126" stroke="#c7d0de" strokeWidth="3" />
        <path d="M249 121.5l7 8.5-10.5-2.2z" fill="#c7d0de" />
        <Ground x={256} y={176} />
        <text x={266} y={102} fontSize="11" fill="var(--muted)">C</text>
        <text x={266} y={132} fontSize="11" fill="var(--muted)">E</text>
        <text x={226} y={108} textAnchor="end" fontSize="11" fill="var(--muted)">B</text>
        {/* Base drive */}
        <Wire d="M70 130V112H110M200 112H236M70 166V176" />
        <Battery x={70} y1={130} y2={166} label="VBB" value={`${vbb.toFixed(2)} V`} />
        <Ground x={70} y={176} />
        <Resistor x1={110} y1={112} x2={200} y2={112} label="RB" value={formatSI(rb, "Ω", 3).text} />
        {op.ib > 0 && <CurrentArrow x={216} y={112} angle={0} label={`IB ${f(op.ib, "A")}`} labelDx={6} labelDy={20} anchor="end" />}
        {op.ic > 0 && <CurrentArrow x={256} y={88} angle={90} label={`IC ${f(op.ic, "A")}`} labelDx={-12} labelDy={-6} anchor="end" />}
        {op.ie > 0 && <CurrentArrow x={256} y={156} angle={90} label={`IE ${f(op.ie, "A")}`} labelDx={12} labelDy={4} anchor="start" />}
        <text x={292} y={110} fontSize="12" fill="var(--fg)">VCE</text>
        <text x={292} y={125} fontSize="12" fill="var(--accent)">{f(op.vce, "V")}</text>
      </svg>
      <div className="border-t border-[var(--border)] px-1 pb-1">
        <Plot
          x={{ min: 0, max: ibMax, ticks: ibTicks, format: ibAx.tick, label: `Base current IB (${ibAx.unit})` }}
          y={{ min: 0, max: icMax, ticks: icTicks, format: icAx.tick, label: `IC (${icAx.unit})` }}
          series={[
            { id: "beta", points: sample((x) => beta * x, 0, ibMax, 2), colour: "#6366f1", width: 1.2, dash: "4 4", opacity: 0.75 },
            { id: "ic", points: sample((x) => bjtCollectorCurrent(x, beta, op.icSat).ic, 0, ibMax, 200), colour: "var(--accent)", width: 2.2 },
          ]}
          ariaLabel={`Collector current against base current: slope β = ${beta} until it is clamped at IC(sat) = ${f(op.icSat, "A")}.`}
        >
          {({ sx, sy, right }) => (
            <g>
              <line x1={sx(0)} x2={right} y1={sy(op.icSat)} y2={sy(op.icSat)} stroke="var(--gold)" strokeOpacity="0.6" strokeDasharray="5 4" />
              <text x={right - 4} y={sy(op.icSat) - 6} textAnchor="end" fontSize="11" fill="var(--gold)">IC(sat) = (VCC − 0.2 V)/RC</text>
              <text x={sx(Math.min(ibMax * 0.9, (op.icSat * 0.45) / beta)) - 8} y={sy(Math.min(ibMax * 0.9, (op.icSat * 0.45) / beta) * beta)} textAnchor="end" fontSize="11" fill="#a5b4fc">β·IB</text>
              <Marker x={sx(op.ib)} y={sy(op.ic)} label={REGION_TEXT[op.region]} anchor={op.ib > ibMax * 0.6 ? "end" : "start"} dy={op.region === "saturation" ? 18 : -10} />
            </g>
          )}
        </Plot>
      </div>
    </>
  );

  const mosFigure = (
    <>
      <Plot
        height={250}
        x={{ min: 0, max: 10, ticks: [0, 2, 4, 6, 8, 10], format: (x) => `${x}`, label: "Drain-source voltage VDS (V)" }}
        y={{ min: 0, max: idMax, ticks: idTicks, format: idAx.tick, label: `ID (${idAx.unit})` }}
        series={[
          ...family.map((g) => ({ id: `g${g}`, points: sample((x) => mosfetDrainCurrent(g, x, p).id, 0, 10, 160), colour: "#6366f1", width: 1.2, opacity: 0.55 })),
          { id: "edge", points: sample((x) => (k / 2) * x * x, 0, 10, 120), colour: "var(--gold)", width: 1.2, dash: "5 4", opacity: 0.8 },
          { id: "now", points: sample((x) => mosfetDrainCurrent(vgs, x, p).id, 0, 10, 200), colour: "var(--accent)", width: 2.4 },
        ]}
        ariaLabel={`Output characteristics, square-law model with Vth ${vth} volts and k ${k} amps per volt squared. At VGS ${vgs.toFixed(2)} volts and VDS ${vds.toFixed(2)} volts: ${REGION_TEXT[m.region]}, ID ${f(m.id, "A")}.`}
      >
        {({ sx, sy, right, top }) => (
          <g>
            {family.map((g) => {
              const id = mosfetDrainCurrent(g, 10, p).id;
              return id < idMax * 0.98 ? (
                <text key={g} x={right - 2} y={sy(id) - 4} textAnchor="end" fontSize="10.5" fill="#a5b4fc">{g} V</text>
              ) : null;
            })}
            <text x={sx(0.3)} y={top + 12} fontSize="11" fill="var(--gold)">VDS = VGS − Vth</text>
            <Marker x={sx(vds)} y={sy(m.id)} label={`VGS ${vgs.toFixed(2)} V · ${REGION_TEXT[m.region]}`} anchor={vds > 5 ? "end" : "start"} dy={-12} />
          </g>
        )}
      </Plot>
      <svg viewBox="0 0 400 54" className="block h-auto w-full border-t border-[var(--border)]" role="img" aria-label={`Regions along VDS at VGS ${vgs.toFixed(2)} volts: ${m.vov > 0 ? `triode below ${m.vov.toFixed(2)} volts, saturation above` : "cutoff at every VDS"}.`} style={{ fontFamily: "var(--font-mono)" }}>
        {(() => {
          const x0 = 42, x1 = 388, w = x1 - x0;
          const sx = (x: number) => x0 + (Math.min(10, Math.max(0, x)) / 10) * w;
          const vov = m.vov;
          return (
            <g>
              {vov <= 0 ? (
                <rect x={x0} y={14} width={w} height={14} rx="3" fill="#2a3550" />
              ) : (
                <>
                  <rect x={x0} y={14} width={sx(vov) - x0} height={14} rx="3" fill="#6366f1" opacity="0.55" />
                  <rect x={sx(vov)} y={14} width={x1 - sx(vov)} height={14} rx="3" fill="var(--accent)" opacity="0.35" />
                </>
              )}
              <line x1={sx(vds)} x2={sx(vds)} y1={8} y2={34} stroke="var(--fg)" strokeWidth="2" />
              <text x={x0} y={47} fontSize="11" fill="var(--muted)">{vov <= 0 ? "cutoff: VGS ≤ Vth, no channel" : "triode"}</text>
              {vov > 0 && <text x={x1} y={47} textAnchor="end" fontSize="11" fill="var(--accent)">saturation (VDS ≥ {vov.toFixed(2)} V)</text>}
              <text x={4} y={25} fontSize="11" fill="var(--muted)">VDS</text>
            </g>
          );
        })()}
      </svg>
    </>
  );

  return (
    <LabFrame
      fig="FIG. 9 · Transistors"
      title={kind === "bjt" ? "NPN common-emitter stage" : "N-channel MOSFET output characteristics"}
      toolbar={<Choice label="Device" value={kind} onChange={setKind} options={[{ v: "bjt", label: "BJT (NPN)" }, { v: "mos", label: "MOSFET (N)" }]} />}
      footnote={
        kind === "bjt"
          ? "Educational model: constant VBE(on) = 0.7 V, VCE(sat) = 0.2 V, constant β. β varies widely between parts, with IC and temperature — e.g. the 2N3904 datasheet specifies hFE 100–300 at IC = 10 mA, VCE = 1 V. Design switches for the minimum β."
          : "Educational long-channel square-law model, λ = 0 (flat saturation); illustrative parameters, not a 2N7000 fit. Real power MOSFETs follow the square law only roughly; use the datasheet's transfer and output curves."
      }
      readouts={
        kind === "bjt" ? (
          <>
            <Cell label="Region" value={REGION_TEXT[op.region]} tone={bjtTone} />
            <Cell label="Base current IB" value={f(op.ib, "A")} />
            <Cell label="Collector IC" value={f(op.ic, "A")} tone="accent" note={op.region === "saturation" ? `β·IB would be ${f(op.icActive, "A")}` : undefined} />
            <Cell label="VCE" value={f(op.vce, "V")} />
            <Cell label="IC(sat) limit" value={f(op.icSat, "A")} />
            <Cell label="Dissipation" value={f(op.pd, "W")} note="VCE·IC + VBE·IB" />
          </>
        ) : (
          <>
            <Cell label="Region" value={REGION_TEXT[m.region]} tone={m.region === "cutoff" ? "muted" : "accent"} />
            <Cell label="Drain current ID" value={f(m.id, "A")} tone="accent" />
            <Cell label="Overdrive VGS − Vth" value={f(m.vov, "V")} />
            <Cell label="gm (saturation)" value={f(gm, "S")} note="k·(VGS − Vth)" />
            <Cell label="RDS(on), small VDS" value={Number.isFinite(rds) ? f(rds, "Ω") : "∞ (off)"} note="1 / (k·(VGS − Vth))" />
            <Cell label="Dissipation" value={f(m.id * vds, "W")} note="ID·VDS" />
          </>
        )
      }
      controls={
        kind === "bjt" ? (
          <>
            <Slider label="Base drive VBB" value={vbb} min={0} max={5} step={0.01} onChange={(x) => setVbb(Math.round(x * 100) / 100)} display={`${vbb.toFixed(2)} V`} />
            <Slider label="Base resistor RB" value={rb} min={1e3} max={1e6} log onChange={(x) => setRb(Number(x.toPrecision(2)))} display={formatSI(rb, "Ω", 2).text} />
            <Slider label="Collector load RC" value={rc} min={100} max={10e3} log onChange={(x) => setRc(Number(x.toPrecision(2)))} display={formatSI(rc, "Ω", 2).text} />
            <Slider label="Supply VCC" value={vcc} min={1} max={15} step={0.1} onChange={(x) => setVcc(Math.round(x * 10) / 10)} display={`${vcc.toFixed(1)} V`} />
            <Slider label="Current gain β (hFE)" value={beta} min={20} max={400} step={1} onChange={(x) => setBeta(Math.round(x))} display={`${beta}`} />
          </>
        ) : (
          <>
            <Slider label="Gate-source VGS" value={vgs} min={0} max={5} step={0.01} onChange={(x) => setVgs(Math.round(x * 100) / 100)} display={`${vgs.toFixed(2)} V`} />
            <Slider label="Drain-source VDS" value={vds} min={0} max={10} step={0.01} onChange={(x) => setVds(Math.round(x * 100) / 100)} display={`${vds.toFixed(2)} V`} />
            <Slider label="Threshold Vth" value={vth} min={0.5} max={3} step={0.05} onChange={(x) => setVth(Math.round(x * 100) / 100)} display={`${vth.toFixed(2)} V`} />
            <Slider label="k = µnCox·W/L" value={k} min={0.01} max={0.5} step={0.01} onChange={(x) => setK(Math.round(x * 100) / 100)} display={`${k.toFixed(2)} A/V²`} />
          </>
        )
      }
    >
      {kind === "bjt" ? bjtFigure : mosFigure}
    </LabFrame>
  );
}

export const transistorsMosfets: LessonContent = {
  Lab: TransistorLab,
  concept: (
    <>
      <p>
        A transistor lets a small signal control a much larger current. The two families you meet first work on different principles: the{" "}
        <strong>bipolar junction transistor (BJT)</strong> is controlled by a base <em>current</em>, the <strong>MOSFET</strong> by a gate <em>voltage</em>.
      </p>
      <h3>The BJT: current-controlled</h3>
      <p>
        An NPN transistor is a thin p-type base between an n-type emitter and collector. Forward-biasing the base-emitter junction (about 0.6–0.7 V for silicon)
        injects electrons from the emitter into the base. The base is so thin and lightly doped that almost all of them are swept across into the collector by
        the reverse-biased collector-base junction. A small base current therefore controls a collector current β times larger, where β (also written h<sub>FE</sub>)
        is typically tens to hundreds. Conventional current flows into the collector and base and out of the emitter: I<sub>E</sub> = I<sub>C</sub> + I<sub>B</sub>.
      </p>
      <p>
        β is not a precise number. It varies by a factor of two or three between parts of the same type, and with collector current and temperature, so good
        circuits are designed to work for any β in the datasheet range.
      </p>
      <h3>Three regions</h3>
      <p>
        In <strong>cutoff</strong> the base-emitter junction is not forward-biased and essentially no collector current flows: the switch is off. In the{" "}
        <strong>active</strong> region I<sub>C</sub> = β·I<sub>B</sub> and the transistor acts as an amplifier. If the base current asks for more collector current than
        the load allows, V<sub>CE</sub> collapses to about 0.1–0.3 V and the transistor is <strong>saturated</strong>: the collector current is set by the load,
        I<sub>C</sub> ≈ (V<sub>CC</sub> − V<sub>CE(sat)</sub>)/R<sub>C</sub>. Switching circuits deliberately drive the base hard so the transistor saturates even with
        the lowest β.
      </p>
      <h3>The MOSFET: voltage-controlled</h3>
      <p>
        In an n-channel enhancement MOSFET the gate is a metal (or polysilicon) plate on a thin layer of silicon dioxide above p-type silicon. Making the gate
        positive with respect to the source attracts electrons to the surface; above the <strong>threshold voltage</strong> V<sub>th</sub> they form a conducting
        channel between source and drain. Because the gate is insulated it draws no DC current, only the current needed to charge its capacitance when it switches.
      </p>
      <p>
        Below V<sub>th</sub> the device is in <strong>cutoff</strong>. With a channel formed and a small V<sub>DS</sub> it behaves like a voltage-controlled resistor:
        the <strong>triode</strong> (ohmic) region, where switches are meant to sit. Once V<sub>DS</sub> exceeds the overdrive V<sub>GS</sub> − V<sub>th</sub>, the
        channel pinches off at the drain end and the current stops rising with V<sub>DS</sub>: <strong>saturation</strong>, where amplifiers operate. Note the naming
        trap: MOSFET &ldquo;saturation&rdquo; is the BJT&apos;s active region, not its saturated switch state.
      </p>
      <p>
        The square law below describes long-channel devices and is what textbooks teach first. Short-channel and power MOSFETs deviate from it, so for real design
        use the datasheet: V<sub>GS(th)</sub> (for example 0.8–3 V on a 2N7000), R<sub>DS(on)</sub> at a stated V<sub>GS</sub>, and the output curves.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="BJT active">I_C = β · I_B,   I_E = I_C + I_B   [A]</Equation>
      <Equation label="Base current">I_B = (V_BB − V_BE(on)) / R_B,   V_BE(on) ≈ 0.7 V</Equation>
      <Equation label="BJT saturation">I_C(sat) = (V_CC − V_CE(sat)) / R_C,   saturated when β·I_B &gt; I_C(sat)</Equation>
      <p className="mt-3">
        All currents in amperes, voltages in volts. In the active region V<sub>CE</sub> = V<sub>CC</sub> − I<sub>C</sub>·R<sub>C</sub>.
      </p>
      <Equation label="MOSFET cutoff">V_GS ≤ V_th:   I_D = 0</Equation>
      <Equation label="Triode">V_DS &lt; V_GS − V_th:   I_D = k · [(V_GS − V_th)·V_DS − V_DS²/2]</Equation>
      <Equation label="Saturation">V_DS ≥ V_GS − V_th:   I_D = (k/2) · (V_GS − V_th)²</Equation>
      <p className="mt-3">
        k = µ<sub>n</sub>C<sub>ox</sub>·W/L in A/V². Educational long-channel model with no channel-length modulation (λ = 0). Small-signal transconductance in saturation:{" "}
        <code>g_m = k·(V_GS − V_th)</code> in siemens; switch resistance at small V<sub>DS</sub>: <code>R_DS(on) ≈ 1 / (k·(V_GS − V_th))</code>.
      </p>
    </>
  ),
  explore: (
    <>
      <p>The BJT view solves the common-emitter stage with the constant-drop model; the MOSFET view plots the square-law output curves.</p>
      <ul>
        <li>Raise VBB from 0: nothing happens until it passes 0.7 V (cutoff), then IC follows β·IB along the dashed line (active) until it hits the gold IC(sat) limit (saturation).</li>
        <li>In saturation, change β: IC does not move, because the load sets it. That is why switches are designed for the minimum β.</li>
        <li>In the MOSFET view, sweep VDS at fixed VGS: the operating point climbs the triode slope, crosses the gold VDS = VGS − Vth curve and then runs flat.</li>
        <li>Step VGS up by 0.5 V at a time: the saturated current grows with the square of the overdrive, so the curves spread apart as VGS rises.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Driving relays and LEDs", detail: "A 2N3904 with a base resistor lets a microcontroller pin switch tens of milliamps; add a flyback diode for a relay coil." },
    { title: "Low-side MOSFET switches", detail: "Logic-level MOSFETs switch motors, solenoids and LED strips from a GPIO, with almost no gate current and low RDS(on)." },
    { title: "Amplifiers", detail: "Biased in the BJT active region or MOSFET saturation, a small input change produces a larger output change: gain from gm·R." },
    { title: "Level shifting", detail: "A small MOSFET such as a BSS138 with two pull-ups forms the common bidirectional 3.3 V ↔ 5 V I²C level shifter." },
  ],
  assumptions: [
    "BJT: constant VBE(on) = 0.7 V and VCE(sat) = 0.2 V; β constant (it is not, in reality); no leakage or Early effect.",
    "MOSFET: long-channel square law, λ = 0, no subthreshold conduction, body tied to source.",
    "DC operating points only; no capacitances or switching transients.",
  ],
};
