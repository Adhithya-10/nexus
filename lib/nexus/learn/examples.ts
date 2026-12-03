// Worked examples for the ten lessons. Every number in the text is computed here by lib/nexus functions, never typed
// in, and the raw values are returned too so tests can check them. Pure TypeScript, no React, no DOM.

import { capacitorEnergy, rcCharge, rcTau, rlRise, rlTau, inductorEnergy, timeToFraction } from "../ac.ts";
import { currentFrom, parallelResistance, powerIR, powerVR, seriesNearest, seriesResistance, E12 } from "../circuit.ts";
import { decodeBands, encodeResistance, COLOURS } from "../colour-code.ts";
import { fmt } from "../units.ts";
import { COPPER_ELECTRON_DENSITY, RESISTIVITY, chargeMoved, driftVelocity, electronsPerSecond, resistanceOfConductor } from "./fundamentals.ts";
import { solveTwoLoop } from "./kirchhoff.ts";
import { FROM_NAND, HC74_5V, classifyInput, evaluateGate, type Bit } from "./logic.ts";
import { LED_COLOURS, bjtOperatingPoint, ledDesign, mosfetLowSide, mosfetRdsOn } from "./semiconductors.ts";

export type WorkedStep = {
  /** What this step does, in words. */
  readonly text: string;
  /** The substitution, e.g. "I = 9 V / 470 Ω". */
  readonly working?: string;
  /** The result of the step. */
  readonly result?: string;
};

export type WorkedExample = {
  readonly problem: string;
  readonly given: ReadonlyArray<string>;
  readonly steps: ReadonlyArray<WorkedStep>;
  readonly answer: string;
  /** Raw SI results, for tests. */
  readonly values: Readonly<Record<string, number>>;
};

const pct = (x: number, digits = 3) => `${Number((x * 100).toPrecision(digits))} %`;

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
/** 1.248e19 → "1.248 × 10¹⁹". */
export function sci(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return "—";
  const [m, e] = v.toExponential(digits - 1).split("e");
  const exp = Number(e);
  return exp === 0 ? m : `${m} × 10${String(exp).replace(/./g, (c) => SUP[c] ?? c)}`;
}

function vcr(): WorkedExample {
  const i = 2, area = 0.5e-6, t = 3600, length = 1;
  const q = chargeMoved(i, t);
  const n = electronsPerSecond(i);
  const v = driftVelocity(i, area);
  const r = resistanceOfConductor(RESISTIVITY.copper, length, area);
  const drop = i * r;
  return {
    problem: "A charging cable's copper conductor has a 0.5 mm² cross-section and carries a steady 2 A for one hour. How much charge passes, how many electrons pass each second, how fast do they drift, and how much voltage is lost along each metre?",
    given: ["I = 2 A", "A = 0.5 mm² = 0.5 × 10⁻⁶ m²", "t = 1 h = 3600 s", `Copper: n = ${sci(COPPER_ELECTRON_DENSITY, 3)} m⁻³, ρ = ${sci(RESISTIVITY.copper, 3)} Ω·m (20 °C)`],
    steps: [
      { text: "Charge is current multiplied by time.", working: "Q = I·t = 2 A × 3600 s", result: fmt(q, "C") },
      { text: "Each electron carries e = 1.602 × 10⁻¹⁹ C, so divide the current by e.", working: "N = I / e = 2 / 1.602×10⁻¹⁹", result: `${sci(n)} electrons/s` },
      { text: "Drift speed from I = n·e·A·v.", working: `v = I / (n·e·A) = 2 / (${sci(COPPER_ELECTRON_DENSITY, 3)} × 1.602 × 10⁻¹⁹ × 0.5 × 10⁻⁶)`, result: `${fmt(v, "m/s", 3)}` },
      { text: "Resistance of one metre of the conductor.", working: "R = ρ·L / A = 1.68×10⁻⁸ × 1 / 0.5×10⁻⁶", result: fmt(r, "Ω", 3) },
      { text: "Voltage dropped along that metre (Ohm's law).", working: `V = I·R = 2 A × ${fmt(r, "Ω", 3)}`, result: fmt(drop, "V", 3) },
    ],
    answer: `${fmt(q, "C")} passes in the hour, about ${sci(n, 3)} electrons every second, yet they drift at only ${fmt(v, "m/s", 3)}. Each metre of conductor drops ${fmt(drop, "V", 3)}.`,
    values: { q, n, v, r, drop },
  };
}

function ohms(): WorkedExample {
  const v = 9, r = 470, rating = 0.25;
  const i = currentFrom(v, r);
  const p = powerVR(v, r);
  const rMin = (v * v) / rating;
  return {
    problem: "A 9 V battery is connected across a 470 Ω resistor. Find the current and the power. Is a ¼ W resistor adequate, and what is the smallest resistance a ¼ W part could take from 9 V?",
    given: ["V = 9 V", "R = 470 Ω", "Rating = 0.25 W"],
    steps: [
      { text: "Current from Ohm's law.", working: "I = V / R = 9 V / 470 Ω", result: fmt(i, "A") },
      { text: "Power dissipated as heat.", working: "P = V² / R = 81 / 470", result: fmt(p, "W") },
      { text: "Compare with the rating (designers keep P well under it, often at half or less).", working: `${fmt(p, "W")} / 0.25 W`, result: pct(p / rating) },
      { text: "Smallest resistance that keeps P ≤ 0.25 W at 9 V.", working: "R ≥ V² / P = 81 / 0.25", result: fmt(rMin, "Ω") },
    ],
    answer: `I = ${fmt(i, "A")}, P = ${fmt(p, "W")}: ${pct(p / rating)} of a ¼ W rating, so it works but runs warm; a ½ W part gives more margin. Below ${fmt(rMin, "Ω")} a ¼ W resistor would be overloaded.`,
    values: { i, p, rMin },
  };
}

function seriesParallel(): WorkedExample {
  const v = 12, r1 = 100, r2 = 220, r3 = 330;
  const rp = parallelResistance([r2, r3]);
  const rt = seriesResistance([r1, rp]);
  const i = currentFrom(v, rt);
  const v1 = i * r1;
  const vp = i * rp;
  const i2 = currentFrom(vp, r2);
  const i3 = currentFrom(vp, r3);
  return {
    problem: "A 12 V supply feeds R1 = 100 Ω in series with R2 = 220 Ω and R3 = 330 Ω in parallel. Find every voltage and current.",
    given: ["V = 12 V", "R1 = 100 Ω", "R2 = 220 Ω", "R3 = 330 Ω"],
    steps: [
      { text: "Combine the parallel pair.", working: "R2‖R3 = (220 × 330) / (220 + 330)", result: fmt(rp, "Ω") },
      { text: "Add R1 in series.", working: `RT = 100 Ω + ${fmt(rp, "Ω")}`, result: fmt(rt, "Ω") },
      { text: "Total current from the supply.", working: `I = 12 V / ${fmt(rt, "Ω")}`, result: fmt(i, "A") },
      { text: "Voltage across R1.", working: `V1 = I·R1 = ${fmt(i, "A")} × 100 Ω`, result: fmt(v1, "V") },
      { text: "Voltage across the parallel pair (the rest of the supply).", working: `Vp = I·(R2‖R3) = ${fmt(i, "A")} × ${fmt(rp, "Ω")}`, result: fmt(vp, "V") },
      { text: "Branch currents share that voltage.", working: `I2 = ${fmt(vp, "V")} / 220 Ω,  I3 = ${fmt(vp, "V")} / 330 Ω`, result: `${fmt(i2, "A")}, ${fmt(i3, "A")}` },
      { text: "Check: the branch currents add back to the total (KCL).", working: `${fmt(i2, "A")} + ${fmt(i3, "A")}`, result: fmt(i2 + i3, "A") },
    ],
    answer: `RT = ${fmt(rt, "Ω")}, I = ${fmt(i, "A")}; R1 drops ${fmt(v1, "V")}, the pair ${fmt(vp, "V")}; I2 = ${fmt(i2, "A")} and I3 = ${fmt(i3, "A")}.`,
    values: { rp, rt, i, v1, vp, i2, i3 },
  };
}

function kirchhoff(): WorkedExample {
  const input = { v1: 10, v2: 5, r1: 1000, r2: 2000, r3: 1000 };
  const s = solveTwoLoop(input)!;
  return {
    problem: "In the two-loop network (V1 = 10 V, R1 = 1 kΩ, R2 = 2 kΩ, R3 = 1 kΩ, V2 = 5 V), find the three branch currents and the voltage at node A.",
    given: ["V1 = 10 V, V2 = 5 V", "R1 = 1 kΩ, R2 = 2 kΩ, R3 = 1 kΩ", "Assume I1 and I3 flow into node A, I2 flows down through R2"],
    steps: [
      { text: "KCL at node A: what flows in flows out.", working: "I1 + I3 − I2 = 0" },
      { text: "KVL round the left loop (up through V1, across R1, down R2).", working: "10 − 1000·I1 − 2000·I2 = 0" },
      { text: "KVL round the right loop (up through V2, across R3, down R2).", working: "5 − 1000·I3 − 2000·I2 = 0" },
      { text: "Solve the three equations together (Gaussian elimination).", working: "[1000 2000 0; 0 2000 1000; 1 −1 1]·[I1 I2 I3]ᵀ = [10 5 0]ᵀ", result: `I1 = ${fmt(s.i1, "A")}, I2 = ${fmt(s.i2, "A")}, I3 = ${fmt(s.i3, "A")}` },
      { text: "I3 came out negative: current actually flows from node A into V2's + terminal, so V2 is being charged.", result: `${fmt(Math.abs(s.i3), "A")} flowing right` },
      { text: "Node voltage from the middle branch.", working: `VA = I2·R2 = ${fmt(s.i2, "A")} × 2 kΩ`, result: fmt(s.va, "V") },
      { text: "Check both laws with the numbers.", working: `KVL left ${fmt(s.kvl1, "V")}, KVL right ${fmt(s.kvl2, "V")}, KCL ${fmt(s.kcl, "A")}`, result: "all ≈ 0" },
    ],
    answer: `I1 = ${fmt(s.i1, "A")}, I2 = ${fmt(s.i2, "A")}, I3 = ${fmt(s.i3, "A")} (i.e. ${fmt(Math.abs(s.i3), "A")} into V2), VA = ${fmt(s.va, "V")}. V1 delivers ${fmt(s.p1, "W")}; the resistors dissipate ${fmt(s.pr, "W")} and V2 absorbs ${fmt(-s.p2, "W")}.`,
    values: { i1: s.i1, i2: s.i2, i3: s.i3, va: s.va, kvl1: s.kvl1, kvl2: s.kvl2, kcl: s.kcl, balance: s.p1 + s.p2 - s.pr },
  };
}

function colourCodes(): WorkedExample {
  const d = decodeBands(["red", "red", "brown", "gold"]);
  const dv = d.ok ? d.value : { ohms: Number.NaN, tolerance: Number.NaN, min: Number.NaN, max: Number.NaN };
  const e = encodeResistance(4700, 5, "brown");
  const bands = e.ok ? e.bands.map((b) => COLOURS[b].name.toLowerCase()).join(", ") : "—";
  const p = powerVR(5, dv.ohms);
  return {
    problem: "Read a 4-band resistor coloured red, red, brown, gold. Then give the 5-band code for a 4.7 kΩ ±1 % part. Finally, what power does the first resistor dissipate across 5 V?",
    given: ["Bands: red, red, brown, gold", "Target: 4.7 kΩ, ±1 % (brown tolerance band)", "V = 5 V"],
    steps: [
      { text: "First two bands are digits: red = 2, red = 2.", result: "22" },
      { text: "Third band is the multiplier: brown = ×10¹.", working: "22 × 10", result: fmt(dv.ohms, "Ω") },
      { text: "Gold tolerance = ±5 %, so the part may measure anywhere in this range.", working: `${fmt(dv.ohms, "Ω")} × (1 ∓ 0.05)`, result: `${fmt(dv.min, "Ω")} to ${fmt(dv.max, "Ω")}` },
      { text: "5-band code for 4.7 kΩ: three digits 4, 7, 0 then a multiplier of ×10¹ (470 × 10 = 4700), then brown for ±1 %.", result: bands },
      { text: "Power across 5 V.", working: `P = V² / R = 25 / ${fmt(dv.ohms, "Ω")}`, result: fmt(p, "W") },
    ],
    answer: `${fmt(dv.ohms, "Ω")} ±5 % (${fmt(dv.min, "Ω")}–${fmt(dv.max, "Ω")}); 4.7 kΩ ±1 % is ${bands}; at 5 V the 220 Ω part dissipates ${fmt(p, "W")}, within a ¼ W rating.`,
    values: { ohms: dv.ohms, min: dv.min, max: dv.max, p, encoded: e.ok ? e.encoded : Number.NaN },
  };
}

function capacitors(): WorkedExample {
  const r = 10e3, c = 100e-6, vs = 9;
  const tau = rcTau(r, c);
  const v1 = rcCharge(vs, tau, tau);
  const t5 = timeToFraction(tau, 5 / vs);
  const i0 = vs / r;
  const e = capacitorEnergy(c, vs);
  return {
    problem: "A 9 V supply charges a 100 µF capacitor through 10 kΩ from 0 V. Find τ, the voltage after one τ, the time to reach 5 V, the initial current and the energy stored when fully charged.",
    given: ["Vs = 9 V", "R = 10 kΩ", "C = 100 µF", "v(0) = 0 V"],
    steps: [
      { text: "Time constant.", working: "τ = R·C = 10 000 Ω × 100 × 10⁻⁶ F", result: fmt(tau, "s") },
      { text: "Voltage after one time constant.", working: "v(τ) = 9·(1 − e⁻¹)", result: fmt(v1, "V") },
      { text: "Time to reach 5 V: solve 5 = 9·(1 − e^(−t/τ)) for t.", working: "t = −τ·ln(1 − 5/9)", result: fmt(t5, "s") },
      { text: "At t = 0 the capacitor is at 0 V, so the whole supply is across R.", working: "i(0) = Vs / R = 9 / 10 000", result: fmt(i0, "A") },
      { text: "Energy stored at full charge.", working: "E = ½·C·V² = 0.5 × 100 × 10⁻⁶ × 81", result: fmt(e, "J") },
    ],
    answer: `τ = ${fmt(tau, "s")}; v(τ) = ${fmt(v1, "V")}; 5 V is reached after ${fmt(t5, "s")}; i(0) = ${fmt(i0, "A")}; the full charge stores ${fmt(e, "J")}.`,
    values: { tau, v1, t5, i0, e },
  };
}

function inductors(): WorkedExample {
  const l = 0.1, r = 50, vs = 12;
  const tau = rlTau(l, r);
  const iInf = vs / r;
  const i1 = rlRise(iInf, tau, tau);
  const didt0 = vs / l;
  const e = inductorEnergy(l, iInf);
  const t95 = timeToFraction(tau, 0.95);
  return {
    problem: "A 100 mH coil with a total series resistance of 50 Ω is switched onto 12 V. Find τ, the final current, the current after one τ, the initial rate of rise and the energy stored at the final current.",
    given: ["Vs = 12 V", "L = 100 mH", "R = 50 Ω (winding plus series resistor)"],
    steps: [
      { text: "Time constant.", working: "τ = L / R = 0.1 H / 50 Ω", result: fmt(tau, "s") },
      { text: "Final current: in steady state the ideal inductor drops 0 V.", working: "I∞ = Vs / R = 12 / 50", result: fmt(iInf, "A") },
      { text: "Current after one time constant.", working: "i(τ) = I∞·(1 − e⁻¹)", result: fmt(i1, "A") },
      { text: "At switch-on i = 0, so all 12 V appears across L.", working: "di/dt = v_L / L = 12 / 0.1", result: `${fmt(didt0, "A/s")}` },
      { text: "Time to reach 95 % of the final current.", working: "t = −τ·ln(0.05)", result: fmt(t95, "s") },
      { text: "Energy in the magnetic field at I∞.", working: `E = ½·L·I² = 0.5 × 0.1 × (${Number(iInf.toPrecision(4))} A)²`, result: fmt(e, "J") },
    ],
    answer: `τ = ${fmt(tau, "s")}, I∞ = ${fmt(iInf, "A")}, i(τ) = ${fmt(i1, "A")}, di/dt starts at ${fmt(didt0, "A/s")}, 95 % after ${fmt(t95, "s")}, and the field stores ${fmt(e, "J")}.`,
    values: { tau, iInf, i1, didt0, e, t95 },
  };
}

function diodes(): WorkedExample {
  const red = LED_COLOURS.find((c) => c.id === "red")!;
  const vs = 5, iT = 0.015;
  const d = ledDesign(vs, red.vfTyp, iT);
  const iLowVf = (vs - red.vfMin) / d.rE12;
  const iHighVf = (vs - red.vfMax) / d.rE12;
  return {
    problem: `Drive a red indicator LED (typical Vf ${red.vfTyp} V, range ${red.vfMin}–${red.vfMax} V) at about 15 mA from a 5 V rail. Choose a standard resistor and check the current and power.`,
    given: ["Vs = 5 V", `Vf ≈ ${red.vfTyp} V (typical; check the datasheet)`, "Target I = 15 mA", "Resistors: E12 series"],
    steps: [
      { text: "The resistor takes whatever the LED does not.", working: `VR = Vs − Vf = 5 − ${red.vfTyp}`, result: fmt(vs - red.vfTyp, "V") },
      { text: "Exact resistance for the target current.", working: `R = VR / I = ${fmt(vs - red.vfTyp, "V")} / 15 mA`, result: fmt(d.rExact, "Ω") },
      { text: "Round up to the next E12 value so the current stays at or below target.", result: fmt(d.rE12, "Ω") },
      { text: "Actual current with the standard part.", working: `I = ${fmt(vs - red.vfTyp, "V")} / ${fmt(d.rE12, "Ω")}`, result: fmt(d.iActual, "A") },
      { text: "Spread caused by the LED's Vf range.", working: `I = (5 − Vf) / ${fmt(d.rE12, "Ω")} for Vf = ${red.vfMax} … ${red.vfMin} V`, result: `${fmt(iHighVf, "A")} … ${fmt(iLowVf, "A")}` },
      { text: "Power in the resistor and the LED.", working: "P_R = I²·R,  P_LED ≈ Vf·I", result: `${fmt(d.pResistor, "W")}, ${fmt(d.pLed, "W")}` },
    ],
    answer: `Use ${fmt(d.rE12, "Ω")}: about ${fmt(d.iActual, "A")} (${fmt(iHighVf, "A")}–${fmt(iLowVf, "A")} over the Vf range). The resistor dissipates ${fmt(d.pResistor, "W")}, fine for a ¼ W part.`,
    values: { rExact: d.rExact, rE12: d.rE12, iActual: d.iActual, pResistor: d.pResistor, iLowVf, iHighVf },
  };
}

function transistors(): WorkedExample {
  const vcc = 12, rc = 470, vdrive = 5, betaMin = 100;
  const icSat = (vcc - 0.2) / rc;
  const ibMin = icSat / betaMin;
  const ibTarget = icSat / 10;
  const rbExact = (vdrive - 0.7) / ibTarget;
  const rb = seriesNearest(rbExact, E12);
  const op = bjtOperatingPoint({ vbb: vdrive, rb, vcc, rc, beta: betaMin });
  const mos = { vth: 2, k: 0.1 };
  const m = mosfetLowSide(vdrive, vcc, rc, mos);
  return {
    problem: "A 5 V logic output must switch a 470 Ω load from 12 V using an NPN transistor (β at least 100). Choose the base resistor and confirm the transistor saturates. Then compare an n-channel MOSFET (educational square-law model, Vth = 2 V, k = 0.1 A/V²) driven straight from the 5 V output.",
    given: ["VCC = 12 V, RC = 470 Ω", "Drive = 5 V, VBE(on) ≈ 0.7 V, VCE(sat) ≈ 0.2 V", "β ≥ 100 (it varies widely between parts)", "MOSFET: Vth = 2 V, k = 0.1 A/V² (illustrative)"],
    steps: [
      { text: "Collector current when the switch is fully on.", working: "IC(sat) = (VCC − VCE(sat)) / RC = 11.8 / 470", result: fmt(icSat, "A") },
      { text: "Minimum base current with the lowest β.", working: `IB(min) = IC / β = ${fmt(icSat, "A")} / 100`, result: fmt(ibMin, "A") },
      { text: "Over-drive for a solid switch: aim for IB ≈ IC/10 (a forced β of 10).", result: fmt(ibTarget, "A") },
      { text: "Base resistor, rounded to the nearest E12 value.", working: `RB = (5 − 0.7) / ${fmt(ibTarget, "A")} = ${fmt(rbExact, "Ω")}`, result: fmt(rb, "Ω") },
      { text: "Check with the model: β·IB is far more than the load can take, so the transistor saturates.", working: `IB = 4.3 / ${fmt(rb, "Ω")} = ${fmt(op.ib, "A")};  β·IB = ${fmt(op.icActive, "A")} > ${fmt(op.icSat, "A")}`, result: `${op.region}, VCE = ${fmt(op.vce, "V")}` },
      { text: "MOSFET alternative: VGS = 5 V puts it well above Vth; solving the load line gives the triode region.", working: `RDS(on) ≈ 1 / (k·(VGS − Vth)) = ${fmt(mosfetRdsOn(vdrive, mos), "Ω", 3)}`, result: `${m.region}, ID = ${fmt(m.id, "A")}, VDS = ${fmt(m.vds, "V", 3)}` },
    ],
    answer: `RB = ${fmt(rb, "Ω")} gives IB = ${fmt(op.ib, "A")} and a saturated switch carrying ${fmt(op.ic, "A")} with VCE ≈ ${fmt(op.vce, "V")}. The MOSFET in this model carries ${fmt(m.id, "A")} with only ${fmt(m.vds, "V", 3)} across it, and its gate draws no DC current.`,
    values: { icSat, ibMin, rb, ib: op.ib, ic: op.ic, mosId: m.id, mosVds: m.vds },
  };
}

function logic(): WorkedExample {
  const rows = ([0, 1] as Bit[]).flatMap((a) => ([0, 1] as Bit[]).map((b) => ({ a, b, xor: evaluateGate("xor", a, b), viaNand: FROM_NAND.xor.build(a, b) })));
  const agree = rows.every((r) => r.xor === r.viaNand);
  const v33 = classifyInput(3.3, HC74_5V);
  return {
    problem: "Build XOR using only 2-input NAND gates (one 74HC00 has four) and check it against the XOR truth table. Then: can a 3.3 V microcontroller output drive that 74HC00 running from 5 V?",
    given: ["N = NAND(A, B)", "Y = NAND(NAND(A, N), NAND(B, N))", `74HC at 5 V: VIH(min) = ${HC74_5V.vihMin} V, VIL(max) = ${HC74_5V.vilMax} V (typical datasheet values)`],
    steps: [
      ...rows.map((r) => ({ text: `A = ${r.a}, B = ${r.b}`, working: `N = ${evaluateGate("nand", r.a, r.b)}, Y = ${r.viaNand}`, result: `XOR = ${r.xor}` })),
      { text: `The NAND network agrees with XOR on all four rows and uses ${FROM_NAND.xor.count} gates: exactly one 74HC00.`, result: agree ? "matches" : "does not match" },
      { text: "A 3.3 V HIGH from the microcontroller, compared with the 74HC input threshold.", working: `3.3 V vs VIH(min) ${HC74_5V.vihMin} V`, result: v33 === "high" ? "guaranteed HIGH" : "not guaranteed HIGH" },
    ],
    answer: `Four NAND gates make XOR. But 3.3 V is below the 74HC's ${HC74_5V.vihMin} V VIH(min) at 5 V, so the HIGH is not guaranteed: use a 74HCT part (TTL-compatible inputs) or a level shifter, or run the 74HC from 3.3 V.`,
    values: { agree: agree ? 1 : 0, v33High: v33 === "high" ? 1 : 0 },
  };
}

export const WORKED_EXAMPLES: Readonly<Record<string, () => WorkedExample>> = {
  "voltage-current-resistance": vcr,
  "ohms-law": ohms,
  "series-parallel": seriesParallel,
  "kirchhoffs-laws": kirchhoff,
  "resistor-colour-codes": colourCodes,
  "capacitors-charging": capacitors,
  inductors,
  "diodes-leds": diodes,
  "transistors-mosfets": transistors,
  "logic-gates": logic,
};

export const workedExampleFor = (slug: string): WorkedExample | undefined => WORKED_EXAMPLES[slug]?.();
