"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import { Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";
import { capacitorEnergy, rcCharge, rcDischarge, rcTau } from "@/lib/nexus/ac";
import { formatSI } from "@/lib/nexus/units";
import { Battery, Cell, Choice, CurrentArrow, LabFrame, Marker, Plot, Resistor, Wire, niceTicks, sample, siAxis, useAnimationTime } from "../lab-kit";
import type { LessonContent } from "../types";

const TAUS = [1, 2, 3, 4, 5];

/**
 * Plays a time cursor (in units of τ) from where it is to `max` at 1 τ per second of animation time. The clock only
 * runs while playing, on screen and with motion allowed; the values at the cursor are always computed, never animated.
 */
export function usePlayback(ref: RefObject<Element | null>, cursor: number, setCursor: (n: number) => void, max = 5) {
  const [playing, setPlaying] = useState(false);
  const [origin, setOrigin] = useState<{ t: number; from: number } | null>(null);
  const reduced = useReducedMotion();
  const { t } = useAnimationTime(ref, playing);
  useEffect(() => {
    if (!playing || !origin) return;
    const n = origin.from + (t - origin.t);
    if (n >= max) {
      setCursor(max);
      setPlaying(false);
    } else setCursor(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);
  const toggle = () => {
    if (playing) return setPlaying(false);
    const from = cursor >= max - 1e-6 ? 0 : cursor;
    setCursor(from);
    setOrigin({ t, from });
    setPlaying(true);
  };
  return { playing, reduced, toggle, stop: () => setPlaying(false) };
}

export function PlayButton({ playing, reduced, onClick }: { playing: boolean; reduced: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={reduced}
      aria-pressed={playing}
      title={reduced ? "Playback is off while reduced motion is on: drag the time slider instead" : undefined}
      className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-transparent px-3 font-[family-name:var(--font-mono)] text-[11.5px] uppercase tracking-[0.08em] text-[var(--muted)] transition-colors hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:text-[var(--fg)]"
    >
      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
        {playing ? <path d="M1.5 1h2.5v8H1.5zM6 1h2.5v8H6z" fill="currentColor" /> : <path d="M1.5 1 9 5l-7.5 4z" fill="currentColor" />}
      </svg>
      {playing ? "Pause" : "Play"}
    </button>
  );
}

type Mode = "charge" | "discharge";

function RcLab() {
  const [mode, setMode] = useState<Mode>("charge");
  const [r, setR] = useState(10e3);
  const [c, setC] = useState(100e-6);
  const [vs, setVs] = useState(9);
  const [cursor, setCursor] = useState(1);
  const f = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const play = usePlayback(ref, cursor, setCursor);

  const tau = rcTau(r, c);
  const vAt = (t: number) => (mode === "charge" ? rcCharge(vs, t, tau) : rcDischarge(vs, t, tau));
  // Charging: i = (Vs − vC)/R into the + plate. Discharging (switch to the bottom rail): i = −vC/R, out of the + plate.
  const iAt = (t: number) => (mode === "charge" ? (vs - vAt(t)) / r : -vAt(t) / r);
  const t = cursor * tau;
  const vc = vAt(t);
  const i = iAt(t);
  const q = c * vc;
  const e = capacitorEnergy(c, vc);
  const eFull = capacitorEnergy(c, vs);
  const frac = (k: number) => (mode === "charge" ? rcCharge(1, k * tau, tau) : rcDischarge(1, k * tau, tau));

  const tx = siAxis(5 * tau, "s");
  const xTicks = niceTicks(0, 5 * tau, 5);
  const vTicks = niceTicks(0, vs, 4);
  const iMax = vs / r;
  const ia = siAxis(iMax, "A");
  const iTicks = mode === "charge" ? niceTicks(0, iMax, 3) : niceTicks(-iMax, 0, 3);
  const rText = formatSI(r, "Ω", 3).text;
  const cText = formatSI(c, "F", 3).text;
  const level = Math.max(0, Math.min(1, vc / vs));

  return (
    <LabFrame
      fig="FIG. 6 · RC transient"
      title={mode === "charge" ? "Charging a capacitor through R" : "Discharging a capacitor through R"}
      toolbar={
        <>
          <Choice label="Switch position" value={mode} options={[{ v: "charge", label: "Charge" }, { v: "discharge", label: "Discharge" }]} onChange={(m) => { play.stop(); setMode(m); }} />
          <PlayButton playing={play.playing} reduced={play.reduced} onClick={play.toggle} />
        </>
      }
      footnote="Ideal source, resistor and capacitor (no ESR or leakage). Discharge starts from a capacitor fully charged to Vs. Play sweeps the time cursor at one τ per second; every value is computed at the cursor from v = Vs(1 − e^(−t/τ)) or v = Vs·e^(−t/τ)."
      readouts={
        <>
          <Cell label="τ = RC" value={f(tau, "s")} tone="accent" />
          <Cell label="v_C(t)" value={f(vc, "V")} tone="accent" note={`${Number((level * 100).toFixed(1))} % of Vs`} />
          <Cell label="i(t)" value={f(i, "A")} note={mode === "discharge" ? "negative: out of the + plate" : undefined} />
          <Cell label="Charge Q = C·v" value={f(q, "C")} />
          <Cell label="Energy ½Cv²" value={f(e, "J")} />
          <Cell label="At full charge" value={f(eFull, "J")} tone="muted" />
        </>
      }
      controls={
        <>
          <Slider label="Resistance R" value={r} min={100} max={1e6} log onChange={(x) => setR(Number(x.toPrecision(3)))} display={rText} />
          <Slider label="Capacitance C" value={c} min={1e-9} max={1e-3} log onChange={(x) => setC(Number(x.toPrecision(3)))} display={cText} />
          <Slider label="Supply Vs" value={vs} min={1} max={24} step={0.5} onChange={(x) => setVs(Math.round(x * 2) / 2)} display={`${vs.toFixed(1)} V`} />
          <Slider label="Time t" value={cursor} min={0} max={5} step={0.01} onChange={(x) => { play.stop(); setCursor(x); }} display={`${cursor.toFixed(2)} τ = ${f(t, "s", 3)}`} />
        </>
      }
    >
      <div ref={ref}>
        <svg viewBox="0 0 400 156" className="block h-auto w-full" role="img" aria-label={`RC circuit, switch in the ${mode} position. R ${rText}, C ${cText}. At ${cursor.toFixed(2)} time constants the capacitor is at ${f(vc, "V")}.`} style={{ fontFamily: "var(--font-mono)" }}>
          {/* battery + to contact A; contact B to the bottom rail; common to R */}
          <Wire d="M70 62V30H118" />
          <Wire d="M118 62V138" />
          <Wire d="M70 106V138H296V96" />
          <Wire d="M150 30H166M274 30H296V86" />
          <Battery x={70} y1={62} y2={106} label="Vs" value={`${vs.toFixed(1)} V`} />
          <circle cx="118" cy="30" r="3" fill="#c7d0de" />
          <circle cx="118" cy="62" r="3" fill="#c7d0de" />
          <circle cx="150" cy="30" r="3" fill="#c7d0de" />
          <line x1="150" y1="30" x2={mode === "charge" ? 121 : 121} y2={mode === "charge" ? 30 : 60} stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
          <text x="134" y={mode === "charge" ? 20 : 54} textAnchor="middle" fontSize="11" fill="var(--muted)">{mode === "charge" ? "A" : "B"}</text>
          <Resistor x1={166} y1={30} x2={274} y2={30} label="R" value={rText} labelSide="below" />
          {/* capacitor: plates and a fill gauge for v_C / Vs */}
          <line x1="278" x2="314" y1="86" y2="86" stroke="#c7d0de" strokeWidth="2.4" />
          <line x1="278" x2="314" y1="96" y2="96" stroke="#c7d0de" strokeWidth="2.4" />
          <rect x="278" y="87.5" width="36" height="7" fill="var(--accent)" opacity={0.08 + 0.5 * level} />
          <text x="274" y="84" textAnchor="end" fontSize="12" fill="var(--gold)">+</text>
          <text x="322" y="84" fontSize="12.5" fill="var(--fg)">C</text>
          <text x="322" y="100" fontSize="12" fill="var(--muted)">{cText}</text>
          <rect x="384" y="54" width="9" height="72" rx="2" fill="none" stroke="#2a3550" />
          <rect x="384" y={54 + 72 * (1 - level)} width="9" height={72 * level} rx="2" fill="var(--accent)" opacity="0.75" />
          <text x="388" y="48" textAnchor="middle" fontSize="11" fill="var(--muted)">v_C</text>
          {Math.abs(i) > 1e-15 && <CurrentArrow x={220} y={30} angle={i > 0 ? 0 : 180} label={`i = ${f(Math.abs(i), "A", 3)}`} labelDy={-10} />}
          <text x="200" y="152" textAnchor="middle" fontSize="11" fill="var(--muted)">{mode === "charge" ? "A: Vs charges C through R" : "B: C discharges through R"}</text>
        </svg>
        <div className="border-t border-[var(--border)] px-1">
          <Plot
            height={210}
            x={{ min: 0, max: 5 * tau, ticks: xTicks, format: tx.tick, label: `Time t (${tx.unit})` }}
            y={{ min: 0, max: Math.max(vs, vTicks[vTicks.length - 1]) * 1.04, ticks: vTicks, format: (v) => `${v}`, label: "v_C (V)" }}
            series={[{ id: "v", points: sample(vAt, 0, 5 * tau), colour: "var(--accent)", width: 2.2 }]}
            ariaLabel={`Capacitor voltage against time over five time constants; τ = ${f(tau, "s")}.`}
          >
            {({ sx, sy, top, bottom }) => (
              <g>
                {TAUS.map((k) => {
                  const p = frac(k);
                  return (
                    <g key={k}>
                      <line x1={sx(k * tau)} x2={sx(k * tau)} y1={top} y2={bottom} stroke="#6366f1" strokeOpacity="0.55" strokeDasharray="3 4" />
                      <text x={sx(k * tau) - 3} y={top + 11} textAnchor="end" fontSize="11" fill="#a5b4fc">{k}τ</text>
                      <circle cx={sx(k * tau)} cy={sy(vs * p)} r="2.6" fill="#a5b4fc" />
                      <text x={sx(k * tau) - 4} y={sy(vs * p) + (mode === "charge" ? 16 : -8)} textAnchor="end" fontSize="11" fill="var(--fg)" style={{ paintOrder: "stroke" }} stroke="#03060c" strokeWidth="3">
                        {(p * 100).toFixed(1)} %
                      </text>
                    </g>
                  );
                })}
                <line x1={sx(t)} x2={sx(t)} y1={top} y2={bottom} stroke="var(--accent)" strokeOpacity="0.5" />
                <Marker x={sx(t)} y={sy(vc)} />
              </g>
            )}
          </Plot>
          <Plot
            height={150}
            pad={{ l: 42, r: 12, t: 10, b: 30 }}
            x={{ min: 0, max: 5 * tau, ticks: xTicks, format: tx.tick, label: "" }}
            y={{ min: mode === "charge" ? 0 : -iMax * 1.05, max: mode === "charge" ? iMax * 1.05 : 0, ticks: iTicks, format: ia.tick, label: `i (${ia.unit})` }}
            series={[{ id: "i", points: sample(iAt, 0, 5 * tau), colour: "var(--gold)", width: 2 }]}
            ariaLabel={`Current against time: starts at ${mode === "charge" ? "" : "minus "}${f(iMax, "A")} and decays with the same τ.`}
          >
            {({ sx, sy, top, bottom }) => (
              <g>
                <line x1={sx(t)} x2={sx(t)} y1={top} y2={bottom} stroke="var(--accent)" strokeOpacity="0.5" />
                <Marker x={sx(t)} y={sy(i)} colour="var(--gold)" />
              </g>
            )}
          </Plot>
        </div>
      </div>
    </LabFrame>
  );
}

export const capacitorsCharging: LessonContent = {
  Lab: RcLab,
  concept: (
    <>
      <p>
        A capacitor is two conductors separated by an insulator, the <strong>dielectric</strong>. Push current into it and electrons pile up on one plate while the same
        number leave the other: the plates hold equal and opposite charges +Q and −Q, and an electric field builds in the dielectric between them. No charge crosses the
        dielectric; the current that seems to flow &ldquo;through&rdquo; a capacitor is charge arriving at one plate and leaving the other.
      </p>
      <p>
        The charge stored is proportional to the voltage across it, Q = C·V. The constant C is the <strong>capacitance</strong>, in farads (1 F = 1 C/V). Practical values
        run from picofarads (ceramic chips in RF circuits) to thousands of microfarads (aluminium electrolytics in power supplies), and supercapacitors reach farads.
      </p>
      <h3>Voltage cannot jump</h3>
      <p>
        Because i = C·dv/dt, changing a capacitor&apos;s voltage instantly would need infinite current. So when a discharged capacitor is switched onto a supply through a
        resistor, at t = 0 it is still at 0 V and the whole supply appears across the resistor: the current starts at Vs/R. As charge arrives the capacitor voltage rises,
        the voltage left across R falls, and so does the current. The result is an exponential approach to Vs.
      </p>
      <h3>The time constant</h3>
      <p>
        The product τ = R·C, in seconds, sets the pace. After one τ the capacitor has covered 63.2 % of the remaining distance; after 5τ it is within 1 % (99.3 %), which
        engineers usually treat as &ldquo;fully charged&rdquo;. Discharging through R is the mirror image: the voltage falls to 36.8 % of its start after one τ. With
        constant DC applied and the transient over, no current flows: an ideal capacitor is an open circuit at DC.
      </p>
      <h3>Energy</h3>
      <p>
        The stored energy, ½·C·V², lives in the electric field. Charging from an ideal source through any resistance, the source supplies Q·Vs = C·Vs² while the capacitor
        keeps ½·C·Vs²: the other half is always dissipated in the resistor, whatever its value.
      </p>
      <p>
        Real capacitors add a series resistance (ESR), leakage current, a voltage rating not to exceed, a tolerance that is often ±20 % for electrolytics, and polarity:
        electrolytic and tantalum parts must be connected + to +.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Charge">Q = C · V   [C] = [F]·[V]</Equation>
      <Equation label="Current">i = C · dv/dt   [A]</Equation>
      <p className="mt-3">Current is set by how fast the voltage changes, not by the voltage itself.</p>
      <Equation label="Time constant">τ = R · C   [s] = [Ω]·[F]</Equation>
      <Equation label="Charging from 0 V">v_C(t) = Vs · (1 − e^(−t/τ)),  i(t) = (Vs/R) · e^(−t/τ)</Equation>
      <Equation label="Discharging from V₀">v_C(t) = V₀ · e^(−t/τ),  i(t) = −(V₀/R) · e^(−t/τ)</Equation>
      <p className="mt-3">
        The sign of i in discharge means the current leaves the + plate, the opposite way to charging. Time to reach a fraction x of the final value:{" "}
        <code>t = −τ·ln(1 − x)</code>.
      </p>
      <Equation label="Energy">E = ½ · C · V²   [J]</Equation>
    </>
  ),
  explore: (
    <>
      <p>The figure solves the RC step response at the time cursor. Play sweeps the cursor; the curve and every readout come from the exponential above.</p>
      <ul>
        <li>Read the percentages at 1τ to 5τ. They do not change when you move R, C or Vs: only τ, the time scale, does.</li>
        <li>Double R or double C: τ doubles and the whole curve stretches in time. The initial current Vs/R depends on R alone.</li>
        <li>Switch to discharge and watch the current go negative: the same charge flows back out through R.</li>
        <li>Compare the energy at 1τ with the full-charge energy: at 63.2 % of the voltage the capacitor holds only about 40 % of the energy, because E ∝ v².</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Supply decoupling", detail: "A 100 nF ceramic next to every IC supply pin delivers the fast current spikes the chip draws, so the supply rail stays steady." },
    { title: "Timing", detail: "The 555 timer and simple power-on reset circuits time intervals by comparing an RC charging voltage with a threshold." },
    { title: "Debouncing", detail: "An RC on a push-button input smooths contact bounce lasting a few milliseconds; τ is chosen longer than the bounce." },
    { title: "Reservoir capacitors", detail: "After a rectifier, a large electrolytic holds the DC rail up between the peaks of the AC waveform; its size sets the ripple." },
  ],
  assumptions: ["Ideal capacitor: no ESR, no leakage, capacitance independent of voltage.", "Ideal DC source with no internal resistance; the switch moves instantly at t = 0.", "Discharge starts from v_C = Vs."],
};
