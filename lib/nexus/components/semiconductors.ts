// Discrete semiconductors: 1N4007, generic 5 mm LED, 1N4733A, 2N3904, 2N7000.

import { amax, part, rec, t, typ, type PartEntry } from "./define.ts";

export const diode: PartEntry = part(
  {
    id: "diode",
    name: "Rectifier diode (1N4007)",
    category: "semiconductor",
    variant: "1N4007, 1 A / 1000 V general-purpose rectifier, DO-41 (DO-204AL) axial",
    summary: "A silicon PN junction that conducts in one direction: the standard 1 A mains-rated rectifier.",
    principle: [
      "A PN junction conducts when the anode is more positive than the cathode by about 0.6–0.7 V at small currents (up to about 1 V at 1 A), and blocks when reverse-biased.",
      "Forward current follows the Shockley equation, I = Is·(e^(V/(n·VT)) − 1): a small rise in voltage produces a large rise in current.",
      "In reverse it leaks only microamps until the repetitive peak reverse voltage rating; beyond it the junction breaks down.",
      "It is a slow (standard-recovery) diode: fine at 50/60 Hz, poor in fast switching circuits, where a fast-recovery or Schottky diode is used instead.",
    ],
    terminals: [
      t("anode", "Anode (A)", "passive", { pin: 1, description: "Unmarked end." }),
      t("cathode", "Cathode (K)", "passive", { pin: 2, description: "End with the silver/white band." }),
    ],
    typical: [
      typ("vf", "Forward voltage", "voltage", { max: 1.1 }, { conditions: "IF = 1.0 A, TA = 25 °C" }),
      typ("ir", "Reverse current at rated VR", "current", { max: 5e-6 }, { conditions: "VR = 1000 V, TA = 25 °C" }),
      typ("ir-hot", "Reverse current at rated VR, hot", "current", { max: 50e-6 }, { conditions: "VR = 1000 V, TA = 125 °C" }),
      typ("cj", "Junction capacitance", "capacitance", { typ: 15e-12 }, { conditions: "VR = 4 V, f = 1 MHz" }),
    ],
    recommended: [
      rec("if-avg", "Average forward current", "current", { max: 1.0 }, { conditions: "TA = 75 °C, 9.5 mm lead length", note: "Design with margin: 0.5–0.7 A continuous for cool running" }),
      rec("vr", "Working reverse voltage", "voltage", { max: 700 }, { note: "Common 70 % derating of VRRM" }),
    ],
    absoluteMax: [
      amax("vrrm", "Repetitive peak reverse voltage (VRRM)", "voltage", { max: 1000 }),
      amax("vrms", "RMS reverse voltage", "voltage", { max: 700 }),
      amax("vdc", "DC blocking voltage", "voltage", { max: 1000 }),
      amax("if-av", "Average rectified forward current IF(AV)", "current", { max: 1.0 }, { conditions: "TA = 75 °C" }),
      amax("ifsm", "Peak forward surge current IFSM", "current", { max: 30 }, { conditions: "8.3 ms single half-sine wave" }),
      amax("tj", "Junction and storage temperature", "temperature", { min: -50, max: 150 }, { unit: "°C" }),
    ],
    applications: ["Mains and transformer rectifiers", "Reverse-polarity protection", "Flyback (freewheel) diode across relay coils and motors at low switching speed", "Steering and isolation"],
    cautions: ["Slow reverse recovery (microseconds): not for switch-mode converters above a few kHz.", "The band marks the cathode."],
    sources: [
      { title: "1N4001 thru 1N4007 General Purpose Plastic Rectifier (doc. 88503, rev. 29-Apr-2020)", publisher: "Vishay General Semiconductor", url: "https://www.vishay.com/docs/88503/1n4001.pdf", note: "Reference for every value on this page (1N4007 column)" },
      { title: "1N4001–1N4007 Axial-Lead Standard Recovery Rectifiers (Rev. 18, June 2024)", publisher: "onsemi", url: "https://www.onsemi.com/pdf/datasheet/1n4001-d.pdf", note: "Differs from Vishay: VF 0.93 V typ / 1.1 V max at 1 A; IR 10 µA max at 25 °C and 50 µA max at 100 °C; TJ and Tstg −65 to +150 °C; no junction capacitance given" },
    ],
    verify: [],
    tags: ["diode", "rectifier", "1N4007", "1N400x", "DO-41", "PN junction", "flyback", "D"],
    spice: { prefix: "D", model: "1N4007", nodes: ["anode", "cathode"] },
    related: ["zener-diode", "led", "relay-srd-05vdc"],
    lessons: ["diodes-leds"],
  },
  "1000 V · 1 A · VF ≤ 1.1 V",
  { kind: "two-terminal", style: "diode", pins: ["anode", "cathode"], label: "DO-41 axial" },
);

export const led: PartEntry = part(
  {
    id: "led",
    name: "LED (5 mm)",
    category: "semiconductor",
    variant: "Generic 5 mm (T-1¾) through-hole indicator LED, diffused or clear, 20 mA class (ratings from the Kingbright WP7113SRD/D red lamp)",
    summary: "A diode that emits light when forward-biased; its forward voltage depends on colour (semiconductor material).",
    principle: [
      "In a direct-bandgap junction, electrons and holes recombining across the junction release photons whose energy is close to the bandgap: wider bandgap, shorter wavelength.",
      "The forward voltage is therefore set by colour: about 1.8–2.2 V for red (AlGaInP/GaAsP), about 2.0–2.4 V for yellow and yellow-green (GaP), and about 2.8–3.6 V for true green, blue and white (InGaN).",
      "Above threshold, current rises steeply with voltage, so an LED is driven from a current-limiting resistor or a constant-current source: R = (Vs − VF) / IF.",
      "Brightness is roughly proportional to current; it is dimmed by PWM rather than by lowering the voltage.",
    ],
    terminals: [
      t("anode", "Anode (+)", "passive", { pin: 1, description: "Longer lead; connects toward the positive supply." }),
      t("cathode", "Cathode (−)", "passive", { pin: 2, description: "Shorter lead, flat edge on the rim of the package." }),
    ],
    typical: [
      typ("vf-red", "Forward voltage, red", "voltage", { min: 1.8, typ: 2.0, max: 2.2 }, { conditions: "IF = 20 mA" }),
      typ("vf-yellow", "Forward voltage, yellow / orange", "voltage", { min: 1.9, typ: 2.1, max: 2.4 }, { conditions: "IF = 20 mA" }),
      typ("vf-yg", "Forward voltage, yellow-green (GaP)", "voltage", { min: 2.0, typ: 2.2, max: 2.5 }, { conditions: "IF = 20 mA" }),
      typ("vf-green", "Forward voltage, true green (InGaN)", "voltage", { min: 2.8, typ: 3.1, max: 3.6 }, { conditions: "IF = 20 mA" }),
      typ("vf-blue", "Forward voltage, blue / white (InGaN)", "voltage", { min: 2.8, typ: 3.1, max: 3.6 }, { conditions: "IF = 20 mA" }),
      typ("angle", "Viewing angle (2θ½)", "other", { min: 15, max: 60 }, { unit: "°", note: "Narrow for clear lenses, wide for diffused" }),
    ],
    recommended: [
      rec("if", "Forward current, continuous", "current", { min: 2e-3, typ: 10e-3, max: 20e-3 }, { note: "Modern high-efficiency LEDs are bright at 2–10 mA" }),
      rec("temp", "Operating temperature", "temperature", { min: -40, max: 85 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("if-dc", "DC forward current", "current", { max: 30e-3 }, { conditions: "TA = 25 °C" }),
      amax("if-peak", "Peak forward current", "current", { max: 155e-3 }, { conditions: "Duty 1/10, pulse width 0.1 ms", note: "Kingbright WP7113SRD/D; other LEDs are often rated 100 mA" }),
      amax("vr", "Reverse voltage", "voltage", { max: 5 }, { conditions: "IR test only; LEDs are not rated for reverse operation" }),
      amax("pd", "Power dissipation", "power", { max: 75e-3 }, { conditions: "TA = 25 °C", note: "Kingbright WP7113SRD/D (red); InGaN blue/white/green lamps are typically rated about 100–120 mW" }),
      amax("tj", "Junction temperature", "temperature", { max: 115 }, { unit: "°C", note: "Kingbright WP7113SRD/D" }),
    ],
    applications: ["Status and power indicators", "Optocoupler and IR remote emitters (IR variants)", "Seven-segment and bar displays", "Low-power illumination"],
    cautions: [
      "Never connect an LED straight across a supply or a GPIO: always limit the current.",
      "Reverse voltage above about 5 V can destroy the junction; add an antiparallel diode on AC.",
      "Blue and white LEDs need about 3 V or more: a 3.3 V GPIO leaves little headroom for the resistor.",
      "Many LEDs are sensitive to electrostatic discharge, especially InGaN types.",
    ],
    sources: [
      { title: "Representative 5 mm round LED lamp datasheets (e.g. 333-2SURD/S530-A3)", publisher: "Everlight Electronics" },
      { title: "WP7113SRD/D T-1¾ (5 mm) solid state lamp, Super Bright Red (DSAF2433, Rev V.9A, 2020)", publisher: "Kingbright", url: "https://www.kingbrightusa.com/images/catalog/SPEC/WP7113SRD-D.pdf", note: "Reference part for the ratings: VF 1.85 V typ / 2.5 V max at 20 mA, IF 30 mA, IFM 155 mA (1/10 duty, 0.1 ms), PD 75 mW, VR 5 V (IR ≤ 10 µA), Tj 115 °C, −40 to +85 °C" },
    ],
    verify: ["The per-colour forward-voltage ranges are typical industry figures, not one datasheet: check the exact LED (colour, manufacturer) for VF, maximum current and intensity", "Ratings are the Kingbright red lamp's; InGaN (blue, white, true green) lamps differ in power dissipation and peak current"],
    tags: ["LED", "light emitting diode", "indicator", "5 mm", "T-1 3/4", "forward voltage", "D"],
    spice: { prefix: "D", model: "LED_RED", nodes: ["anode", "cathode"] },
    related: ["resistor", "diode", "bjt-2n3904"],
    lessons: ["diodes-leds", "ohms-law"],
  },
  "VF 1.8–3.6 V · 20 mA",
  { kind: "two-terminal", style: "led", pins: ["anode", "cathode"], label: "5 mm T-1¾" },
);

export const zener: PartEntry = part(
  {
    id: "zener-diode",
    name: "Zener diode (1N4733A, 5.1 V)",
    category: "semiconductor",
    variant: "1N4733A (Vishay), 5.1 V ±5 %, 1 W class, DO-41 (DO-204AL) axial",
    summary: "A diode designed to conduct in reverse at a precise breakdown voltage, used as a voltage reference or clamp.",
    principle: [
      "Heavily doped junctions break down in reverse at a well-defined voltage; around 5 V, Zener (tunnelling) and avalanche mechanisms combine, which gives this voltage a near-zero temperature coefficient.",
      "Above the knee current, the reverse voltage stays close to VZ while the current varies, so a series resistor plus a Zener makes a simple shunt regulator: R = (Vin − VZ) / (IZ + Iload).",
      "Forward-biased, it behaves as an ordinary silicon diode.",
    ],
    terminals: [
      t("anode", "Anode (A)", "passive", { pin: 1 }),
      t("cathode", "Cathode (K)", "passive", { pin: 2, description: "Banded end. In regulation the cathode is the more positive terminal." }),
    ],
    typical: [
      typ("vz", "Zener voltage VZ", "voltage", { min: 4.845, typ: 5.1, max: 5.355 }, { conditions: "IZT = 49 mA, TA = 25 °C", note: "±5 % (A suffix)" }),
      typ("zzt", "Dynamic impedance ZZT", "resistance", { max: 7 }, { conditions: "IZT = 49 mA" }),
      typ("zzk", "Knee impedance ZZK", "resistance", { max: 550 }, { conditions: "IZK = 1 mA" }),
      typ("ir", "Reverse leakage current", "current", { max: 10e-6 }, { conditions: "VR = 1 V, TA = 25 °C" }),
      typ("vf", "Forward voltage", "voltage", { max: 1.2 }, { conditions: "IF = 200 mA" }),
    ],
    recommended: [rec("iz", "Zener current for regulation", "current", { min: 1e-3, max: 178e-3 }, { note: "Above the knee (IZK = 1 mA) and below IZM; 5–50 mA is a typical design range" })],
    absoluteMax: [
      amax("pd", "Power dissipation Ptot", "power", { max: 1.3 }, { conditions: "TA = 25 °C, leads 4 mm from the case held at ambient", note: "Vishay rating (RthJA 110 K/W); onsemi rates the same part 1 W" }),
      amax("izm", "Maximum Zener current IZM", "current", { max: 178e-3 }, { conditions: "Vishay table, TA = 25 °C" }),
      amax("tj", "Junction temperature", "temperature", { max: 175 }, { unit: "°C" }),
      amax("tstg", "Storage temperature", "temperature", { min: -65, max: 175 }, { unit: "°C" }),
    ],
    applications: ["Shunt voltage reference and simple regulators", "Overvoltage clamping on inputs", "Level shifting", "Gate-source protection on MOSFETs (lower-voltage Zeners)"],
    cautions: [
      "A Zener shunt regulator wastes power continuously; check P = VZ · IZ at minimum load.",
      "The knee is soft at low current: regulation is poor below a few milliamps.",
    ],
    sources: [
      { title: "1N4728A to 1N4764A Zener Diodes (doc. 85816, Rev. 2.7, 07-Nov-2024)", publisher: "Vishay Semiconductors", url: "https://www.vishay.com/docs/85816/1n4728a.pdf", note: "Reference for every value on this page (1N4733A row): VZ 5.1 V at IZT 49 mA, ZZT ≤ 7 Ω, ZZK ≤ 550 Ω at 1 mA, IR ≤ 10 µA at 1 V, IZM 178 mA, VF ≤ 1.2 V at 200 mA" },
      { title: "1N4728A–1N4764A Zener Voltage Regulators, 1 W", publisher: "onsemi", url: "https://www.onsemi.com/pdf/datasheet/1n4728a-d.pdf", note: "Not checked: the server returned a web page instead of the PDF" },
    ],
    verify: ["onsemi's ratings (1 W, junction up to 200 °C) could not be downloaded to confirm; other makers' 1N4733A differ in power and temperature limits"],
    tags: ["zener", "1N4733A", "5.1 V", "reference", "regulator", "clamp", "DO-41", "D"],
    spice: { prefix: "D", model: "1N4733A", nodes: ["anode", "cathode"] },
    related: ["diode", "resistor", "led"],
    lessons: ["diodes-leds"],
  },
  "VZ 5.1 V ±5 % · 1 W",
  { kind: "two-terminal", style: "diode", pins: ["anode", "cathode"], label: "DO-41 axial" },
);

export const bjt: PartEntry = part(
  {
    id: "bjt-2n3904",
    name: "NPN BJT (2N3904)",
    category: "semiconductor",
    variant: "2N3904 NPN general-purpose transistor, TO-92 (onsemi pinout: 1 E, 2 B, 3 C)",
    summary: "A small-signal NPN bipolar transistor: a base current controls a collector current about 100 times larger.",
    principle: [
      "Two back-to-back PN junctions share a thin base. Forward-biasing the base-emitter junction (VBE ≈ 0.65 V) injects electrons that mostly diffuse across the base into the reverse-biased collector.",
      "In the active region IC ≈ hFE·IB; hFE varies widely between parts and with current and temperature, so good designs depend on resistor ratios rather than on hFE.",
      "As a switch it is driven into saturation (IB ≳ IC/10), where VCE(sat) falls to about 0.2 V.",
    ],
    terminals: [
      t("emitter", "Emitter (E)", "passive", { pin: 1 }),
      t("base", "Base (B)", "input", { pin: 2 }),
      t("collector", "Collector (C)", "passive", { pin: 3 }),
    ],
    typical: [
      typ("hfe", "DC current gain hFE", "dimensionless", { min: 100, max: 300 }, { conditions: "IC = 10 mA, VCE = 1 V" }),
      typ("hfe-100", "DC current gain hFE", "dimensionless", { min: 30 }, { conditions: "IC = 100 mA, VCE = 1 V" }),
      typ("vcesat", "Collector-emitter saturation voltage", "voltage", { max: 0.2 }, { conditions: "IC = 10 mA, IB = 1 mA" }),
      typ("vcesat-50", "Collector-emitter saturation voltage", "voltage", { max: 0.3 }, { conditions: "IC = 50 mA, IB = 5 mA" }),
      typ("vbesat", "Base-emitter saturation voltage", "voltage", { min: 0.65, max: 0.85 }, { conditions: "IC = 10 mA, IB = 1 mA" }),
      typ("ft", "Transition frequency fT", "frequency", { min: 300e6 }, { conditions: "IC = 10 mA, VCE = 20 V, f = 100 MHz" }),
    ],
    recommended: [
      rec("ic", "Collector current (switching)", "current", { max: 100e-3 }, { note: "Gain falls and VCE(sat) rises toward 200 mA; use a larger transistor or a MOSFET above about 100 mA" }),
      rec("vce", "Collector-emitter voltage", "voltage", { max: 30 }, { note: "Margin below VCEO" }),
    ],
    absoluteMax: [
      amax("vceo", "Collector-emitter voltage VCEO", "voltage", { max: 40 }),
      amax("vcbo", "Collector-base voltage VCBO", "voltage", { max: 60 }),
      amax("vebo", "Emitter-base voltage VEBO", "voltage", { max: 6 }),
      amax("ic", "Collector current, continuous", "current", { max: 200e-3 }),
      amax("pd", "Total power dissipation", "power", { max: 0.625 }, { conditions: "TA = 25 °C; derate 5 mW/°C" }),
      amax("tj", "Junction and storage temperature", "temperature", { min: -55, max: 150 }, { unit: "°C" }),
    ],
    applications: ["Switching LEDs, relays and small loads from a GPIO", "Small-signal amplifiers", "Level shifting and logic inversion", "Current sources and mirrors"],
    cautions: [
      "Always put a resistor in series with the base: the base-emitter junction is a diode.",
      "TO-92 pin order is not universal across transistor types or makers: check the datasheet for the exact part (this is onsemi's E-B-C).",
      "Driving a relay or motor needs a flyback diode across the coil.",
    ],
    sources: [{ title: "2N3903, 2N3904 General Purpose Transistors NPN Silicon", publisher: "onsemi", url: "https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf", note: "2N3904, TO-92: every value on this page was checked against it" }],
    verify: ["Pin order if the part is not from onsemi (some makers and SMD variants differ); only onsemi's datasheet was checked"],
    tags: ["BJT", "NPN", "transistor", "2N3904", "TO-92", "switch", "amplifier", "Q"],
    spice: { prefix: "Q", model: "2N3904", nodes: ["collector", "base", "emitter"] },
    related: ["mosfet-2n7000", "resistor", "relay-srd-05vdc", "led"],
    lessons: ["transistors-mosfets"],
  },
  "40 V · 200 mA · hFE 100–300",
  { kind: "to92", pins: ["emitter", "base", "collector"], label: "TO-92" },
);

export const mosfet: PartEntry = part(
  {
    id: "mosfet-2n7000",
    name: "N-channel MOSFET (2N7000)",
    category: "semiconductor",
    variant: "2N7000 N-channel enhancement-mode MOSFET, TO-92 (onsemi/Fairchild pinout: 1 S, 2 G, 3 D)",
    summary: "A small-signal N-channel MOSFET: the gate voltage, not a current, switches the drain-source channel.",
    principle: [
      "The gate is insulated from the channel by a thin oxide. A positive gate-source voltage above the threshold VGS(th) attracts electrons that form a conductive channel between drain and source.",
      "Fully enhanced, the channel behaves as a small resistance RDS(on); the gate draws no DC current, only the charge needed to charge its capacitance.",
      "An intrinsic body diode runs from source to drain, so the device blocks in one direction only.",
    ],
    terminals: [
      t("source", "Source (S)", "passive", { pin: 1, description: "Internally connected to the body." }),
      t("gate", "Gate (G)", "input", { pin: 2 }),
      t("drain", "Drain (D)", "passive", { pin: 3 }),
    ],
    typical: [
      typ("vgsth", "Gate threshold voltage VGS(th)", "voltage", { min: 0.8, typ: 2.1, max: 3.0 }, { conditions: "VDS = VGS, ID = 1 mA" }),
      typ("rdson-10", "On-resistance RDS(on)", "resistance", { typ: 1.2, max: 5 }, { conditions: "VGS = 10 V, ID = 500 mA" }),
      typ("rdson-45", "On-resistance RDS(on)", "resistance", { typ: 1.8, max: 5.3 }, { conditions: "VGS = 4.5 V, ID = 75 mA" }),
      typ("ciss", "Input capacitance Ciss", "capacitance", { typ: 20e-12, max: 50e-12 }, { conditions: "VDS = 25 V, VGS = 0 V, f = 1 MHz" }),
      typ("igss", "Gate leakage", "current", { max: 10e-9 }, { conditions: "VGS = 15 V, VDS = 0 V" }),
    ],
    recommended: [
      rec("vgs-drive", "Gate drive for a hard switch", "voltage", { min: 4.5, max: 10 }, { note: "At 3.3 V it conducts but RDS(on) is poorly specified; prefer a logic-level part for 3.3 V MCUs" }),
      rec("id", "Drain current (switching)", "current", { max: 150e-3 }),
    ],
    absoluteMax: [
      amax("vdss", "Drain-source voltage VDSS", "voltage", { max: 60 }),
      amax("vgss", "Gate-source voltage VGSS, continuous", "voltage", { min: -20, max: 20 }),
      amax("vgsm", "Gate-source voltage, non-repetitive", "voltage", { min: -40, max: 40 }, { conditions: "tp < 50 µs" }),
      amax("id", "Drain current, continuous", "current", { max: 200e-3 }, { conditions: "TA = 25 °C" }),
      amax("idm", "Drain current, pulsed", "current", { max: 500e-3 }),
      amax("pd", "Power dissipation", "power", { max: 0.4 }, { conditions: "TA = 25 °C; derate 3.2 mW/°C" }),
      amax("tj", "Junction and storage temperature", "temperature", { min: -55, max: 150 }, { unit: "°C" }),
    ],
    applications: ["Low-side switching of LEDs and small loads", "Bidirectional I²C level shifting (with pull-ups on both sides)", "Logic inversion and interfacing", "Analog switches"],
    cautions: [
      "Add a gate pull-down (e.g. 100 kΩ) so the gate does not float while the driver resets.",
      "Static discharge can puncture the gate oxide: handle with ESD precautions.",
      "At VGS = 3.3 V the current it can switch is limited and part-dependent.",
      "TO-92 MOSFET pin order differs between part types (e.g. BS170 is D-G-S): check the datasheet.",
    ],
    sources: [{ title: "2N7000 / 2N7002 / NDS7002A N-Channel Enhancement Mode Field Effect Transistor", publisher: "onsemi (Fairchild)", url: "https://www.onsemi.com/pdf/datasheet/nds7002a-d.pdf", note: "2N7000 (TO-92) column: every value on this page was checked against it, including RDS(on) at VGS = 4.5 V, ID = 75 mA and IGSS at VGS = 15 V" }],
    verify: ["Other makers' 2N7000 (Diodes Inc., Microchip, NXP) differ in RDS(on) and threshold limits; only onsemi's datasheet was checked"],
    tags: ["MOSFET", "N-channel", "FET", "2N7000", "TO-92", "level shifter", "enhancement", "M"],
    spice: { prefix: "M", model: "2N7000", nodes: ["drain", "gate", "source", "source"] },
    related: ["bjt-2n3904", "relay-srd-05vdc", "led"],
    lessons: ["transistors-mosfets"],
  },
  "60 V · 200 mA · VGS(th) 0.8–3 V",
  { kind: "to92", pins: ["source", "gate", "drain"], label: "TO-92" },
);

export const SEMICONDUCTORS: ReadonlyArray<PartEntry> = [diode, led, zener, bjt, mosfet];
