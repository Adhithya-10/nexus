// Toolkit: AC and analog calculators (AC & analog group). Values from lib/nexus/ac.ts.

import {
  capacitiveReactance,
  highPassResponse,
  inductiveReactance,
  invertingGain,
  lowPassResponse,
  nonInvertingGain,
  rcCutoff,
  rcTau,
  rlTau,
  seriesImpedance,
  seriesRlc,
  timeToFraction,
} from "../ac.ts";
import { deg } from "../units.ts";
import { define, err, num, type Ctx } from "./framework.ts";
import type { CalculatorDef, Output } from "./types.ts";

const out = (key: string, label: string, value: number, unit: string, extra: Partial<Output> = {}): Output => ({ key, label, value, unit, ...extra });

// ---------- Time constants ----------

function settling(c: Ctx, tau: number, what: string): Output[] {
  const t50 = timeToFraction(tau, 0.5);
  const t90 = timeToFraction(tau, 0.9);
  c.step(`Time to 50 % of the final ${what}`, `t = τ · ln 2 = ${c.q(tau, "s")} × 0.6931`, c.q(t50, "s"));
  c.step(`Time to 90 %`, `t = τ · ln 10 = ${c.q(tau, "s")} × 2.303`, c.q(t90, "s"));
  c.step(`Practically settled (99.3 %)`, `5τ = 5 × ${c.q(tau, "s")}`, c.q(5 * tau, "s"));
  return [out("t63", "63.2 % at", tau, "s"), out("t50", "50 % at", t50, "s"), out("t90", "90 % at", t90, "s"), out("t5", "Settled (5τ)", 5 * tau, "s")];
}

export const rcTimeConstant: CalculatorDef = define({
  id: "rc-time-constant",
  title: "RC time constant",
  group: "ac",
  summary: "How fast a capacitor charges or discharges through a resistor.",
  formula: ["τ = R · C", "v(t) = Vs · (1 − e^(−t/τ))", "t(x) = −τ · ln(1 − x)"],
  inputs: [num("r", "Resistance", "R", "resistance", "10 kΩ"), num("c", "Capacitance", "C", "capacitance", "100 µF")],
  examples: [
    { label: "10 kΩ × 100 µF", values: { r: "10 kΩ", c: "100 µF" } },
    { label: "1 kΩ × 1 µF", values: { r: "1 kΩ", c: "1 µF" } },
    { label: "Debounce 10 kΩ × 100 nF", values: { r: "10 kΩ", c: "100 nF" } },
  ],
  assumptions: ["Ideal step input from a source with 0 Ω output impedance.", "Ideal capacitor (no leakage or ESR), starting fully discharged (or charged, for discharge)."],
  solve: (c) => {
    const r = c.n("r"), cap = c.n("c");
    const tau = rcTau(r, cap);
    c.step("Time constant", `τ = R · C = ${c.q(r, "Ω")} × ${c.q(cap, "F")}`, c.q(tau, "s"));
    return { outputs: [out("tau", "Time constant τ", tau, "s", { primary: true }), ...settling(c, tau, "voltage"), out("fc", "Corner frequency 1/(2πτ)", 1 / (2 * Math.PI * tau), "Hz")] };
  },
});

export const rlTimeConstant: CalculatorDef = define({
  id: "rl-time-constant",
  title: "RL time constant",
  group: "ac",
  summary: "How fast current builds up in an inductor through a resistance.",
  formula: ["τ = L / R", "i(t) = (V/R) · (1 − e^(−t/τ))"],
  inputs: [
    num("l", "Inductance", "L", "inductance", "10 mH"),
    num("r", "Resistance", "R", "resistance", "100 Ω", { zeroMessage: "R = 0 Ω: τ = L / R divides by zero. An ideal inductor with no resistance never settles; its current ramps at V/L without limit" }),
  ],
  examples: [
    { label: "10 mH / 100 Ω", values: { l: "10 mH", r: "100 Ω" } },
    { label: "Relay coil 100 mH / 70 Ω", values: { l: "100 mH", r: "70 Ω" } },
    { label: "1 H / 1 kΩ", values: { l: "1 H", r: "1 kΩ" } },
  ],
  assumptions: ["Ideal step input; R includes the coil's own winding resistance.", "Linear inductor (no core saturation)."],
  solve: (c) => {
    const l = c.n("l"), r = c.n("r");
    const tau = rlTau(l, r);
    c.step("Time constant", `τ = L / R = ${c.q(l, "H")} / ${c.q(r, "Ω")}`, c.q(tau, "s"));
    return { outputs: [out("tau", "Time constant τ", tau, "s", { primary: true }), ...settling(c, tau, "current")] };
  },
});

// ---------- Reactance ----------

export const capacitiveReactanceCalc: CalculatorDef = define({
  id: "capacitive-reactance",
  title: "Capacitive reactance",
  group: "ac",
  summary: "A capacitor's opposition to AC: falls as frequency rises.",
  formula: ["Xc = 1 / (2π · f · C)", "Zc = −j·Xc (current leads voltage by 90°)"],
  inputs: [
    num("f", "Frequency", "f", "frequency", "1 kHz", { zeroMessage: "At 0 Hz (DC) a capacitor is an open circuit: Xc = 1 / (2π · 0 · C) is infinite" }),
    num("c", "Capacitance", "C", "capacitance", "1 µF"),
  ],
  examples: [
    { label: "1 µF at 1 kHz", values: { f: "1 kHz", c: "1 µF" } },
    { label: "100 nF at 50 Hz", values: { f: "50 Hz", c: "100 nF" } },
    { label: "10 nF at 1 MHz", values: { f: "1 MHz", c: "10 nF" } },
  ],
  assumptions: ["Ideal capacitor (no ESR or ESL), sinusoidal steady state."],
  solve: (c) => {
    const f = c.n("f"), cap = c.n("c");
    const w = 2 * Math.PI * f;
    const xc = capacitiveReactance(f, cap);
    c.step("Angular frequency", `ω = 2π · f = 2π × ${c.q(f, "Hz")}`, c.q(w, "rad/s"));
    c.step("Reactance", `Xc = 1 / (ω · C) = 1 / (${c.q(w, "rad/s")} × ${c.q(cap, "F")})`, c.q(xc, "Ω"));
    return { outputs: [out("xc", "Reactance Xc", xc, "Ω", { primary: true }), out("w", "Angular frequency ω", w, "rad/s"), out("phase", "Phase of Z", -90, "°")] };
  },
});

export const inductiveReactanceCalc: CalculatorDef = define({
  id: "inductive-reactance",
  title: "Inductive reactance",
  group: "ac",
  summary: "An inductor's opposition to AC: rises with frequency.",
  formula: ["XL = 2π · f · L", "ZL = +j·XL (current lags voltage by 90°)"],
  inputs: [num("f", "Frequency", "f", "frequency", "1 kHz", { allowZero: true }), num("l", "Inductance", "L", "inductance", "10 mH")],
  examples: [
    { label: "10 mH at 1 kHz", values: { f: "1 kHz", l: "10 mH" } },
    { label: "1 µH at 100 MHz", values: { f: "100 MHz", l: "1 µH" } },
    { label: "100 mH at 50 Hz", values: { f: "50 Hz", l: "100 mH" } },
  ],
  assumptions: ["Ideal inductor (no winding resistance or self-capacitance), sinusoidal steady state."],
  solve: (c) => {
    const f = c.n("f"), l = c.n("l");
    const w = 2 * Math.PI * f;
    const xl = inductiveReactance(f, l);
    c.step("Angular frequency", `ω = 2π · f = 2π × ${c.q(f, "Hz")}`, c.q(w, "rad/s"));
    c.step("Reactance", `XL = ω · L = ${c.q(w, "rad/s")} × ${c.q(l, "H")}`, c.q(xl, "Ω"));
    if (f === 0) c.note("At DC an ideal inductor is a short circuit (XL = 0).");
    return { outputs: [out("xl", "Reactance XL", xl, "Ω", { primary: true }), out("w", "Angular frequency ω", w, "rad/s"), out("phase", "Phase of Z", 90, "°")] };
  },
});

// ---------- Resonance and impedance ----------

export const rlcResonance: CalculatorDef = define({
  id: "rlc-resonance",
  title: "RLC resonant frequency",
  group: "ac",
  summary: "Resonance, quality factor and bandwidth of a series RLC circuit.",
  formula: ["f₀ = 1 / (2π√(LC))", "Q = (1/R)·√(L/C)", "BW = f₀ / Q = R / (2πL)"],
  inputs: [
    num("r", "Series resistance", "R", "resistance", "10 Ω", { zeroMessage: "R = 0 Ω makes Q infinite and the bandwidth zero (a lossless resonator). Enter the circuit's series resistance, including coil resistance" }),
    num("l", "Inductance", "L", "inductance", "10 mH"),
    num("c", "Capacitance", "C", "capacitance", "100 nF"),
  ],
  examples: [
    { label: "10 mH, 100 nF, 10 Ω", values: { r: "10 Ω", l: "10 mH", c: "100 nF" } },
    { label: "AM radio tank", values: { r: "5 Ω", l: "250 µH", c: "100 pF" } },
    { label: "Damped: 1 kΩ", values: { r: "1 kΩ", l: "10 mH", c: "100 nF" } },
  ],
  assumptions: ["Series RLC with ideal L and C; R is the total series resistance.", "Bandwidth is between the −3 dB (half-power) points of the current response."],
  solve: (c) => {
    const r = c.n("r"), l = c.n("l"), cap = c.n("c");
    const { q } = c;
    const s = seriesRlc(r, l, cap);
    const z0 = Math.sqrt(l / cap);
    const half = s.bw / 2;
    const f1 = Math.sqrt(s.f0 * s.f0 + half * half) - half;
    const f2 = f1 + s.bw;
    c.step("Resonant frequency", `f₀ = 1 / (2π√(${q(l, "H")} × ${q(cap, "F")}))`, q(s.f0, "Hz"));
    c.step("Angular resonance", `ω₀ = 2π · f₀`, q(s.omega0, "rad/s"));
    c.step("Characteristic impedance", `√(L/C) = √(${q(l, "H")} / ${q(cap, "F")})`, q(z0, "Ω"));
    c.step("Quality factor", `Q = √(L/C) / R = ${q(z0, "Ω")} / ${q(r, "Ω")}`, c.x(s.q));
    c.step("Bandwidth", `BW = R / (2πL) = ${q(r, "Ω")} / (2π × ${q(l, "H")})`, q(s.bw, "Hz"));
    c.step("Half-power points", `f₁,₂ = √(f₀² + (BW/2)²) ∓ BW/2`, `${q(f1, "Hz")}, ${q(f2, "Hz")}`);
    c.note(s.zeta < 1 ? `Underdamped (ζ = ${c.x(s.zeta)}): the step response rings at about f₀.` : `Overdamped or critically damped (ζ = ${c.x(s.zeta)}): no ringing, and Q < 0.5.`);
    return {
      outputs: [
        out("f0", "Resonant frequency f₀", s.f0, "Hz", { primary: true }),
        out("w0", "Angular frequency ω₀", s.omega0, "rad/s"),
        out("q", "Quality factor Q", s.q, ""),
        out("bw", "Bandwidth (−3 dB)", s.bw, "Hz"),
        out("f1", "Lower −3 dB", f1, "Hz"),
        out("f2", "Upper −3 dB", f2, "Hz"),
        out("zeta", "Damping ratio ζ", s.zeta, ""),
        out("z0", "√(L/C)", z0, "Ω"),
      ],
    };
  },
});

export const impedance: CalculatorDef = define({
  id: "impedance",
  title: "Impedance magnitude and phase",
  group: "ac",
  summary: "|Z| and phase of a series R–L–C at one frequency. Enter 0 to leave L or C out.",
  formula: ["Z = R + j(XL − XC)", "|Z| = √(R² + X²)", "φ = atan2(X, R)"],
  inputs: [
    num("f", "Frequency", "f", "frequency", "1 kHz"),
    num("r", "Resistance", "R", "resistance", "100 Ω", { allowZero: true }),
    num("l", "Inductance", "L", "inductance", "10 mH", { allowZero: true, hint: "0 = none" }),
    num("c", "Capacitance", "C", "capacitance", "1 µF", { allowZero: true, hint: "0 = none" }),
  ],
  examples: [
    { label: "100 Ω, 10 mH, 1 µF @ 1 kHz", values: { f: "1 kHz", r: "100 Ω", l: "10 mH", c: "1 µF" } },
    { label: "RL @ 10 kHz", values: { f: "10 kHz", r: "100 Ω", l: "10 mH", c: "0 µF" } },
    { label: "At resonance", values: { f: "5.032921 kHz", r: "10 Ω", l: "10 mH", c: "100 nF" } },
  ],
  assumptions: ["Series connection of ideal R, L and C, sinusoidal steady state.", "C = 0 means no capacitor (a wire), not an open circuit.", "Positive phase: inductive (current lags). Negative: capacitive (current leads)."],
  solve: (c) => {
    const f = c.n("f"), r = c.n("r"), l = c.n("l"), cap = c.n("c");
    if (r === 0 && l === 0 && cap === 0) return err("r", "With R, L and C all 0 there is no component: Z = 0 (a short), and the phase is undefined.");
    const { q } = c;
    const z = seriesImpedance(f, r, l, cap);
    const xl = l > 0 ? inductiveReactance(f, l) : 0;
    const xc = cap > 0 ? capacitiveReactance(f, cap) : 0;
    if (l > 0) c.step("Inductive reactance", `XL = 2π · f · L = 2π × ${q(f, "Hz")} × ${q(l, "H")}`, q(xl, "Ω"));
    if (cap > 0) c.step("Capacitive reactance", `XC = 1 / (2π · f · C) = 1 / (2π × ${q(f, "Hz")} × ${q(cap, "F")})`, q(xc, "Ω"));
    c.step("Net reactance", `X = XL − XC = ${q(xl, "Ω")} − ${q(xc, "Ω")}`, q(z.im, "Ω"));
    c.step("Magnitude", `|Z| = √(R² + X²) = √((${q(r, "Ω")})² + (${q(z.im, "Ω")})²)`, q(z.mag, "Ω"));
    const ph = deg(z.phase);
    c.step("Phase", `φ = atan2(X, R) = atan2(${q(z.im, "Ω")}, ${q(r, "Ω")})`, q(ph, "°"));
    const scale = Math.max(xl, xc, r);
    const character = Math.abs(z.im) <= scale * 1e-4 ? "Resistive (at resonance)" : z.im > 0 ? "Inductive (current lags)" : "Capacitive (current leads)";
    return {
      outputs: [
        out("mag", "Impedance |Z|", z.mag, "Ω", { primary: true }),
        out("phase", "Phase φ", ph, "°"),
        out("re", "Resistance R", z.re, "Ω"),
        out("im", "Reactance X", z.im, "Ω"),
        out("xl", "XL", xl, "Ω"),
        out("xc", "XC", xc, "Ω"),
        out("kind", "Behaviour", z.im, "", { text: character }),
      ],
    };
  },
});

// ---------- Filters ----------

function rcFilter(id: "rc-low-pass" | "rc-high-pass"): CalculatorDef {
  const low = id === "rc-low-pass";
  return define({
    id,
    title: low ? "RC low-pass filter" : "RC high-pass filter",
    group: "ac",
    summary: low ? "First-order RC low-pass: cut-off, gain and phase at a test frequency." : "First-order RC high-pass: cut-off, gain and phase at a test frequency.",
    formula: low
      ? ["fc = 1 / (2π · R · C)", "|H| = 1 / √(1 + (f/fc)²)", "φ = −atan(f/fc)"]
      : ["fc = 1 / (2π · R · C)", "|H| = (f/fc) / √(1 + (f/fc)²)", "φ = 90° − atan(f/fc)"],
    inputs: [
      num("r", "Resistance", "R", "resistance", "1 kΩ"),
      num("c", "Capacitance", "C", "capacitance", "159.15 nF"),
      num("f", "Test frequency", "f", "frequency", "1 kHz", { zeroMessage: low ? "Use a frequency above 0 Hz (at DC a low-pass passes everything: |H| = 1)" : "At 0 Hz (DC) a high-pass blocks completely: |H| = 0 and the gain in dB is −∞" }),
    ],
    examples: low
      ? [
          { label: "1 kΩ, 159 nF @ fc", values: { r: "1 kΩ", c: "159.15 nF", f: "1 kHz" } },
          { label: "Audio 20 kHz", values: { r: "1 kΩ", c: "8.2 nF", f: "20 kHz" } },
          { label: "PWM smoothing", values: { r: "10 kΩ", c: "1 µF", f: "490 Hz" } },
        ]
      : [
          { label: "1 kΩ, 159 nF @ fc", values: { r: "1 kΩ", c: "159.15 nF", f: "1 kHz" } },
          { label: "Audio coupling 20 Hz", values: { r: "10 kΩ", c: "1 µF", f: "20 Hz" } },
          { label: "Remove hum", values: { r: "10 kΩ", c: "100 nF", f: "50 Hz" } },
        ],
    assumptions: ["Driven by an ideal source (0 Ω) into an unloaded output (∞ Ω).", "Ideal R and C; first order, so −20 dB/decade beyond fc.", "Gain in dB is 20·log10 |H| (voltage ratio)."],
    solve: (c) => {
      const r = c.n("r"), cap = c.n("c"), f = c.n("f");
      const { q } = c;
      const fc = rcCutoff(r, cap);
      const h = low ? lowPassResponse(f, fc) : highPassResponse(f, fc);
      const x = f / fc;
      c.step("Cut-off frequency", `fc = 1 / (2π × ${q(r, "Ω")} × ${q(cap, "F")})`, q(fc, "Hz"));
      c.step("Normalised frequency", `f / fc = ${q(f, "Hz")} / ${q(fc, "Hz")}`, c.x(x));
      c.step("Gain", low ? `|H| = 1 / √(1 + ${c.x(x)}²)` : `|H| = ${c.x(x)} / √(1 + ${c.x(x)}²)`, c.x(h.mag));
      c.step("Gain in dB", `20 · log10(${c.x(h.mag)})`, q(h.db, "dB"));
      c.step("Phase", low ? `φ = −atan(${c.x(x)})` : `φ = 90° − atan(${c.x(x)})`, q(deg(h.phase), "°"));
      return {
        outputs: [
          out("fc", "Cut-off fc", fc, "Hz", { primary: true }),
          out("mag", "|H| at f", h.mag, ""),
          out("db", "Gain at f", h.db, "dB"),
          out("phase", "Phase at f", deg(h.phase), "°"),
          out("tau", "Time constant RC", r * cap, "s"),
        ],
      };
    },
  });
}

export const rcLowPass = rcFilter("rc-low-pass");
export const rcHighPass = rcFilter("rc-high-pass");

// ---------- Op-amps ----------

function railsCheck(c: Ctx): ReturnType<typeof err> | null {
  if (c.n("vpos") <= c.n("vneg")) return err("vpos", "V+ must be above V− (e.g. +15 V and −15 V, or +5 V and 0 V).");
  return null;
}

function clip(c: Ctx, vout: number): Output[] {
  const vp = c.n("vpos"), vn = c.n("vneg");
  const clipped = Math.min(Math.max(vout, vn), vp);
  if (clipped !== vout) {
    c.step("Clip to the supply rails", `${c.q(vn, "V")} ≤ Vout ≤ ${c.q(vp, "V")}`, c.q(clipped, "V"));
    c.note(`The ideal output (${c.q(vout, "V")}) is beyond the ${vout > vp ? "V+" : "V−"} rail: the op-amp saturates at ${c.q(clipped, "V")}. Reduce the gain or the input.`, "warn");
    return [out("vout", "Output (clipped)", clipped, "V"), out("videal", "Unclipped output", vout, "V")];
  }
  return [out("vout", "Output voltage", vout, "V")];
}

const RAILS = [
  num("vpos", "Positive rail V+", "V+", "voltage", "15 V", { allowNegative: true, allowZero: true }),
  num("vneg", "Negative rail V−", "V−", "voltage", "-15 V", { allowNegative: true, allowZero: true }),
];

export const invertingAmplifier: CalculatorDef = define({
  id: "inverting-amplifier",
  title: "Inverting op-amp",
  group: "ac",
  summary: "Gain, output and input impedance of an ideal inverting amplifier.",
  formula: ["G = −Rf / Rin", "Vout = G · Vin", "Zin = Rin"],
  inputs: [
    num("rf", "Feedback Rf", "Rf", "resistance", "100 kΩ"),
    num("rin", "Input Rin", "Rin", "resistance", "10 kΩ", { zeroMessage: "Rin = 0 Ω: G = −Rf / 0 is undefined (the source drives the virtual ground directly)" }),
    num("vin", "Input voltage", "Vin", "voltage", "0.5 V", { allowNegative: true, allowZero: true }),
    ...RAILS,
  ],
  examples: [
    { label: "−10× (100k / 10k)", values: { rf: "100 kΩ", rin: "10 kΩ", vin: "0.5 V" } },
    { label: "Clipping at ±15 V", values: { rf: "100 kΩ", rin: "10 kΩ", vin: "2 V" } },
    { label: "Unity inverter", values: { rf: "10 kΩ", rin: "10 kΩ", vin: "1 V" } },
  ],
  assumptions: ["Ideal op-amp: infinite open-loop gain and bandwidth, no offset, infinite input impedance.", "Ideal rail-to-rail output: it can swing exactly to V+ and V− (real parts stop 0.1–2 V short).", "DC or low frequency."],
  solve: (c) => {
    const bad = railsCheck(c);
    if (bad) return bad;
    const rf = c.n("rf"), rin = c.n("rin"), vin = c.n("vin");
    const { q } = c;
    const g = invertingGain(rf, rin);
    const db = 20 * Math.log10(Math.abs(g));
    c.step("Closed-loop gain", `G = −Rf / Rin = −${q(rf, "Ω")} / ${q(rin, "Ω")}`, c.x(g));
    c.step("Gain in dB", `20 · log10|G| = 20 · log10(${c.x(Math.abs(g))})`, q(db, "dB"));
    c.step("Ideal output", `Vout = G · Vin = ${c.x(g)} × ${q(vin, "V")}`, q(g * vin, "V"));
    c.step("Input impedance", `Zin = Rin (virtual ground)`, q(rin, "Ω"));
    return {
      outputs: [out("g", "Gain", g, "", { primary: true, text: `${c.x(g)} V/V` }), out("db", "Gain (dB)", db, "dB"), ...clip(c, g * vin), out("zin", "Input impedance", rin, "Ω")],
    };
  },
});

export const nonInvertingAmplifier: CalculatorDef = define({
  id: "non-inverting-amplifier",
  title: "Non-inverting op-amp",
  group: "ac",
  summary: "Gain, output and input impedance of an ideal non-inverting amplifier.",
  formula: ["G = 1 + Rf / Rg", "Vout = G · Vin", "Zin → ∞ (ideal)"],
  inputs: [
    num("rf", "Feedback Rf", "Rf", "resistance", "90 kΩ", { allowZero: true, hint: "0 = follower" }),
    num("rg", "To ground Rg", "Rg", "resistance", "10 kΩ", { zeroMessage: "Rg = 0 Ω: G = 1 + Rf / 0 is undefined (infinite gain). For a follower, set Rf = 0" }),
    num("vin", "Input voltage", "Vin", "voltage", "0.5 V", { allowNegative: true, allowZero: true }),
    ...RAILS,
  ],
  examples: [
    { label: "10× (90k / 10k)", values: { rf: "90 kΩ", rg: "10 kΩ", vin: "0.5 V" } },
    { label: "Follower", values: { rf: "0 Ω", rg: "10 kΩ", vin: "1 V" } },
    { label: "Single 5 V supply", values: { rf: "47 kΩ", rg: "10 kΩ", vin: "1 V", vpos: "5 V", vneg: "0 V" } },
  ],
  assumptions: ["Ideal op-amp: infinite open-loop gain, bandwidth and input impedance; no offset.", "Ideal rail-to-rail output: it can swing exactly to V+ and V− (real parts stop short).", "DC or low frequency."],
  solve: (c) => {
    const bad = railsCheck(c);
    if (bad) return bad;
    const rf = c.n("rf"), rg = c.n("rg"), vin = c.n("vin");
    const { q } = c;
    const g = nonInvertingGain(rf, rg);
    const db = 20 * Math.log10(g);
    c.step("Closed-loop gain", `G = 1 + Rf / Rg = 1 + ${q(rf, "Ω")} / ${q(rg, "Ω")}`, c.x(g));
    c.step("Gain in dB", `20 · log10(${c.x(g)})`, q(db, "dB"));
    c.step("Ideal output", `Vout = G · Vin = ${c.x(g)} × ${q(vin, "V")}`, q(g * vin, "V"));
    return {
      outputs: [
        out("g", "Gain", g, "", { primary: true, text: `${c.x(g)} V/V` }),
        out("db", "Gain (dB)", db, "dB"),
        ...clip(c, g * vin),
        out("zin", "Input impedance", Number.POSITIVE_INFINITY, "Ω", { allowInfinite: true, text: "∞ (ideal)" }),
      ],
    };
  },
});

export const AC_CALCULATORS: ReadonlyArray<CalculatorDef> = [
  rcTimeConstant,
  rlTimeConstant,
  capacitiveReactanceCalc,
  inductiveReactanceCalc,
  rlcResonance,
  impedance,
  rcLowPass,
  rcHighPass,
  invertingAmplifier,
  nonInvertingAmplifier,
];
