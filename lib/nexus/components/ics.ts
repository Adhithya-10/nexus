// Integrated circuits: LM358 dual op-amp, NE555 timer, 74HC00 quad NAND. All in DIP (PDIP) packages.

import { amax, part, rec, t, typ, type PartEntry } from "./define.ts";

export const lm358: PartEntry = part(
  {
    id: "op-amp-lm358",
    name: "Op-amp (LM358)",
    category: "integrated-circuit",
    variant: "LM358 dual operational amplifier, PDIP-8 (TI LM358, original non-B version)",
    summary: "Two general-purpose op-amps that run from a single supply, with inputs that work down to ground.",
    principle: [
      "Each amplifier has a very high open-loop gain (about 100 V/mV), so with negative feedback the output moves until the two inputs are almost equal; the feedback network, not the chip, then sets the gain.",
      "The input stage is PNP, so the common-mode range includes the negative rail (ground in single-supply use) but stops about 1.5–2 V below V+.",
      "The output can pull close to ground at light load but does not reach V+: it tops out about 1.5 V below it, and the class-B output stage shows crossover distortion.",
      "Gain-bandwidth is about 0.7 MHz and slew rate about 0.3 V/µs: suited to sensors, DC and audio-band signals.",
    ],
    terminals: [
      t("1", "OUT1", "output", { pin: 1, description: "Output, amplifier 1" }),
      t("2", "IN1−", "analog", { pin: 2, description: "Inverting input, amplifier 1" }),
      t("3", "IN1+", "analog", { pin: 3, description: "Non-inverting input, amplifier 1" }),
      t("4", "GND / V−", "ground", { pin: 4, description: "Negative supply, or ground in single-supply use" }),
      t("5", "IN2+", "analog", { pin: 5, description: "Non-inverting input, amplifier 2" }),
      t("6", "IN2−", "analog", { pin: 6, description: "Inverting input, amplifier 2" }),
      t("7", "OUT2", "output", { pin: 7, description: "Output, amplifier 2" }),
      t("8", "V+", "power", { pin: 8, description: "Positive supply" }),
    ],
    typical: [
      typ("vos", "Input offset voltage", "voltage", { typ: 3e-3, max: 7e-3 }, { conditions: "TA = 25 °C, VS = 5–30 V, VCM = 0 V, VO = 1.4 V", note: "9 mV max over 0–70 °C" }),
      typ("ib", "Input bias current", "current", { typ: 20e-9, max: 250e-9 }, { conditions: "TA = 25 °C" }),
      typ("avol", "Large-signal voltage gain", "other", { min: 25, typ: 100 }, { unit: "V/mV", conditions: "VS = 15 V, VO = 1 V to 11 V, RL ≥ 2 kΩ" }),
      typ("gbw", "Gain-bandwidth product", "frequency", { typ: 0.7e6 }),
      typ("sr", "Slew rate", "other", { typ: 0.3 }, { unit: "V/µs" }),
      typ("icc", "Supply current (both amplifiers)", "current", { typ: 0.7e-3, max: 1.2e-3 }, { conditions: "V+ = 5 V, no load" }),
      typ("vcm", "Common-mode input range", "other", {}, { note: "0 V to V+ − 1.5 V", conditions: "V+ = 30 V, TA = 25 °C" }),
      typ("voh", "Output high swing", "other", {}, { note: "About V+ − 1.5 V; lower with heavier loads", conditions: "Light load" }),
      typ("isc", "Output short-circuit current", "current", { typ: 40e-3, max: 60e-3 }, { conditions: "VS = 10 V, VO = VS / 2" }),
    ],
    recommended: [
      rec("vs", "Supply voltage, single", "voltage", { min: 3, max: 30 }),
      rec("vs-dual", "Supply voltage, split", "other", { min: 1.5, max: 15 }, { unit: "±V" }),
      rec("vcm", "Common-mode input voltage", "other", {}, { note: "V− to V+ − 2 V" }),
      rec("ta", "Operating temperature", "temperature", { min: 0, max: 70 }, { unit: "°C", note: "LM358 (commercial); LM258/LM2904 cover wider ranges" }),
    ],
    absoluteMax: [
      amax("vs", "Supply voltage V+", "voltage", { max: 32 }, { note: "Or ±16 V" }),
      amax("vid", "Differential input voltage", "voltage", { min: -32, max: 32 }),
      amax("vin", "Input voltage, either input", "voltage", { min: -0.3, max: 32 }),
      amax("tsc", "Output short to ground, duration", "other", {}, { note: "Continuous", conditions: "V+ ≤ 15 V, TA = 25 °C" }),
      amax("tstg", "Storage temperature", "temperature", { min: -65, max: 150 }, { unit: "°C" }),
    ],
    applications: ["Sensor signal conditioning (single supply, ground-sensing)", "Comparators for slow signals", "Active filters below a few kHz", "Current sensing across a low-side shunt", "Voltage followers and reference buffers"],
    cautions: [
      "The output does not swing to V+: it reaches only about V+ − 1.5 V. Use a rail-to-rail output op-amp if you need the full range.",
      "Inputs must stay below V+ − 1.5 V for linear operation (and below V+ − 2 V over temperature).",
      "Crossover distortion is visible at higher frequencies; a pull-down on the output (to force class-A) reduces it.",
      "Tie unused amplifiers as followers with the input at mid-supply so they do not oscillate.",
      "Decouple V+ with 100 nF close to pin 8.",
    ],
    sources: [
      { title: "LMx58, LMx58x, LM2904x Industry-Standard Dual Operational Amplifiers (SLOS068AB, Oct 2024)", publisher: "Texas Instruments", url: "https://www.ti.com/lit/pdf/slos068", note: "LM358 (non-A, non-B) columns: §5.1 Absolute Maximum Ratings, §5.3 Recommended Operating Conditions, §5.7 Electrical Characteristics: LM358, LM358A" },
    ],
    verify: [
      "Other makers' LM358 (onsemi, ST) and TI's LM358B/LM358A revisions have different figures (LM358B: 1.2 MHz GBW, 36 V supply); only TI's original LM358 columns were checked",
    ],
    tags: ["op-amp", "operational amplifier", "LM358", "dual", "single supply", "DIP-8", "comparator", "analog"],
    related: ["timer-ne555", "resistor", "capacitor"],
    lessons: ["op-amps"],
  },
  "3–32 V single supply · 0.7 MHz",
  { kind: "dip", pins: 8, label: "PDIP-8" },
);

export const ne555: PartEntry = part(
  {
    id: "timer-ne555",
    name: "555 timer (NE555)",
    category: "integrated-circuit",
    variant: "NE555 bipolar timer, PDIP-8 (TI NE555)",
    summary: "Two comparators, a flip-flop and a discharge transistor that make accurate delays and oscillators from an R and a C.",
    principle: [
      "An internal three-resistor divider sets thresholds at 2/3 VCC (THRES) and 1/3 VCC (TRIG). Trigger below 1/3 VCC sets the flip-flop (output high); threshold above 2/3 VCC resets it (output low) and turns on the discharge transistor.",
      "Monostable: one trigger produces one pulse of width t = 1.1·R·C.",
      "Astable: the capacitor cycles between 1/3 and 2/3 VCC through RA and RB, giving f ≈ 1.44 / ((RA + 2RB)·C) with a high time of 0.693·(RA + RB)·C and a low time of 0.693·RB·C.",
      "Because the thresholds are ratios of VCC, timing is to first order independent of the supply voltage.",
    ],
    terminals: [
      t("1", "GND", "ground", { pin: 1 }),
      t("2", "TRIG", "input", { pin: 2, description: "Trigger: below 1/3 VCC sets the output high" }),
      t("3", "OUT", "output", { pin: 3, description: "Totem-pole output, sources or sinks up to 200 mA" }),
      t("4", "RESET", "input", { pin: 4, description: "Active low; tie to VCC when unused" }),
      t("5", "CONT", "analog", { pin: 5, description: "Control voltage: the 2/3 VCC node; decouple with 10 nF when unused" }),
      t("6", "THRES", "input", { pin: 6, description: "Threshold: above 2/3 VCC resets the output low" }),
      t("7", "DISCH", "output", { pin: 7, description: "Open-collector discharge, on while the output is low" }),
      t("8", "VCC", "power", { pin: 8 }),
    ],
    typical: [
      typ("vth", "Threshold voltage", "other", { typ: 66.7 }, { unit: "% of VCC" }),
      typ("vthres", "THRES voltage level", "voltage", { min: 2.4, typ: 3.3, max: 4.2 }, { conditions: "VCC = 5 V" }),
      typ("vtrig", "TRIG voltage level", "voltage", { min: 1.1, typ: 1.67, max: 2.2 }, { conditions: "VCC = 5 V" }),
      typ("icc-5", "Supply current, output low", "current", { typ: 3e-3, max: 6e-3 }, { conditions: "VCC = 5 V, no load" }),
      typ("icc-15", "Supply current, output low", "current", { typ: 10e-3, max: 15e-3 }, { conditions: "VCC = 15 V, no load" }),
      typ("tc", "Temperature coefficient of timing interval (monostable)", "other", { typ: 50 }, { unit: "ppm/°C", conditions: "RA = 2 kΩ to 100 kΩ, C = 0.1 µF, TA = 0–70 °C" }),
      typ("ksv", "Supply-voltage sensitivity of timing interval (monostable)", "other", { typ: 0.1, max: 0.5 }, { unit: "%/V", conditions: "RA = 2 kΩ to 100 kΩ, C = 0.1 µF" }),
      typ("vol", "Output low voltage", "voltage", { typ: 0.1, max: 0.35 }, { conditions: "VCC = 5 V, IOL = 5 mA" }),
      typ("voh", "Output high voltage", "voltage", { min: 2.75, typ: 3.3 }, { conditions: "VCC = 5 V, IOH = −100 mA" }),
    ],
    recommended: [
      rec("vcc", "Supply voltage", "voltage", { min: 4.5, max: 16 }),
      rec("io", "Output current", "current", { max: 200e-3 }, { note: "Continuous output current is limited by package dissipation" }),
      rec("ta", "Operating temperature", "temperature", { min: 0, max: 70 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("vcc", "Supply voltage VCC", "voltage", { max: 18 }),
      amax("vin", "Input voltage (CONT, RESET, THRES, TRIG)", "other", {}, { note: "Must not exceed VCC" }),
      amax("io", "Output current", "current", { min: -225e-3, max: 225e-3 }),
      amax("tj", "Junction temperature", "temperature", { max: 150 }, { unit: "°C" }),
      amax("tstg", "Storage temperature", "temperature", { min: -65, max: 150 }, { unit: "°C" }),
    ],
    applications: ["Monostable delays and pulse stretchers", "Astable oscillators (LED flashers, tone generators)", "PWM generation", "Debouncing and missing-pulse detection"],
    cautions: [
      "The bipolar NE555 draws large supply current spikes at each output transition: decouple VCC with 100 nF plus 10 µF close to the chip.",
      "Minimum supply is 4.5 V: for 3.3 V systems use a CMOS 555 (TLC555, LMC555, ICM7555).",
      "Electrolytic timing capacitors have wide tolerance and leakage; use film or C0G for accurate timing.",
    ],
    sources: [{ title: "NA555, NE555, SA555, SE555 Precision Timers (SLFS022K, Mar 2026)", publisher: "Texas Instruments", url: "https://www.ti.com/lit/ds/symlink/ne555.pdf", note: "NE555 columns of §5.1 Absolute Maximum Ratings (VCC 18 V, inputs ≤ VCC, ±225 mA, TJ 150 °C), §5.3 Recommended (4.5–16 V, ±200 mA, 0–70 °C), §5.5 Electrical and §5.6 Switching Characteristics. Revision K no longer lists an initial timing error." }],
    verify: [],
    tags: ["555", "NE555", "timer", "oscillator", "astable", "monostable", "PWM", "DIP-8"],
    related: ["capacitor", "resistor", "op-amp-lm358", "led"],
    lessons: ["capacitors-charging"],
  },
  "4.5–16 V · 200 mA output",
  { kind: "dip", pins: 8, label: "PDIP-8" },
);

const gate = (n: number, a: number, b: number, y: number) => [
  t(String(a), `${n}A`, "input" as const, { pin: a, description: `Gate ${n}, input A` }),
  t(String(b), `${n}B`, "input" as const, { pin: b, description: `Gate ${n}, input B` }),
  t(String(y), `${n}Y`, "output" as const, { pin: y, description: `Gate ${n}, output Y = NOT(${n}A AND ${n}B)` }),
];

export const hc00: PartEntry = part(
  {
    id: "logic-74hc00",
    name: "Quad NAND gate (74HC00)",
    category: "integrated-circuit",
    variant: "74HC00 (TI SN74HC00N; Nexperia 74HC00N is equivalent), four 2-input NAND gates, PDIP-14",
    summary: "Four independent 2-input NAND gates in high-speed CMOS: the universal gate from which any logic can be built.",
    principle: [
      "Each gate is a CMOS NAND: two PMOS transistors in parallel to VCC and two NMOS in series to GND. The output is low only when both inputs are high: Y = ¬(A·B).",
      "CMOS draws almost no static current; power is spent charging load capacitance on each transition (P ≈ C·V²·f).",
      "Thresholds scale with VCC: at 4.5 V an input must exceed 3.15 V to read high and stay below 1.35 V to read low.",
    ],
    terminals: [
      ...gate(1, 1, 2, 3),
      ...gate(2, 4, 5, 6),
      t("7", "GND", "ground", { pin: 7 }),
      t("8", "3Y", "output", { pin: 8, description: "Gate 3, output Y = NOT(3A AND 3B)" }),
      t("9", "3A", "input", { pin: 9, description: "Gate 3, input A" }),
      t("10", "3B", "input", { pin: 10, description: "Gate 3, input B" }),
      t("11", "4Y", "output", { pin: 11, description: "Gate 4, output Y = NOT(4A AND 4B)" }),
      t("12", "4A", "input", { pin: 12, description: "Gate 4, input A" }),
      t("13", "4B", "input", { pin: 13, description: "Gate 4, input B" }),
      t("14", "VCC", "power", { pin: 14 }),
    ],
    typical: [
      typ("tpd", "Propagation delay", "time", { typ: 9e-9, max: 18e-9 }, { conditions: "VCC = 4.5 V, CL = 50 pF, TA = 25 °C" }),
      typ("vih", "High-level input voltage", "voltage", { min: 3.15 }, { conditions: "VCC = 4.5 V" }),
      typ("vil", "Low-level input voltage", "voltage", { max: 1.35 }, { conditions: "VCC = 4.5 V" }),
      typ("voh", "High-level output voltage", "voltage", { min: 3.98 }, { conditions: "VCC = 4.5 V, IOH = −4 mA" }),
      typ("vol", "Low-level output voltage", "voltage", { max: 0.26 }, { conditions: "VCC = 4.5 V, IOL = 4 mA" }),
      typ("icc", "Quiescent supply current", "current", { max: 2e-6 }, { conditions: "VCC = 6 V, inputs at VCC or GND, TA = 25 °C" }),
    ],
    recommended: [
      rec("vcc", "Supply voltage", "voltage", { min: 2, typ: 5, max: 6 }),
      rec("vin", "Input voltage", "other", {}, { note: "0 V to VCC" }),
      rec("tt", "Input transition time", "time", { max: 500e-9 }, { conditions: "VCC = 4.5 V" }),
      rec("ta", "Operating temperature", "temperature", { min: -40, max: 85 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("vcc", "Supply voltage VCC", "voltage", { min: -0.5, max: 7 }),
      amax("iik", "Input clamp current", "current", { min: -20e-3, max: 20e-3 }, { conditions: "VI < 0 or VI > VCC" }),
      amax("io", "Output current, per output", "current", { min: -25e-3, max: 25e-3 }),
      amax("icc", "Continuous current through VCC or GND", "current", { min: -50e-3, max: 50e-3 }),
      amax("tstg", "Storage temperature", "temperature", { min: -65, max: 150 }, { unit: "°C" }),
    ],
    applications: ["Glue logic and inversion", "SR latches from cross-coupled gates", "Simple oscillators and debouncers", "Teaching universal logic"],
    cautions: [
      "Never leave CMOS inputs floating: tie unused inputs to VCC or GND.",
      "HC inputs need CMOS levels: a 3.3 V signal is not a reliable high for a 74HC at 5 V (use 74HCT).",
      "Decouple VCC with 100 nF close to pin 14.",
    ],
    sources: [
      { title: "SNx4HC00 Quadruple 2-Input Positive-NAND Gates (SCLS181H, Aug 2021)", publisher: "Texas Instruments", url: "https://www.ti.com/lit/ds/symlink/sn74hc00.pdf", note: "SN74HC00 columns: every value on this page was checked against it" },
      { title: "74HC00; 74HCT00 Quad 2-input NAND gate", publisher: "Nexperia", url: "https://assets.nexperia.com/documents/data-sheet/74HC_HCT00.pdf", note: "Not checked: the server refused automated download (HTTP 403)" },
    ],
    verify: ["Nexperia 74HC00 figures (propagation delay, temperature range) were not checked: its datasheet could not be downloaded"],
    tags: ["logic", "NAND", "74HC00", "CMOS", "gate", "DIP-14", "digital"],
    related: ["led", "resistor", "timer-ne555"],
    lessons: ["logic-gates"],
  },
  "2–6 V · tpd ≈ 9 ns",
  { kind: "dip", pins: 14, label: "PDIP-14" },
);

export const ICS: ReadonlyArray<PartEntry> = [lm358, ne555, hc00];
