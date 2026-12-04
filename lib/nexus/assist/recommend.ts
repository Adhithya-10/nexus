// Design calculators: closed-form engineering formulas with every step shown, inputs validated (errors in words),
// assumptions listed, and the nearest practical E-series choice with the error it introduces. When a target part in a
// circuit is given, the result also carries a ProposedChange that applyChange (change.ts) can apply and undo.
//
// These are textbook first-order formulas, not simulations: each result says what it assumes. Check the circuit with
// the DC/AC/transient solvers after applying a value.

import type { CircuitDoc } from "../circuit/model.ts";
import { BJT_MODELS, MOS_MODELS, numParam, paramOf } from "../circuit/parts.ts";
import { nearestStandard, seriesValues, type ESeries } from "../eseries.ts";
import { makeChange, paramChange } from "./change.ts";
import type { AnswerStep, ParamEdit, ProposedChange } from "./types.ts";
import { num, pct, ratingFor, si } from "./util.ts";

export { applyChange, previewChange } from "./change.ts";

export type StandardChoice = {
  readonly series: ESeries;
  readonly mode: "up" | "down" | "nearest" | "best-pair" | "in-range";
  readonly values: ReadonlyArray<{ readonly name: string; readonly exact: number; readonly value: number; readonly unit: string }>;
  /** The quantity the standard values produce, against the target. error = (value − target) / target. */
  readonly resulting: { readonly label: string; readonly value: number; readonly unit: string; readonly target: number; readonly error: number };
};

export type CalcOk<R> = {
  readonly ok: true;
  readonly calculator: string;
  readonly inputs: Readonly<Record<string, number | string>>;
  readonly assumptions: ReadonlyArray<string>;
  readonly steps: ReadonlyArray<AnswerStep>;
  readonly result: R;
  readonly standard: StandardChoice | null;
  readonly notes: ReadonlyArray<string>;
  readonly proposed?: ProposedChange;
};
export type CalcErr = { readonly ok: false; readonly calculator: string; readonly inputs: Readonly<Record<string, number | string>>; readonly errors: ReadonlyArray<string> };
export type Calc<R> = CalcOk<R> | CalcErr;

/** A part in a circuit the result should be proposed for. */
export type Target = { readonly doc: CircuitDoc; readonly part: string };

// ---------- Validation ----------

type Rule = readonly [ok: boolean, message: string];
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos = (name: string, v: number | undefined): Rule => [finite(v) && v > 0, `${name} must be a number greater than 0.`];
const nonneg = (name: string, v: number | undefined): Rule => [finite(v) && v >= 0, `${name} must be a number of at least 0.`];
const optPos = (name: string, v: number | undefined): Rule => [v === undefined || (finite(v) && v > 0), `${name}, when given, must be a number greater than 0.`];

function check(calculator: string, inputs: Record<string, number | string | undefined>, rules: ReadonlyArray<Rule>): CalcErr | null {
  const errors = rules.filter(([ok]) => !ok).map(([, m]) => m);
  return errors.length ? { ok: false, calculator, inputs: clean(inputs), errors } : null;
}
const clean = (o: Record<string, number | string | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Record<string, number | string>;
const relErr = (value: number, target: number) => (value - target) / target;

// ---------- LED series resistor ----------

export type LedResistorInput = { readonly vs: number; readonly vf: number; readonly iF: number; readonly series?: ESeries; readonly margin?: number; readonly target?: Target };
export type LedResistorResult = { readonly r: number; readonly rStandard: number; readonly current: number; readonly resistorPower: number; readonly ratingW: number | null; readonly ledPower: number };

export function ledResistor(i: LedResistorInput): Calc<LedResistorResult> {
  const series = i.series ?? "E24";
  const margin = i.margin ?? 2;
  const inputs = { vs: i.vs, vf: i.vf, iF: i.iF, series, margin };
  const err = check("led-resistor", inputs, [pos("Supply voltage V_S", i.vs), nonneg("LED forward voltage V_F", i.vf), pos("LED current I_F", i.iF), pos("Power margin", margin), [!(finite(i.vs) && finite(i.vf)) || i.vs > i.vf, `The supply (${si(i.vs, "V")}) must be above the LED's forward voltage (${si(i.vf, "V")}): there is no voltage left for a resistor.`]]);
  if (err) return err;
  const exact = (i.vs - i.vf) / i.iF;
  const std = nearestStandard(exact, series, "up")!;
  const current = (i.vs - i.vf) / std;
  const pR = current * current * std;
  const rating = ratingFor(pR, margin);
  const steps: AnswerStep[] = [
    { text: "The resistor takes the supply voltage the LED does not.", equation: "V_R = V_S − V_F", value: si(i.vs - i.vf, "V") },
    { text: "Ohm's law at the target current.", equation: "R = (V_S − V_F) / I_F", value: si(exact, "Ω") },
    { text: `Round UP to the ${series} series so the current does not exceed the target.`, equation: `R_std = ${series} value ≥ R`, value: si(std, "Ω") },
    { text: "Current with the standard value.", equation: "I = (V_S − V_F) / R_std", value: si(current, "A") },
    { text: "Resistor dissipation.", equation: "P_R = I²·R_std", value: si(pR, "W") },
    { text: `Power rating with a ${margin}× margin.`, equation: `rating ≥ ${margin}·P_R`, value: rating !== null ? si(rating, "W") : "above 50 W" },
    { text: "LED dissipation.", equation: "P_LED = V_F·I", value: si(i.vf * current, "W") },
  ];
  let proposed: ProposedChange | undefined;
  if (i.target) {
    const p = i.target.doc.parts.find((x) => x.id === i.target!.part);
    if (p?.kind === "resistor") {
      const edits: ParamEdit[] = [{ part: p.id, ref: p.ref, key: "resistance", from: paramOf(p, "resistance")!, to: std }];
      if (rating !== null && rating > numParam(p, "power")) edits.push({ part: p.id, ref: p.ref, key: "power", from: paramOf(p, "power")!, to: rating });
      proposed = makeChange(`Set ${p.ref} to ${si(std, "Ω")}`, `LED current ${si(current, "A")} from ${si(i.vs, "V")} with V_F = ${si(i.vf, "V")}.`, edits);
    }
  }
  return {
    ok: true,
    calculator: "led-resistor",
    inputs,
    assumptions: [
      `V_F stays at ${si(i.vf, "V")} (a real LED's forward voltage falls slightly at lower current, so the current comes out a little higher than computed with a fixed V_F).`,
      "The supply is ideal (no internal resistance) and nothing else is in series.",
      `${series} values; rounding up keeps the current at or below the target.`,
    ],
    steps,
    result: { r: exact, rStandard: std, current, resistorPower: pR, ratingW: rating, ledPower: i.vf * current },
    standard: { series, mode: "up", values: [{ name: "R", exact, value: std, unit: "Ω" }], resulting: { label: "I_F", value: current, unit: "A", target: i.iF, error: relErr(current, i.iF) } },
    notes: [],
    ...(proposed ? { proposed } : {}),
  };
}

// ---------- Voltage divider ----------

export type DividerInput = { readonly vin: number; readonly vout: number; readonly rTotal?: number; readonly r2?: number; readonly series?: ESeries; readonly load?: number };
export type DividerResult = { readonly r1: number; readonly r2: number; readonly r1Standard: number; readonly r2Standard: number; readonly voutStandard: number; readonly rThevenin: number; readonly voutLoaded: number | null };

export function voltageDivider(i: DividerInput): Calc<DividerResult> {
  const series = i.series ?? "E24";
  const inputs = { vin: i.vin, vout: i.vout, rTotal: i.rTotal, r2: i.r2, series, load: i.load };
  const k = i.vout / i.vin;
  const err = check("voltage-divider", inputs, [
    [finite(i.vin) && i.vin !== 0, "Input voltage V_in must be a non-zero number."],
    [finite(i.vout), "Output voltage V_out must be a number."],
    [!(finite(k)) || (k > 0 && k < 1), "V_out must lie strictly between 0 and V_in (a resistive divider can only divide)."],
    [(i.rTotal === undefined) !== (i.r2 === undefined), "Give exactly one of the total resistance R1 + R2 or the value of R2."],
    optPos("Total resistance", i.rTotal),
    optPos("R2", i.r2),
    optPos("Load resistance", i.load),
  ]);
  if (err) return err;
  const r2Exact = i.r2 ?? k * i.rTotal!;
  const r1Exact = r2Exact * (1 / k - 1);
  // Best standard pair: R2 fixed when given, else any series value within ±50 % of the exact R2; R1 near its ideal.
  const r2Cands = i.r2 !== undefined ? [i.r2] : seriesValues(series, r2Exact / 1.5, r2Exact * 1.5);
  let best: { r1: number; r2: number; vo: number; e: number; t: number } | null = null;
  for (const r2 of r2Cands) {
    for (const r1 of seriesValues(series, (r2 * (1 / k - 1)) / 1.3, r2 * (1 / k - 1) * 1.3)) {
      const vo = (i.vin * r2) / (r1 + r2);
      const e = Math.abs(relErr(vo, i.vout));
      const t = i.rTotal ? Math.abs(Math.log((r1 + r2) / i.rTotal)) : 0;
      if (!best || e < best.e - 1e-12 || (Math.abs(e - best.e) <= 1e-12 && (t < best.t - 1e-12 || (Math.abs(t - best.t) <= 1e-12 && r1 < best.r1)))) best = { r1, r2, vo, e, t };
    }
  }
  const b = best!;
  const rth = (b.r1 * b.r2) / (b.r1 + b.r2);
  const r2l = i.load ? (b.r2 * i.load) / (b.r2 + i.load) : null;
  const vLoaded = r2l !== null ? (i.vin * r2l) / (b.r1 + r2l) : null;
  const steps: AnswerStep[] = [
    { text: "Division ratio.", equation: "k = V_out / V_in", value: num(k) },
    ...(i.r2 !== undefined ? [] : [{ text: "Lower resistor from the total.", equation: "R2 = k·(R1 + R2)", value: si(r2Exact, "Ω") }]),
    { text: "Upper resistor.", equation: "R1 = R2·(1/k − 1)", value: si(r1Exact, "Ω") },
    { text: `Best ${series} pair (smallest output error).`, equation: "V_out = V_in·R2 / (R1 + R2)", value: `R1 = ${si(b.r1, "Ω")}, R2 = ${si(b.r2, "Ω")} → ${si(b.vo, "V")} (${pct(relErr(b.vo, i.vout))})` },
    { text: "Output (Thévenin) resistance: what a load sees.", equation: "R_th = R1‖R2 = R1·R2 / (R1 + R2)", value: si(rth, "Ω") },
    ...(vLoaded !== null ? [{ text: `With the ${si(i.load!, "Ω")} load.`, equation: "V_out = V_in·(R2‖R_L) / (R1 + R2‖R_L)", value: `${si(vLoaded, "V")} (${pct(relErr(vLoaded, i.vout))})` }] : []),
  ];
  return {
    ok: true,
    calculator: "voltage-divider",
    inputs: clean(inputs),
    assumptions: ["No load current unless a load is given; any load lowers V_out.", `Exact ${series} values (real parts add their tolerance).`],
    steps,
    result: { r1: r1Exact, r2: r2Exact, r1Standard: b.r1, r2Standard: b.r2, voutStandard: b.vo, rThevenin: rth, voutLoaded: vLoaded },
    standard: {
      series,
      mode: "best-pair",
      values: [
        { name: "R1", exact: r1Exact, value: b.r1, unit: "Ω" },
        { name: "R2", exact: r2Exact, value: b.r2, unit: "Ω" },
      ],
      resulting: { label: "V_out", value: b.vo, unit: "V", target: i.vout, error: relErr(b.vo, i.vout) },
    },
    notes: [`A load much larger than R_th (above about ${si(10 * rth, "Ω")}, 10×) changes V_out by less than about 9 %.`],
  };
}

// ---------- RC filter ----------

export type RcFilterInput = { readonly kind: "low-pass" | "high-pass"; readonly fc?: number; readonly r?: number; readonly c?: number; readonly seriesR?: ESeries; readonly seriesC?: ESeries; readonly target?: Target };
export type RcFilterResult = { readonly fc: number; readonly r: number; readonly c: number; readonly tau: number; readonly fcStandard: number; readonly rStandard: number; readonly cStandard: number };

export function rcFilter(i: RcFilterInput): Calc<RcFilterResult> {
  const sR = i.seriesR ?? "E24";
  const sC = i.seriesC ?? "E12";
  const given = [i.fc, i.r, i.c].filter((x) => x !== undefined).length;
  const inputs = { kind: i.kind, fc: i.fc, r: i.r, c: i.c, seriesR: sR, seriesC: sC };
  const err = check("rc-filter", inputs, [
    [i.kind === "low-pass" || i.kind === "high-pass", "Filter kind must be low-pass or high-pass."],
    [given === 2, "Give exactly two of: cut-off frequency f_c, R and C."],
    optPos("Cut-off frequency f_c", i.fc),
    optPos("R", i.r),
    optPos("C", i.c),
  ]);
  if (err) return err;
  const twoPi = 2 * Math.PI;
  let r = i.r ?? 0;
  let c = i.c ?? 0;
  let rStd = r;
  let cStd = c;
  let std: StandardChoice | null = null;
  const steps: AnswerStep[] = [];
  if (i.fc === undefined) {
    const fc = 1 / (twoPi * r * c);
    steps.push({ text: "Corner (−3 dB) frequency.", equation: "f_c = 1 / (2π·R·C)", value: si(fc, "Hz") });
  } else if (i.r !== undefined) {
    c = 1 / (twoPi * r * i.fc);
    cStd = nearestStandard(c, sC, "nearest")!;
    const fcS = 1 / (twoPi * r * cStd);
    steps.push({ text: "Capacitor for the corner.", equation: "C = 1 / (2π·R·f_c)", value: si(c, "F") }, { text: `Nearest ${sC} capacitor.`, equation: `C_std`, value: si(cStd, "F") }, { text: "Actual corner.", equation: "f_c = 1 / (2π·R·C_std)", value: `${si(fcS, "Hz")} (${pct(relErr(fcS, i.fc))})` });
    std = { series: sC, mode: "nearest", values: [{ name: "C", exact: c, value: cStd, unit: "F" }], resulting: { label: "f_c", value: fcS, unit: "Hz", target: i.fc, error: relErr(fcS, i.fc) } };
  } else {
    r = 1 / (twoPi * c * i.fc);
    rStd = nearestStandard(r, sR, "nearest")!;
    const fcS = 1 / (twoPi * rStd * c);
    steps.push({ text: "Resistor for the corner.", equation: "R = 1 / (2π·C·f_c)", value: si(r, "Ω") }, { text: `Nearest ${sR} resistor.`, equation: "R_std", value: si(rStd, "Ω") }, { text: "Actual corner.", equation: "f_c = 1 / (2π·R_std·C)", value: `${si(fcS, "Hz")} (${pct(relErr(fcS, i.fc))})` });
    std = { series: sR, mode: "nearest", values: [{ name: "R", exact: r, value: rStd, unit: "Ω" }], resulting: { label: "f_c", value: fcS, unit: "Hz", target: i.fc, error: relErr(fcS, i.fc) } };
  }
  const fc = 1 / (twoPi * r * c);
  const fcStd = 1 / (twoPi * rStd * cStd);
  steps.push(
    { text: "Time constant.", equation: "τ = R·C", value: si(r * c, "s") },
    { text: `At f_c the ${i.kind} response is 3.01 dB down with a phase of ${i.kind === "low-pass" ? "−45°" : "+45°"}; beyond it the slope is 20 dB per decade.`, equation: "|H(f_c)| = 1/√2", value: "−3.010 dB" },
  );
  let proposed: ProposedChange | undefined;
  if (i.target && std) {
    const key = std.values[0].name === "C" ? "capacitance" : "resistance";
    proposed = paramChange(i.target.doc, i.target.part, key, std.values[0].value, `Set the ${key} to ${si(std.values[0].value, key === "capacitance" ? "F" : "Ω")}`, `Corner at ${si(std.resulting.value, "Hz")}.`) ?? undefined;
  }
  return {
    ok: true,
    calculator: "rc-filter",
    inputs: clean(inputs),
    assumptions: ["Driven from a source with negligible output resistance and read by a load with negligible loading (much larger than R for a low-pass output across C).", "Ideal R and C (no tolerance, no parasitics)."],
    steps,
    result: { fc, r, c, tau: r * c, fcStandard: fcStd, rStandard: rStd, cStandard: cStd },
    standard: std,
    notes: [],
    ...(proposed ? { proposed } : {}),
  };
}

// ---------- RC timing ----------

export type RcTimingInput = { readonly r: number; readonly c: number; readonly fraction?: number };
export type RcTimingResult = { readonly tau: number; readonly fraction: number; readonly time: number; readonly settle5tau: number };

export function rcTiming(i: RcTimingInput): Calc<RcTimingResult> {
  const fraction = i.fraction ?? 1 - Math.exp(-1);
  const inputs = { r: i.r, c: i.c, fraction };
  const err = check("rc-timing", inputs, [pos("R", i.r), pos("C", i.c), [finite(fraction) && fraction > 0 && fraction < 1, "The fraction of the final value must be between 0 and 1 (exclusive): an RC step response never quite reaches 100 %."]]);
  if (err) return err;
  const tau = i.r * i.c;
  const t = -tau * Math.log(1 - fraction);
  return {
    ok: true,
    calculator: "rc-timing",
    inputs,
    assumptions: ["A step from an ideal source into the RC; the capacitor starts from its initial value with no other load."],
    steps: [
      { text: "Time constant.", equation: "τ = R·C", value: si(tau, "s") },
      { text: `Time to reach ${pct(fraction)} of the step.`, equation: "t = −τ·ln(1 − fraction)", value: si(t, "s") },
      { text: "Within 1 % (99.3 %) after five time constants.", equation: "t = 5τ", value: si(5 * tau, "s") },
    ],
    result: { tau, fraction, time: t, settle5tau: 5 * tau },
    standard: null,
    notes: [],
  };
}

// ---------- Transistor low-side switch ----------

export type NpnSwitchInput = { readonly vcc: number; readonly ic: number; readonly betaMin: number; readonly vDrive: number; readonly overdrive?: number; readonly vbe?: number; readonly series?: ESeries };
export type NpnSwitchResult = { readonly ib: number; readonly rb: number; readonly rbStandard: number; readonly ibActual: number; readonly forcedBeta: number; readonly mosfetRdsOn: number | null };

export function npnSwitch(i: NpnSwitchInput): Calc<NpnSwitchResult> {
  const series = i.series ?? "E24";
  const k = i.overdrive ?? 2;
  const vbe = i.vbe ?? 0.7;
  const inputs = { vcc: i.vcc, ic: i.ic, betaMin: i.betaMin, vDrive: i.vDrive, overdrive: k, vbe, series };
  const err = check("npn-switch", inputs, [
    pos("Supply V_CC", i.vcc),
    pos("Collector (load) current I_C", i.ic),
    pos("Minimum current gain β_min", i.betaMin),
    pos("Drive voltage", i.vDrive),
    [finite(k) && k >= 1, "Overdrive factor must be at least 1 (1 = just enough base current at β_min)."],
    [!(finite(i.vDrive)) || i.vDrive > vbe, `The drive voltage must exceed V_BE (${si(vbe, "V")}) or no base current flows.`],
  ]);
  if (err) return err;
  const ib = (k * i.ic) / i.betaMin;
  const rb = (i.vDrive - vbe) / ib;
  const rbStd = nearestStandard(rb, series, "down")!;
  const ibA = (i.vDrive - vbe) / rbStd;
  const q = BJT_MODELS["2n3904"];
  const mos = MOS_MODELS["2n7000"];
  const rds = i.vDrive > mos.vto ? 1 / (mos.kp * (i.vDrive - mos.vto)) : null;
  const notes = [
    ...(q.ratings.iMax !== undefined && i.ic > q.ratings.iMax ? [`I_C = ${si(i.ic, "A")} is above the 2N3904's ${si(q.ratings.iMax, "A")} continuous rating (library data): choose a larger transistor.`] : []),
    rds !== null
      ? `N-MOSFET alternative: the gate draws no DC current, so it needs a voltage, not a current. With the 2N7000 model (V_TO = ${si(mos.vto, "V")}, datasheet 0.8–3 V) and V_GS = ${si(i.vDrive, "V")}, R_DS(on) ≈ 1/(KP·(V_GS − V_TO)) = ${si(rds, "Ω")}. Add a pull-down (10–100 kΩ) so the gate never floats.`
      : `N-MOSFET alternative: ${si(i.vDrive, "V")} is below the 2N7000 model's ${si(mos.vto, "V")} threshold, so it would not turn on.`,
  ];
  return {
    ok: true,
    calculator: "npn-switch",
    inputs,
    assumptions: [`V_BE ≈ ${si(vbe, "V")} when conducting.`, `β_min = ${i.betaMin} is the lowest current gain to design for (datasheet minimum hFE at this I_C).`, `Overdrive ${k}× pushes the transistor into saturation (V_CE ≈ 0.1–0.2 V).`],
    steps: [
      { text: "Base current with overdrive.", equation: "I_B = k·I_C / β_min", value: si(ib, "A") },
      { text: "Base resistor.", equation: "R_B = (V_drive − V_BE) / I_B", value: si(rb, "Ω") },
      { text: `Round DOWN to ${series} (more base current, deeper saturation).`, equation: `R_B,std ≤ R_B`, value: si(rbStd, "Ω") },
      { text: "Base current with the standard value.", equation: "I_B = (V_drive − V_BE) / R_B,std", value: si(ibA, "A") },
      { text: "Forced beta (well below β_min means saturated).", equation: "β_forced = I_C / I_B", value: num(i.ic / ibA) },
    ],
    result: { ib, rb, rbStandard: rbStd, ibActual: ibA, forcedBeta: i.ic / ibA, mosfetRdsOn: rds },
    standard: { series, mode: "down", values: [{ name: "R_B", exact: rb, value: rbStd, unit: "Ω" }], resulting: { label: "I_B", value: ibA, unit: "A", target: ib, error: relErr(ibA, ib) } },
    notes,
  };
}

// ---------- Power dissipation ----------

export type PowerInput = { readonly v?: number; readonly i?: number; readonly r?: number; readonly margin?: number };
export type PowerResult = { readonly p: number; readonly v: number; readonly i: number; readonly r: number; readonly ratingW: number | null };

export function powerDissipation(x: PowerInput): Calc<PowerResult> {
  const margin = x.margin ?? 2;
  const inputs = { v: x.v, i: x.i, r: x.r, margin };
  const n = [x.v, x.i, x.r].filter((q) => q !== undefined).length;
  const err = check("power", inputs, [
    [n >= 2, "Give at least two of V, I and R."],
    [x.v === undefined || finite(x.v), "V must be a number."],
    [x.i === undefined || finite(x.i), "I must be a number."],
    optPos("R", x.r),
    pos("Power margin", margin),
  ]);
  if (err) return err;
  const v = x.v ?? x.i! * x.r!;
  const i = x.i ?? v / x.r!;
  const r = x.r ?? v / i;
  if (n === 3 && Math.abs(v - i * r) > 0.01 * Math.max(Math.abs(v), 1e-12)) return { ok: false, calculator: "power", inputs: clean(inputs), errors: [`V, I and R disagree: I·R = ${si(i * r, "V")}, not ${si(v, "V")}. Give two of them.`] };
  const p = Math.abs(v * i);
  const rating = ratingFor(p, margin);
  return {
    ok: true,
    calculator: "power",
    inputs: clean(inputs),
    assumptions: ["Steady DC (for AC use RMS values).", `A ${margin}× rating margin, the usual practice for resistors at room temperature.`],
    steps: [
      { text: "Power from V and I.", equation: "P = V·I", value: si(p, "W") },
      ...(Number.isFinite(r) && r > 0 ? [{ text: "Same from I and R.", equation: "P = I²·R", value: si(i * i * r, "W") }, { text: "Same from V and R.", equation: "P = V²/R", value: si((v * v) / r, "W") }] : []),
      { text: `Smallest common rating with a ${margin}× margin.`, equation: `rating ≥ ${margin}·P`, value: rating !== null ? si(rating, "W") : "above 50 W" },
    ],
    result: { p, v, i, r, ratingW: rating },
    standard: null,
    notes: [],
  };
}

// ---------- Pull-up / pull-down ----------

export type PullInput = {
  readonly vdd: number;
  readonly kind: "pull-up" | "pull-down";
  /** Input leakage current of everything on the line, A. */
  readonly iLeak?: number;
  /** Largest acceptable voltage drop from leakage, V (default 10 % of VDD). */
  readonly vDropMax?: number;
  /** Largest current the opposing driver may sink (pull-up) or source (pull-down) at its rated level, A. */
  readonly iDrive?: number;
  /** That rated level: V_OL for a pull-up (default 0.4 V), V_OH for a pull-down (default VDD − 0.4 V). */
  readonly vDriven?: number;
  /** Line capacitance, F, and the required rise (pull-up) / fall (pull-down) time, s. */
  readonly cBus?: number;
  readonly riseTime?: number;
  /** "10-90" (default) or "30-70" (the I²C definition). */
  readonly riseDef?: "10-90" | "30-70";
  readonly series?: ESeries;
};
export type PullResult = { readonly rMin: number | null; readonly rMax: number | null; readonly rStandard: number };

export function pullResistor(i: PullInput): Calc<PullResult> {
  const series = i.series ?? "E12";
  const def = i.riseDef ?? "10-90";
  const inputs = { vdd: i.vdd, kind: i.kind, iLeak: i.iLeak, vDropMax: i.vDropMax, iDrive: i.iDrive, vDriven: i.vDriven, cBus: i.cBus, riseTime: i.riseTime, riseDef: def, series };
  const err = check("pull-resistor", inputs, [
    pos("Supply VDD", i.vdd),
    [i.kind === "pull-up" || i.kind === "pull-down", "Kind must be pull-up or pull-down."],
    optPos("Leakage current", i.iLeak),
    optPos("Allowed leakage drop", i.vDropMax),
    optPos("Driver current", i.iDrive),
    optPos("Line capacitance", i.cBus),
    optPos("Rise time", i.riseTime),
    [(i.cBus === undefined) === (i.riseTime === undefined), "Give both the line capacitance and the rise time, or neither."],
    [i.iLeak !== undefined || i.iDrive !== undefined || i.cBus !== undefined, "Give at least one limit: leakage current, driver current, or capacitance with rise time."],
  ]);
  if (err) return err;
  const steps: AnswerStep[] = [];
  const assumptions: string[] = [];
  let rMin: number | null = null;
  const maxes: number[] = [];
  if (i.iDrive !== undefined) {
    const vd = i.vDriven ?? (i.kind === "pull-up" ? 0.4 : i.vdd - 0.4);
    if (i.vDriven === undefined) assumptions.push(`Driven level ${i.kind === "pull-up" ? "V_OL" : "V_OH"} = ${si(vd, "V")} (default; use the driver's datasheet value).`);
    const vAcross = i.kind === "pull-up" ? i.vdd - vd : vd;
    if (!(vAcross > 0)) return { ok: false, calculator: "pull-resistor", inputs: clean(inputs), errors: ["The driven level leaves no voltage across the resistor."] };
    rMin = vAcross / i.iDrive;
    steps.push({ text: "Smallest value: the driver must hold its level while the resistor pulls against it.", equation: i.kind === "pull-up" ? "R_min = (VDD − V_OL) / I_OL" : "R_min = V_OH / I_OH", value: si(rMin, "Ω") });
  }
  if (i.iLeak !== undefined) {
    const drop = i.vDropMax ?? 0.1 * i.vdd;
    if (i.vDropMax === undefined) assumptions.push(`Leakage may move the idle level by at most 10 % of VDD (${si(drop, "V")}).`);
    const r = drop / i.iLeak;
    maxes.push(r);
    steps.push({ text: "Largest value from leakage: leakage × R must stay within the allowed drop.", equation: "R_max = ΔV / I_leak", value: si(r, "Ω") });
  }
  if (i.cBus !== undefined && i.riseTime !== undefined) {
    const kk = def === "10-90" ? Math.log(9) : Math.log(7 / 3);
    const r = i.riseTime / (kk * i.cBus);
    maxes.push(r);
    steps.push({ text: `Largest value from the ${def} % ${i.kind === "pull-up" ? "rise" : "fall"} time with the line capacitance.`, equation: `R_max = t_r / (${def === "10-90" ? "ln 9" : "ln(7/3)"}·C)`, value: si(r, "Ω") });
  }
  const rMax = maxes.length ? Math.min(...maxes) : null;
  if (rMin !== null && rMax !== null && rMin > rMax)
    return { ok: false, calculator: "pull-resistor", inputs: clean(inputs), errors: [`No resistor satisfies both limits: R_min = ${si(rMin, "Ω")} is above R_max = ${si(rMax, "Ω")}. Reduce the capacitance, relax the rise time, or use a stronger driver.`] };
  let pick: number | null;
  let mode: StandardChoice["mode"];
  let aim: number;
  if (rMin !== null && rMax !== null) {
    aim = Math.sqrt(rMin * rMax);
    const inRange = seriesValues(series, rMin, rMax);
    pick = inRange.length ? inRange.reduce((b, v) => (Math.abs(Math.log(v / aim)) < Math.abs(Math.log(b / aim)) ? v : b)) : null;
    mode = "in-range";
    steps.push({ text: `Aim at the geometric middle of the range and take the nearest ${series} value inside it.`, equation: "√(R_min·R_max)", value: si(aim, "Ω") });
  } else if (rMax !== null) {
    aim = rMax / 2;
    pick = nearestStandard(aim, series, "down");
    mode = "down";
    assumptions.push("Only an upper limit is known: a 2× margin below it is used.");
    steps.push({ text: `2× margin below R_max, rounded down to ${series}.`, equation: "R ≤ R_max / 2", value: si(aim, "Ω") });
  } else {
    aim = rMin! * 2;
    pick = nearestStandard(aim, series, "up");
    mode = "up";
    assumptions.push("Only a lower limit is known: a 2× margin above it is used.");
    steps.push({ text: `2× margin above R_min, rounded up to ${series}.`, equation: "R ≥ 2·R_min", value: si(aim, "Ω") });
  }
  if (pick === null) return { ok: false, calculator: "pull-resistor", inputs: clean(inputs), errors: [`No ${series} value lies between ${si(rMin!, "Ω")} and ${si(rMax!, "Ω")}; use a finer series (E24 or E96).`] };
  steps.push({ text: "Chosen value.", equation: `${series}`, value: si(pick, "Ω") });
  return {
    ok: true,
    calculator: "pull-resistor",
    inputs: clean(inputs),
    assumptions,
    steps,
    result: { rMin, rMax, rStandard: pick },
    standard: { series, mode, values: [{ name: "R", exact: aim, value: pick, unit: "Ω" }], resulting: { label: "R", value: pick, unit: "Ω", target: aim, error: relErr(pick, aim) } },
    notes: [],
  };
}
