"use client";

import { useState } from "react";

import { Equation, Slider } from "@/components/originkit/ui/shell/controls";
import { FROM_NAND, GATES, HC74_5V, classifyInput, evaluateGate, gateById, truthTable, type Bit, type GateId, type InputReading } from "@/lib/nexus/learn/logic";
import { Cell, Choice, LabFrame } from "../lab-kit";
import type { LessonContent } from "../types";

type Mode = "bits" | "volts";

const HI = "var(--accent)";
const LO = "#3a4660";

/** Where the gate body ends on the right (before any inversion bubble). */
const BODY_END: Record<GateId, number> = { and: 250, nand: 250, or: 256, nor: 256, xor: 256, xnor: 256, not: 236 };
const INVERTED: Record<GateId, boolean> = { and: false, or: false, xor: false, not: true, nand: true, nor: true, xnor: true };

function GateBody({ id }: { id: GateId }) {
  const stroke = { stroke: "#c7d0de", strokeWidth: 1.8, fill: "rgba(242,245,250,0.03)", strokeLinejoin: "round" as const };
  if (id === "not") return <path d="M160 52L236 90L160 128Z" {...stroke} />;
  if (id === "and" || id === "nand") return <path d="M150 40H200A50 50 0 0 1 200 140H150Z" {...stroke} />;
  // OR family: concave back, two curves meeting at a point.
  return (
    <g>
      <path d="M145 40Q215 42 256 90Q215 138 145 140Q178 90 145 40Z" {...stroke} />
      {(id === "xor" || id === "xnor") && <path d="M133 40Q166 90 133 140" fill="none" stroke="#c7d0de" strokeWidth="1.8" />}
    </g>
  );
}

/** x where an input wire meets the gate's back edge at a given y. */
function inputEnd(id: GateId, y: number): number {
  if (id === "not") return 160;
  if (id === "and" || id === "nand") return 150;
  // Back curve of the OR shape: quadratic from (145,40) via (178,90) to (145,140). Its y(t) = 40 + 100·t exactly.
  const t = (y - 40) / 100;
  return 145 + 2 * 33 * t * (1 - t);
}

function LogicLab() {
  const [gate, setGate] = useState<GateId>("nand");
  const [a, setA] = useState<Bit>(1);
  const [b, setB] = useState<Bit>(1);
  const [mode, setMode] = useState<Mode>("bits");
  const [va, setVa] = useState(2.5);

  const g = gateById(gate);
  const reading: InputReading = mode === "volts" ? classifyInput(va, HC74_5V) : a ? "high" : "low";
  const aBit: Bit | null = reading === "undefined" ? null : reading === "high" ? 1 : 0;
  // With A undefined, the output is still known if it is the same for A = 0 and A = 1 (e.g. AND with B = 0).
  const out0 = evaluateGate(gate, 0, b);
  const out1 = evaluateGate(gate, 1, b);
  const out: Bit | null = aBit !== null ? evaluateGate(gate, aBit, b) : out0 === out1 ? out0 : null;
  const rows = truthTable(gate);
  const two = g.inputs === 2;

  const yA = two ? 65 : 90;
  const yB = 115;
  const end = BODY_END[gate];
  const outStart = INVERTED[gate] ? end + 12 : end;
  const wire = (bit: Bit | null) => (bit === null ? "var(--gold)" : bit ? HI : LO);

  return (
    <LabFrame
      fig="FIG. 10 · Logic gates"
      title={`${g.name} gate`}
      origin={null}
      toolbar={<Choice label="Gate" value={gate} onChange={setGate} options={GATES.map((x) => ({ v: x.id, label: x.name }))} />}
      footnote={`Input thresholds: ${HC74_5V.note} Between VIL(max) and VIH(min) the input is not guaranteed to read either way, and a CMOS input held there can draw extra supply current.`}
      readouts={
        <>
          <Cell label="Expression" value={g.expression} tone="accent" />
          <Cell label="Output Y" value={out === null ? "? (not guaranteed)" : out ? "1 (HIGH)" : "0 (LOW)"} tone={out === null ? "gold" : out ? "accent" : "muted"} />
          <Cell label="From 2-input NANDs" value={`${FROM_NAND[gate].count} gate${FROM_NAND[gate].count > 1 ? "s" : ""}`} note="NAND is universal" />
        </>
      }
      controls={
        <>
          <div className="flex flex-col gap-2 @min-[420px]:col-span-2">
            <Choice label="Drive input A with" value={mode} onChange={setMode} options={[{ v: "bits", label: "Logic levels" }, { v: "volts", label: "A voltage (74HC, 5 V)" }]} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Inputs">
              {mode === "bits" && (
                <button type="button" aria-pressed={a === 1} onClick={() => setA(a ? 0 : 1)} className="btn btn-ghost h-10! px-4! font-[family-name:var(--font-mono)] text-[13px]! aria-pressed:border-[var(--accent)]! aria-pressed:text-[var(--accent)]!">
                  A = {a}
                </button>
              )}
              {two && (
                <button type="button" aria-pressed={b === 1} onClick={() => setB(b ? 0 : 1)} className="btn btn-ghost h-10! px-4! font-[family-name:var(--font-mono)] text-[13px]! aria-pressed:border-[var(--accent)]! aria-pressed:text-[var(--accent)]!">
                  B = {b}
                </button>
              )}
            </div>
          </div>
          {mode === "volts" && (
            <div className="@min-[420px]:col-span-2">
              <Slider label="Input A voltage" value={va} min={0} max={5} step={0.05} onChange={(x) => setVa(Math.round(x * 100) / 100)} display={`${va.toFixed(2)} V · ${reading === "undefined" ? "undefined" : reading.toUpperCase()}`} />
            </div>
          )}
        </>
      }
    >
      <svg viewBox="0 0 400 180" className="block h-auto w-full" role="img" aria-label={`${g.name} gate. A ${aBit === null ? "undefined" : aBit}${two ? `, B ${b}` : ""}; output ${out === null ? "not guaranteed" : out}.`} style={{ fontFamily: "var(--font-mono)" }}>
        {/* inputs */}
        <path d={`M56 ${yA}H${inputEnd(gate, yA)}`} stroke={wire(aBit)} strokeWidth="2.2" />
        <text x={20} y={yA + 4} fontSize="13" fill="var(--fg)">A</text>
        <text x={36} y={yA + 4} fontSize="12" fill={wire(aBit)}>{aBit === null ? "?" : aBit}</text>
        {two && (
          <>
            <path d={`M56 ${yB}H${inputEnd(gate, yB)}`} stroke={wire(b)} strokeWidth="2.2" />
            <text x={20} y={yB + 4} fontSize="13" fill="var(--fg)">B</text>
            <text x={36} y={yB + 4} fontSize="12" fill={wire(b)}>{b}</text>
          </>
        )}
        <GateBody id={gate} />
        {INVERTED[gate] && <circle cx={end + 6} cy={90} r={6} fill="#03060c" stroke="#c7d0de" strokeWidth="1.8" />}
        <text x={gate === "not" ? 184 : 196} y={95} textAnchor="middle" fontSize="12" fill="var(--muted)">{g.name}</text>
        {/* output and lamp */}
        <path d={`M${outStart} 90H330`} stroke={wire(out)} strokeWidth="2.2" />
        <circle cx={350} cy={90} r={22} fill={out === 1 ? HI : "transparent"} opacity={out === 1 ? 0.18 : 1} />
        <circle cx={350} cy={90} r={14} fill={out === 1 ? HI : out === null ? "var(--gold-soft)" : "#0c1220"} stroke={out === null ? "var(--gold)" : out ? HI : "#2a3550"} strokeWidth="1.8" />
        <text x={350} y={95} textAnchor="middle" fontSize="13" fill={out === 1 ? "#03141a" : out === null ? "var(--gold)" : "var(--muted)"}>{out === null ? "?" : out}</text>
        <text x={350} y={130} textAnchor="middle" fontSize="12" fill="var(--fg)">Y</text>
        <text x={200} y={168} textAnchor="middle" fontSize="12" fill="var(--muted)">{g.rule}</text>
      </svg>

      {mode === "volts" && (
        <svg viewBox="0 0 400 66" className="block h-auto w-full border-t border-[var(--border)]" role="img" aria-label={`Input A at ${va.toFixed(2)} volts reads ${reading}. LOW up to ${HC74_5V.vilMax} volts, HIGH from ${HC74_5V.vihMin} volts.`} style={{ fontFamily: "var(--font-mono)" }}>
          {(() => {
            const x0 = 24, x1 = 376;
            const sx = (v: number) => x0 + (v / HC74_5V.vcc) * (x1 - x0);
            return (
              <g>
                <rect x={x0} y={16} width={sx(HC74_5V.vilMax) - x0} height={14} rx="3" fill="#6366f1" opacity="0.5" />
                <rect x={sx(HC74_5V.vilMax)} y={16} width={sx(HC74_5V.vihMin) - sx(HC74_5V.vilMax)} height={14} fill="var(--gold)" opacity="0.22" />
                <rect x={sx(HC74_5V.vihMin)} y={16} width={x1 - sx(HC74_5V.vihMin)} height={14} rx="3" fill="var(--accent)" opacity="0.4" />
                <text x={(x0 + sx(HC74_5V.vilMax)) / 2} y={11} textAnchor="middle" fontSize="11" fill="#a5b4fc">LOW</text>
                <text x={(sx(HC74_5V.vilMax) + sx(HC74_5V.vihMin)) / 2} y={11} textAnchor="middle" fontSize="11" fill="var(--gold)">undefined</text>
                <text x={(sx(HC74_5V.vihMin) + x1) / 2} y={11} textAnchor="middle" fontSize="11" fill="var(--accent)">HIGH</text>
                {[0, HC74_5V.vilMax, HC74_5V.vihMin, HC74_5V.vcc].map((v) => (
                  <text key={v} x={sx(v)} y={46} textAnchor="middle" fontSize="11" fill="var(--muted)">{v} V</text>
                ))}
                <line x1={sx(va)} x2={sx(va)} y1={10} y2={36} stroke="var(--fg)" strokeWidth="2" />
                <text x={200} y={62} textAnchor="middle" fontSize="11" fill="var(--muted)">typical 74HC datasheet values at VCC = 5 V</text>
              </g>
            );
          })()}
        </svg>
      )}

      <div className="overflow-x-auto border-t border-[var(--border)] px-3 py-2">
        <table className="w-full border-collapse text-center font-[family-name:var(--font-mono)] text-[13px] tabular-nums">
          <caption className="pb-1 text-left text-[11.5px] text-[var(--muted)]">Truth table · {g.expression}</caption>
          <thead>
            <tr className="text-[var(--muted)]">
              <th scope="col" className="py-1 font-normal">A</th>
              {two && <th scope="col" className="py-1 font-normal">B</th>}
              <th scope="col" className="py-1 font-normal">Y</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const matchB = !two || r.inputs[1] === b;
              const current = matchB && (aBit === null ? true : r.inputs[0] === aBit);
              return (
                <tr key={r.inputs.join("")} aria-current={current ? "true" : undefined} className={current ? (aBit === null ? "bg-[var(--gold-soft)] text-[var(--fg)]" : "bg-[rgba(34,211,238,0.1)] text-[var(--fg)]") : "text-[var(--muted)]"}>
                  {r.inputs.map((x, i) => (
                    <td key={i} className="py-1">{x}</td>
                  ))}
                  <td className={`py-1 ${r.out ? "text-[var(--accent)]" : ""}`}>{r.out}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </LabFrame>
  );
}

export const logicGates: LessonContent = {
  Lab: LogicLab,
  concept: (
    <>
      <p>
        Digital electronics represents information with just two states, written 0 and 1, LOW and HIGH, or false and true. A <strong>logic gate</strong> is a circuit
        whose output state is a fixed Boolean function of its input states. Everything from a calculator to a CPU is built from a handful of these functions,
        repeated millions or billions of times.
      </p>
      <h3>The basic gates</h3>
      <p>
        <strong>AND</strong> is HIGH only when all its inputs are HIGH; <strong>OR</strong> is HIGH when any input is; <strong>NOT</strong> (an inverter) gives the
        opposite of its single input. Putting an inversion after AND and OR gives <strong>NAND</strong> and <strong>NOR</strong>; on the schematic the inversion is the
        small circle (&ldquo;bubble&rdquo;) at the output. <strong>XOR</strong> (exclusive OR) is HIGH when its inputs differ and <strong>XNOR</strong> when they are
        equal, which makes XOR a 1-bit adder&apos;s sum and XNOR a 1-bit equality detector.
      </p>
      <p>
        A <strong>truth table</strong> lists the output for every combination of inputs: 2ⁿ rows for n inputs. Two circuits with the same truth table are logically
        identical, however differently they are built.
      </p>
      <h3>Boolean algebra and universality</h3>
      <p>
        Boolean algebra writes the gates as operations: A·B for AND, A + B for OR, Ā for NOT, A ⊕ B for XOR. Its rules let you simplify circuits; the most useful are{" "}
        <strong>De Morgan&apos;s theorems</strong>, ¬(A·B) = Ā + B̄ and ¬(A + B) = Ā·B̄, which say a NAND is an OR with inverted inputs and a NOR is an AND with
        inverted inputs. NAND alone (and NOR alone) is <strong>universal</strong>: tie a NAND&apos;s inputs together and it is an inverter, and from NOT and NAND you can
        make AND, OR and therefore any function. That is one reason the 74HC00 quad NAND is such a common part.
      </p>
      <h3>Real logic levels</h3>
      <p>
        A real gate sees voltages, not numbers. A family&apos;s datasheet guarantees which voltages read as which state: any input at or above V<sub>IH(min)</sub> is
        read as HIGH and any at or below V<sub>IL(max)</sub> as LOW. In between, the result is not guaranteed. For 74HC CMOS logic at V<sub>CC</sub> = 5 V the typical
        datasheet values are V<sub>IH(min)</sub> = 3.5 V and V<sub>IL(max)</sub> = 1.5 V (70 % and 30 % of the supply). This is why a 3.3 V microcontroller cannot
        reliably drive a 74HC gate powered from 5 V, and why 74HCT parts, with TTL-compatible inputs (V<sub>IH(min)</sub> = 2.0 V), exist.
      </p>
      <p>
        Inside a CMOS gate, complementary p-channel and n-channel MOSFETs connect the output either to V<sub>CC</sub> or to ground, never both in steady state, so a
        static CMOS gate draws almost no supply current. A two-input NAND needs just four transistors. Unused CMOS inputs must be tied HIGH or LOW: a floating input
        can drift into the undefined band, where both transistors partly conduct.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="AND">Y = A · B</Equation>
      <Equation label="OR">Y = A + B</Equation>
      <Equation label="NOT">Y = Ā</Equation>
      <Equation label="XOR">Y = A ⊕ B = A·B̄ + Ā·B</Equation>
      <Equation label="De Morgan">¬(A · B) = Ā + B̄,   ¬(A + B) = Ā · B̄</Equation>
      <p className="mt-3">These are Boolean, not arithmetic: + means OR and · means AND, and 1 + 1 = 1.</p>
      <Equation label="74HC at 5 V">LOW: V_in ≤ V_IL(max) = 1.5 V,   HIGH: V_in ≥ V_IH(min) = 3.5 V</Equation>
      <p className="mt-3">
        Typical 74HC datasheet values at V<sub>CC</sub> = 5 V, in volts. Check the datasheet of the exact part and supply voltage: the limits scale with V<sub>CC</sub>.
      </p>
    </>
  ),
  explore: (
    <>
      <p>The figure evaluates the selected gate for the inputs you set, and the truth table highlights the row you are on.</p>
      <ul>
        <li>Step through the gates with A = B = 1, then A = B = 0: compare AND with NAND and OR with NOR. Each inverted gate&apos;s column is the opposite of its partner&apos;s.</li>
        <li>Pick XOR and toggle the inputs: the lamp lights only when A and B differ.</li>
        <li>Switch input A to &ldquo;A voltage&rdquo; and sweep it from 0 to 5 V. Between 1.5 V and 3.5 V the input is undefined and the output shows &ldquo;?&rdquo;.</li>
        <li>Still in the undefined band, choose AND and set B = 0: the output is a guaranteed 0, because AND with a LOW input is LOW whatever A does.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Half adder", detail: "Sum = A ⊕ B and carry = A · B: one XOR and one AND add two bits, the start of every binary adder." },
    { title: "Address decoding", detail: "NAND and NOR gates combine address lines so that exactly one memory or peripheral chip is selected at a time." },
    { title: "Parity and error checks", detail: "A chain of XOR gates outputs 1 when an odd number of bits are set: the parity bit on serial links and in memory." },
    { title: "Glue logic", detail: "A single 74HC00 can invert an enable signal, gate a clock or combine two interrupt lines between chips." },
  ],
  assumptions: [
    "Ideal Boolean gates: no propagation delay, rise/fall times or fan-out limits.",
    "Input thresholds are typical 74HC datasheet values at VCC = 5 V; other families and supply voltages differ.",
  ],
};
