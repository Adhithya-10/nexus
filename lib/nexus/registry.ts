// The registry: stable ids, titles and routes for everything NEXUS offers, so the workspace shell, search, the
// homepage and every workspace link to the same things. Content lives elsewhere (lib/nexus/learn, lib/nexus/components,
// lib/nexus/toolkit, lib/nexus/signal…) keyed by these ids. Ids are permanent.

import type { ComponentCategory, LessonMeta, Level, Stage, TrackId } from "./models.ts";

export type Mode = "learn" | "build" | "simulate";

export const TRACKS: ReadonlyArray<{ id: TrackId; label: string; blurb: string }> = [
  { id: "fundamentals", label: "Electronics fundamentals", blurb: "Charge, potential, current and the laws that tie them together." },
  { id: "components", label: "Electronic components", blurb: "What each part does physically, and how to choose one." },
  { id: "analog", label: "Analog electronics", blurb: "Transistors, amplifiers, filters and feedback." },
  { id: "digital", label: "Digital electronics", blurb: "Logic levels, gates, sequential logic and timing." },
  { id: "embedded", label: "Embedded systems", blurb: "Microcontrollers, GPIO, buses and firmware." },
  { id: "signal-processing", label: "Signal processing", blurb: "Sampling, spectra and digital filters." },
  { id: "communications", label: "Communication systems", blurb: "Modulation, channels and information." },
  { id: "rf-microwave", label: "RF & microwave engineering", blurb: "Propagation, transmission lines and matching." },
  { id: "vlsi", label: "VLSI fundamentals", blurb: "CMOS, layout and the path from RTL to silicon." },
];

/** The 10 complete lessons (stage "available") plus the honest roadmap for the rest of the library. */
export const LESSONS: ReadonlyArray<LessonMeta> = [
  { slug: "voltage-current-resistance", title: "Voltage, current and resistance", track: "fundamentals", level: "beginner", minutes: 14, stage: "available", summary: "What actually moves in a wire, what pushes it and what resists it.", components: ["resistor"], tools: ["ohms-law"] },
  { slug: "ohms-law", title: "Ohm's law", track: "fundamentals", level: "beginner", minutes: 12, stage: "available", summary: "V = I·R, its limits, and power in a resistor.", components: ["resistor"], tools: ["ohms-law", "power"] },
  { slug: "series-parallel", title: "Series and parallel circuits", track: "fundamentals", level: "beginner", minutes: 16, stage: "available", summary: "How resistances combine, and how voltage and current divide.", components: ["resistor"], tools: ["series-resistance", "parallel-resistance", "voltage-divider", "current-divider"] },
  { slug: "kirchhoffs-laws", title: "Kirchhoff's laws", track: "fundamentals", level: "intermediate", minutes: 18, stage: "available", summary: "Conservation of charge and energy as two equations you can solve any network with.", components: ["resistor"], tools: ["voltage-divider"] },
  { slug: "resistor-colour-codes", title: "Resistors and colour codes", track: "components", level: "beginner", minutes: 10, stage: "available", summary: "Reading 4- and 5-band codes, tolerance, E-series and power ratings.", components: ["resistor"], tools: ["colour-code-decoder", "colour-code-encoder"] },
  { slug: "capacitors-charging", title: "Capacitors and charging", track: "components", level: "intermediate", minutes: 18, stage: "available", summary: "Stored charge, the RC time constant and the exponential curve.", components: ["capacitor", "resistor"], tools: ["rc-time-constant", "capacitive-reactance"] },
  { slug: "inductors", title: "Inductors", track: "components", level: "intermediate", minutes: 16, stage: "available", summary: "Magnetic energy, back-EMF and the RL time constant.", components: ["inductor"], tools: ["rl-time-constant", "inductive-reactance"] },
  { slug: "diodes-leds", title: "Diodes and LEDs", track: "components", level: "beginner", minutes: 16, stage: "available", summary: "The PN junction, forward voltage, the Shockley equation and LED current limiting.", components: ["diode", "led", "zener-diode"], tools: ["led-resistor"] },
  { slug: "transistors-mosfets", title: "Transistors and MOSFET fundamentals", track: "analog", level: "intermediate", minutes: 22, stage: "available", summary: "BJTs as current-controlled devices, MOSFETs as voltage-controlled switches.", components: ["bjt-2n3904", "mosfet-2n7000"], tools: [] },
  { slug: "logic-gates", title: "Digital logic gates", track: "digital", level: "beginner", minutes: 14, stage: "available", summary: "AND, OR, NOT, NAND, NOR, XOR: truth tables, Boolean algebra and real logic levels.", components: ["logic-74hc00"], tools: [] },
  // Roadmap: honest placeholders, not content.
  { slug: "ac-fundamentals", title: "AC signals and phasors", track: "fundamentals", level: "intermediate", minutes: 0, stage: "planned", summary: "Amplitude, RMS, phase and the complex plane." },
  { slug: "rc-filters", title: "RC filters and Bode plots", track: "analog", level: "advanced", minutes: 0, stage: "planned", summary: "Cut-off, roll-off and phase.", tools: ["rc-low-pass", "rc-high-pass"] },
  { slug: "op-amps", title: "Operational amplifiers", track: "analog", level: "advanced", minutes: 0, stage: "planned", summary: "Ideal rules, feedback and real limits.", components: ["op-amp-lm358"], tools: ["inverting-amplifier", "non-inverting-amplifier"] },
  { slug: "flip-flops", title: "Flip-flops and counters", track: "digital", level: "intermediate", minutes: 0, stage: "planned", summary: "State, clocks and timing." },
  { slug: "gpio-basics", title: "GPIO, pull-ups and debouncing", track: "embedded", level: "intermediate", minutes: 0, stage: "planned", summary: "Reading and driving pins safely.", components: ["arduino-uno-r3", "esp32-devkitc-v4", "raspberry-pi-pico"] },
  { slug: "serial-buses", title: "UART, I²C and SPI", track: "embedded", level: "advanced", minutes: 0, stage: "planned", summary: "The buses every module speaks.", components: ["ssd1306-oled", "neo-6m-gps"] },
  { slug: "sampling", title: "Sampling and aliasing", track: "signal-processing", level: "intermediate", minutes: 0, stage: "planned", summary: "Nyquist, aliasing and quantization. The interactive lab is available in Simulate.", tools: ["nyquist-sampling"] },
  { slug: "fft", title: "The FFT in practice", track: "signal-processing", level: "advanced", minutes: 0, stage: "planned", summary: "Bins, windows and leakage." },
  { slug: "modulation", title: "Analog and digital modulation", track: "communications", level: "advanced", minutes: 0, stage: "planned", summary: "AM, FM, PM and keying. The interactive lab is available in Simulate." },
  { slug: "link-budgets", title: "Link budgets", track: "communications", level: "professional", minutes: 0, stage: "planned", summary: "dBm, path loss and capacity.", tools: ["fspl", "dbm-watts", "shannon-capacity"] },
  { slug: "transmission-lines", title: "Transmission lines", track: "rf-microwave", level: "professional", minutes: 0, stage: "planned", summary: "Characteristic impedance, reflections and the Smith chart." },
  { slug: "cmos-inverter", title: "The CMOS inverter", track: "vlsi", level: "advanced", minutes: 0, stage: "planned", summary: "Transfer curve, noise margins and power." },
  { slug: "rtl-to-gds", title: "From RTL to GDSII", track: "vlsi", level: "professional", minutes: 0, stage: "planned", summary: "Synthesis, place-and-route and sign-off." },
];

export const lessonBySlug = (slug: string) => LESSONS.find((l) => l.slug === slug);

export const COMPONENT_CATEGORIES: ReadonlyArray<{ id: ComponentCategory; label: string }> = [
  { id: "passive", label: "Passives" },
  { id: "semiconductor", label: "Semiconductors" },
  { id: "integrated-circuit", label: "Integrated circuits" },
  { id: "development-board", label: "Development boards" },
  { id: "sensor", label: "Sensors & modules" },
  { id: "display", label: "Displays" },
  { id: "electromechanical", label: "Electromechanical" },
];

/** Stable component ids. The definitions live in lib/nexus/components/. */
export const COMPONENT_IDS = [
  "resistor",
  "capacitor",
  "inductor",
  "diode",
  "led",
  "zener-diode",
  "bjt-2n3904",
  "mosfet-2n7000",
  "op-amp-lm358",
  "timer-ne555",
  "logic-74hc00",
  "arduino-uno-r3",
  "esp32-devkitc-v4",
  "raspberry-pi-pico",
  "dht11",
  "hc-sr04",
  "mq-2",
  "neo-6m-gps",
  "ssd1306-oled",
  "relay-srd-05vdc",
  "servo-sg90",
] as const;
export type KnownComponentId = (typeof COMPONENT_IDS)[number];

/** Display names for search and links (the full definitions carry the same names). */
export const COMPONENT_NAMES: Readonly<Record<KnownComponentId, string>> = {
  resistor: "Resistor",
  capacitor: "Capacitor",
  inductor: "Inductor",
  diode: "Rectifier diode (1N4007)",
  led: "LED (5 mm)",
  "zener-diode": "Zener diode (1N4733A, 5.1 V)",
  "bjt-2n3904": "NPN BJT (2N3904)",
  "mosfet-2n7000": "N-channel MOSFET (2N7000)",
  "op-amp-lm358": "Op-amp (LM358)",
  "timer-ne555": "555 timer (NE555)",
  "logic-74hc00": "Quad NAND gate (74HC00)",
  "arduino-uno-r3": "Arduino Uno R3",
  "esp32-devkitc-v4": "ESP32-DevKitC V4",
  "raspberry-pi-pico": "Raspberry Pi Pico",
  dht11: "DHT11 temperature & humidity",
  "hc-sr04": "HC-SR04 ultrasonic ranger",
  "mq-2": "MQ-2 gas sensor",
  "neo-6m-gps": "u-blox NEO-6M GPS module",
  "ssd1306-oled": "SSD1306 OLED 128×64 (I²C)",
  "relay-srd-05vdc": "Relay (Songle SRD-05VDC-SL-C)",
  "servo-sg90": "Micro servo (SG90)",
};

export type CalculatorGroup = "circuit" | "ac" | "comms";
export const CALCULATOR_GROUPS: ReadonlyArray<{ id: CalculatorGroup; label: string }> = [
  { id: "circuit", label: "Circuit" },
  { id: "ac", label: "AC & analog" },
  { id: "comms", label: "Communications" },
];

export const CALCULATORS: ReadonlyArray<{ id: string; title: string; group: CalculatorGroup; keywords: string }> = [
  { id: "ohms-law", title: "Ohm's law", group: "circuit", keywords: "voltage current resistance V=IR" },
  { id: "power", title: "Electrical power", group: "circuit", keywords: "watts P=VI I²R V²/R" },
  { id: "series-resistance", title: "Series resistance", group: "circuit", keywords: "resistors sum" },
  { id: "parallel-resistance", title: "Parallel resistance", group: "circuit", keywords: "resistors reciprocal" },
  { id: "series-capacitance", title: "Series capacitance", group: "circuit", keywords: "capacitors" },
  { id: "parallel-capacitance", title: "Parallel capacitance", group: "circuit", keywords: "capacitors" },
  { id: "voltage-divider", title: "Voltage divider", group: "circuit", keywords: "vout ratio load" },
  { id: "current-divider", title: "Current divider", group: "circuit", keywords: "branch current" },
  { id: "led-resistor", title: "LED series resistor", group: "circuit", keywords: "forward voltage current limiting E12" },
  { id: "colour-code-decoder", title: "Resistor colour code decoder", group: "circuit", keywords: "bands 4-band 5-band color" },
  { id: "colour-code-encoder", title: "Resistor colour code encoder", group: "circuit", keywords: "bands value to colours color" },
  { id: "rc-time-constant", title: "RC time constant", group: "ac", keywords: "tau charging capacitor" },
  { id: "rl-time-constant", title: "RL time constant", group: "ac", keywords: "tau inductor L/R" },
  { id: "capacitive-reactance", title: "Capacitive reactance", group: "ac", keywords: "Xc 1/2πfC" },
  { id: "inductive-reactance", title: "Inductive reactance", group: "ac", keywords: "Xl 2πfL" },
  { id: "rlc-resonance", title: "RLC resonant frequency", group: "ac", keywords: "f0 1/2π√LC Q bandwidth" },
  { id: "impedance", title: "Impedance magnitude and phase", group: "ac", keywords: "series RLC |Z| angle" },
  { id: "rc-low-pass", title: "RC low-pass filter", group: "ac", keywords: "cutoff -3dB fc" },
  { id: "rc-high-pass", title: "RC high-pass filter", group: "ac", keywords: "cutoff -3dB fc" },
  { id: "inverting-amplifier", title: "Inverting op-amp", group: "ac", keywords: "gain -Rf/Rin" },
  { id: "non-inverting-amplifier", title: "Non-inverting op-amp", group: "ac", keywords: "gain 1+Rf/Rg" },
  { id: "frequency-wavelength", title: "Frequency and wavelength", group: "comms", keywords: "lambda c/f velocity factor" },
  { id: "decibels", title: "Decibel conversions", group: "comms", keywords: "dB power ratio voltage ratio" },
  { id: "dbm-watts", title: "dBm ↔ watts", group: "comms", keywords: "power level milliwatt" },
  { id: "fspl", title: "Free-space path loss", group: "comms", keywords: "FSPL Friis distance" },
  { id: "shannon-capacity", title: "Shannon channel capacity", group: "comms", keywords: "bandwidth SNR bits" },
  { id: "nyquist-sampling", title: "Nyquist sampling frequency", group: "comms", keywords: "sample rate aliasing" },
];

export const calculatorHref = (id: string) => `/toolkit?tool=${id}`;

export type LabId = "scope" | "dsp" | "comms";
export const LABS: ReadonlyArray<{ id: LabId; title: string; demos: ReadonlyArray<{ id: string; title: string }> }> = [
  { id: "scope", title: "Function generator & oscilloscope", demos: [] },
  {
    id: "dsp",
    title: "DSP laboratory",
    demos: [
      { id: "sampling", title: "Sampling & Nyquist" },
      { id: "aliasing", title: "Aliasing" },
      { id: "quantization", title: "Quantization" },
      { id: "fft", title: "FFT spectrum" },
      { id: "moving-average", title: "Moving average filter" },
      { id: "fir", title: "FIR low-pass filter" },
      { id: "superposition", title: "Signal addition & superposition" },
    ],
  },
  {
    id: "comms",
    title: "Communication laboratory",
    demos: [
      { id: "am", title: "Amplitude modulation" },
      { id: "fm", title: "Frequency modulation" },
      { id: "pm", title: "Phase modulation" },
      { id: "ask", title: "ASK" },
      { id: "fsk", title: "FSK" },
      { id: "bpsk", title: "BPSK" },
      { id: "qpsk", title: "QPSK" },
    ],
  },
];

export const labHref = (lab: LabId, demo?: string) => `/simulate?lab=${lab}${demo ? `&demo=${demo}` : ""}`;

/** What each mode and service offers now, labelled honestly. */
export const CAPABILITIES: ReadonlyArray<{ mode: Mode | "shared"; name: string; stage: Stage; href?: string }> = [
  { mode: "learn", name: "Ten interactive lessons", stage: "available", href: "/learn" },
  { mode: "learn", name: "Component Explorer (21 parts)", stage: "available", href: "/components" },
  { mode: "learn", name: "Advanced & professional tracks", stage: "planned" },
  { mode: "simulate", name: "Function generator & dual-channel oscilloscope", stage: "available", href: labHref("scope") },
  { mode: "simulate", name: "DSP laboratory (sampling, FFT, FIR)", stage: "available", href: labHref("dsp") },
  { mode: "simulate", name: "Communication laboratory (AM to QPSK)", stage: "available", href: labHref("comms") },
  { mode: "simulate", name: "DC circuit simulation (MNA)", stage: "available", href: "/build?tab=results" },
  { mode: "simulate", name: "AC & transient analysis", stage: "available", href: "/simulate" },
  { mode: "build", name: "Breadboard & schematic editors", stage: "available", href: "/build" },
  { mode: "build", name: "Rule checks, BOM, SPICE & project export", stage: "available", href: "/build?tab=netlist" },
  { mode: "build", name: "PCB layout & Gerber export", stage: "preview", href: "/build?tab=pcb" },
  { mode: "build", name: "Arduino Uno firmware emulation", stage: "preview", href: "/embedded" },
  { mode: "shared", name: "Engineering Toolkit (27 calculators)", stage: "available", href: "/toolkit" },
  { mode: "shared", name: "Project Hub", stage: "preview", href: "/projects" },
  { mode: "shared", name: "Circuit assistant (local, rule-based)", stage: "available", href: "/build?tab=assist" },
  { mode: "shared", name: "NEXUS AI", stage: "planned" },
];

// ---------- Search ----------

export type SearchHit = { kind: "lesson" | "component" | "calculator" | "lab" | "page"; id: string; title: string; href: string; detail: string };

const PAGES: ReadonlyArray<SearchHit> = [
  { kind: "page", id: "workspace", title: "Workspace", href: "/workspace", detail: "Overview and recent work" },
  { kind: "page", id: "learn", title: "Learn", href: "/learn", detail: "Learning library" },
  { kind: "page", id: "build", title: "Build", href: "/build", detail: "Design workspace" },
  { kind: "page", id: "simulate", title: "Simulate", href: "/simulate", detail: "Virtual instruments and labs" },
  { kind: "page", id: "components", title: "Component Explorer", href: "/components", detail: "Parts, specs and pinouts" },
  { kind: "page", id: "toolkit", title: "Engineering Toolkit", href: "/toolkit", detail: "27 calculators" },
  { kind: "page", id: "projects", title: "Project Hub", href: "/projects", detail: "Reference builds" },
];

export function searchIndex(componentNames: Readonly<Record<string, string>> = COMPONENT_NAMES): SearchHit[] {
  const levelLabel = (l: Level) => l[0].toUpperCase() + l.slice(1);
  return [
    ...PAGES,
    ...LESSONS.filter((l) => l.stage === "available").map((l) => ({ kind: "lesson" as const, id: l.slug, title: l.title, href: `/learn/${l.slug}`, detail: `Lesson · ${levelLabel(l.level)}` })),
    ...COMPONENT_IDS.map((id) => ({ kind: "component" as const, id, title: componentNames[id] ?? id, href: `/components/${id}`, detail: "Component" })),
    ...CALCULATORS.map((c) => ({ kind: "calculator" as const, id: c.id, title: c.title, href: calculatorHref(c.id), detail: `Calculator · ${c.keywords}` })),
    ...LABS.flatMap((lab) => [
      { kind: "lab" as const, id: lab.id, title: lab.title, href: labHref(lab.id), detail: "Simulate" },
      ...lab.demos.map((d) => ({ kind: "lab" as const, id: `${lab.id}-${d.id}`, title: d.title, href: labHref(lab.id, d.id), detail: lab.title })),
    ]),
  ];
}

/** Ranked, case-insensitive search: title prefix > title word > detail. */
export function search(index: ReadonlyArray<SearchHit>, query: string, limit = 12): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q === "") return index.slice(0, limit);
  const scored = index
    .map((hit) => {
      const t = hit.title.toLowerCase();
      const d = hit.detail.toLowerCase();
      const score = t.startsWith(q) ? 3 : t.split(/[\s/·'-]+/).some((w) => w.startsWith(q)) ? 2 : t.includes(q) ? 1.5 : d.includes(q) || hit.id.includes(q) ? 1 : 0;
      return { hit, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.hit);
}
