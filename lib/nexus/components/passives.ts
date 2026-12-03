// Passives: generic resistor, capacitor and inductor. Generic parts have no single datasheet, so ratings are the
// common through-hole values and are flagged for checking against the exact series used.

import { amax, part, rec, t, typ, type PartEntry } from "./define.ts";

export const resistor: PartEntry = part(
  {
    id: "resistor",
    name: "Resistor",
    category: "passive",
    variant: "Generic axial through-hole, carbon-film or metal-film, ¼ W (0.25 W) size",
    summary: "Sets current and divides voltage by converting electrical energy to heat in proportion to I²R.",
    principle: [
      "A resistor is a conductor of deliberately limited conductivity: a carbon or metal-alloy film deposited on a ceramic rod, with a helical groove cut into it to set the resistance.",
      "Across its rated range it obeys Ohm's law, V = I·R, so the voltage across it is proportional to the current through it, independent of direction.",
      "The power it dissipates, P = I²R = V²/R, leaves as heat; the power rating is the heat it can shed at a stated ambient temperature, and it is derated above that temperature.",
      "Carbon film parts are typically ±5 % with a larger, negative temperature coefficient; metal film parts are typically ±1 % with ±50 ppm/°C or better and lower noise.",
    ],
    terminals: [
      t("1", "Lead 1", "passive", { pin: 1, description: "Either end: resistors are not polarised." }),
      t("2", "Lead 2", "passive", { pin: 2, description: "Either end: resistors are not polarised." }),
    ],
    typical: [
      typ("tolerance-cf", "Tolerance (carbon film)", "other", { typ: 5 }, { unit: "%", note: "Gold fourth band" }),
      typ("tolerance-mf", "Tolerance (metal film)", "other", { typ: 1 }, { unit: "%", note: "Brown band; five-band code" }),
      typ("tcr-mf", "Temperature coefficient (metal film)", "other", { max: 50 }, { unit: "±ppm/°C" }),
      typ("tcr-cf", "Temperature coefficient (carbon film)", "other", { min: -450, max: 0 }, { unit: "ppm/°C", note: "Negative; depends on value" }),
      typ("range", "Available values", "resistance", { min: 1, max: 10e6 }, { note: "E12/E24 (carbon), E24/E96 (metal film)" }),
    ],
    recommended: [
      rec("power-cont", "Continuous dissipation", "power", { max: 0.125 }, { conditions: "TA ≤ 70 °C", note: "Design rule: use half the rating for long life and lower drift" }),
      rec("temp", "Operating temperature", "temperature", { min: -55, max: 155 }, { unit: "°C", note: "Derate power linearly above 70 °C" }),
    ],
    absoluteMax: [
      amax("power", "Rated power", "power", { max: 0.25 }, { conditions: "TA = 70 °C, derated to 0 at about 155 °C" }),
      amax("voltage", "Maximum working voltage", "voltage", { max: 250 }, { conditions: "DC or AC rms; limited by P = V²/R below the critical value" }),
    ],
    applications: ["Current limiting (LEDs, base drive)", "Voltage dividers and bias networks", "Pull-up and pull-down resistors", "RC timing and filters", "Current sensing (low-value shunts)"],
    cautions: [
      "Power rating is at 70 °C ambient in free air; mounted close to other heat sources or in an enclosure it can shed less.",
      "High values (above about 1 MΩ) are affected by board leakage and humidity.",
      "Wirewound and some film resistors have significant inductance; prefer metal film at high frequency.",
    ],
    sources: [
      { title: "MFR Series Metal Film Resistors datasheet", publisher: "Yageo", url: "https://www.yageo.com/upload/media/product/productsearch/datasheet/lr/Yageo_LR_MFR_1.pdf", note: "Representative ¼ W metal film series" },
      { title: "CFR Series Carbon Film Resistors datasheet", publisher: "Yageo", note: "Representative ¼ W carbon film series" },
      { title: "IEC 60062: Marking codes for resistors and capacitors", publisher: "IEC" },
    ],
    verify: ["Rated power and maximum working voltage depend on the series (some ¼ W-size metal film parts are 0.4–0.6 W, 200–350 V)", "Temperature coefficient and derating curve of the exact series"],
    tags: ["passive", "ohm", "carbon film", "metal film", "pull-up", "divider", "colour code", "R"],
    spice: { prefix: "R", nodes: ["1", "2"] },
    related: ["capacitor", "led", "inductor"],
    lessons: ["voltage-current-resistance", "ohms-law", "series-parallel", "resistor-colour-codes", "kirchhoffs-laws"],
  },
  "¼ W · ±1–5 %",
  { kind: "two-terminal", style: "resistor", pins: ["1", "2"], label: "Axial, ¼ W" },
);

export const capacitor: PartEntry = part(
  {
    id: "capacitor",
    name: "Capacitor",
    category: "passive",
    variant: "Generic: multilayer ceramic (non-polarised) and aluminium electrolytic (polarised), through-hole",
    summary: "Stores energy in an electric field between two plates; passes changing voltages and blocks steady DC.",
    principle: [
      "Two conductors separated by a dielectric store charge Q = C·V; the current through a capacitor is i = C·dv/dt, so its voltage cannot change instantly.",
      "In a circuit with a resistor it charges exponentially with time constant τ = R·C; to an AC signal it presents a reactance Xc = 1/(2πfC) that falls with frequency.",
      "Ceramic (MLCC) capacitors are non-polarised. Class 1 dielectrics (C0G/NP0) are stable and low-loss; Class 2 (X7R, X5R, Y5V) pack more capacitance but lose a large fraction of it with DC bias, temperature and age.",
      "Aluminium electrolytic capacitors use an oxide film as the dielectric: large capacitance per volume, but they are polarised, have higher ESR and leakage, and a reverse voltage breaks the oxide down.",
    ],
    terminals: [
      t("1", "Terminal 1 (+)", "passive", { pin: 1, description: "Positive lead (the longer one) on polarised (electrolytic) types; either end on ceramic." }),
      t("2", "Terminal 2 (−)", "passive", { pin: 2, description: "Negative lead on polarised types, marked by the stripe on the sleeve; either end on ceramic." }),
    ],
    typical: [
      typ("c-ceramic", "Capacitance range (ceramic)", "capacitance", { min: 1e-12, max: 10e-6 }),
      typ("c-electrolytic", "Capacitance range (electrolytic)", "capacitance", { min: 0.1e-6, max: 10e-3 }),
      typ("tol-c0g", "Tolerance (C0G ceramic)", "other", { typ: 5 }, { unit: "±%" }),
      typ("tol-x7r", "Tolerance (X7R ceramic)", "other", { typ: 10 }, { unit: "±%" }),
      typ("tol-electrolytic", "Tolerance (electrolytic)", "other", { typ: 20 }, { unit: "±%" }),
      typ("x7r-range", "X7R: capacitance change over −55 to +125 °C", "other", { max: 15 }, { unit: "±%", note: "Excludes DC-bias loss, which can exceed 50 % near rated voltage on small parts" }),
    ],
    recommended: [
      rec("v-derate", "Working voltage", "other", { max: 80 }, { unit: "% of rated", note: "Common design derating; more for Class 2 ceramics with DC bias" }),
      rec("temp-electrolytic", "Operating temperature (general-purpose electrolytic)", "temperature", { min: -40, max: 85 }, { unit: "°C", note: "105 °C series for hot or long-life designs" }),
    ],
    absoluteMax: [
      amax("v-rated", "Rated voltage", "other", {}, { conditions: "DC plus AC peak, at rated temperature", note: "As printed on the part (e.g. 16 V, 50 V)" }),
      amax("v-reverse", "Reverse voltage (electrolytic)", "voltage", { max: 1 }, { conditions: "Polarised types; nominally 0 V for continuous use", note: "Brief reverse bias of about 1 V is tolerated by many series; check" }),
    ],
    applications: ["Supply decoupling (100 nF ceramic at every IC)", "Bulk energy storage and smoothing (electrolytic)", "RC timing (555, debouncing)", "Coupling and DC blocking", "Filters and oscillators"],
    cautions: [
      "Electrolytics are polarised: reversed, they leak, heat and can vent. The stripe marks the negative lead.",
      "Class 2 ceramics (X7R/X5R/Y5V) lose capacitance with applied DC voltage; check the manufacturer's DC-bias curve.",
      "Large capacitors hold charge after power is removed; discharge before handling high-voltage circuits.",
      "Ripple current heats electrolytics and shortens life; check the ripple rating in power supplies.",
    ],
    sources: [
      { title: "Multilayer ceramic capacitors: general-purpose catalogue", publisher: "Murata", url: "https://www.murata.com/en-global/products/capacitor/ceramiccapacitor" },
      { title: "Aluminum Electrolytic Capacitors: technical notes", publisher: "Nichicon", url: "https://www.nichicon.co.jp/english/products/pdfs/e-ccs.pdf" },
      { title: "EIA-198 / IEC 60384: dielectric classes (C0G, X7R)", publisher: "EIA / IEC" },
    ],
    verify: ["Rated voltage, ripple current, ESR and lifetime are series-specific", "Reverse-voltage tolerance of the electrolytic series used", "DC-bias derating of the exact MLCC part"],
    tags: ["passive", "farad", "ceramic", "MLCC", "electrolytic", "decoupling", "polarised", "X7R", "C0G", "C"],
    spice: { prefix: "C", nodes: ["1", "2"] },
    related: ["resistor", "inductor", "timer-ne555"],
    lessons: ["capacitors-charging"],
  },
  "pF–mF · ceramic / electrolytic",
  { kind: "two-terminal", style: "capacitor", pins: ["1", "2"], label: "Radial electrolytic / ceramic disc" },
);

export const inductor: PartEntry = part(
  {
    id: "inductor",
    name: "Inductor",
    category: "passive",
    variant: "Generic: through-hole radial or axial wire-wound inductor on a ferrite core",
    summary: "Stores energy in a magnetic field and opposes changes in current.",
    principle: [
      "Current through a coil sets up a magnetic flux; a change in that current induces a voltage v = L·di/dt that opposes the change (Lenz's law).",
      "With a resistor it responds with time constant τ = L/R; to AC it presents a reactance XL = 2πfL that rises with frequency.",
      "A ferrite or iron-powder core multiplies the inductance but saturates: above the saturation current the core can carry no more flux and inductance falls sharply.",
      "Real inductors have winding resistance (DCR) and inter-turn capacitance, which make them self-resonant at the self-resonant frequency (SRF); above it they behave as capacitors.",
    ],
    terminals: [
      t("1", "Terminal 1", "passive", { pin: 1, description: "Either end; the dot on coupled inductors marks winding polarity." }),
      t("2", "Terminal 2", "passive", { pin: 2 }),
    ],
    typical: [
      typ("l-range", "Inductance range", "inductance", { min: 1e-6, max: 10e-3 }),
      typ("tol", "Tolerance", "other", { typ: 10 }, { unit: "±%", note: "±20 % common for power inductors" }),
      typ("dcr", "DC resistance (DCR)", "resistance", { min: 0.01, max: 50 }, { note: "Rises with inductance and smaller wire" }),
    ],
    recommended: [rec("i-rated", "Rated current (Irms)", "current", {}, { note: "Series-specific: the current for a stated temperature rise, typically 20–40 °C" })],
    absoluteMax: [amax("i-sat", "Saturation current (Isat)", "current", {}, { conditions: "Current at which L falls by a stated amount (often 10–30 %)", note: "Series-specific: read it from the exact part's datasheet" })],
    applications: ["Switch-mode power supplies (buck, boost)", "LC filters and EMI chokes", "Resonant (tuned) circuits and oscillators", "Energy storage"],
    cautions: [
      "Interrupting inductor current produces a large voltage spike (v = L·di/dt): clamp it with a flyback diode when switching coils.",
      "Above Isat the inductance collapses and current can rise very fast.",
      "Unshielded inductors radiate magnetic fields; keep them away from sensitive inputs.",
    ],
    sources: [{ title: "Inductor basics and selection guides", publisher: "Würth Elektronik", url: "https://www.we-online.com/en/components/products/PASSIVE_COMPONENTS" }],
    verify: ["Isat, Irms, DCR and SRF are part-specific; there is no generic rating"],
    tags: ["passive", "henry", "coil", "choke", "ferrite", "L"],
    spice: { prefix: "L", nodes: ["1", "2"] },
    related: ["capacitor", "resistor", "diode"],
    lessons: ["inductors"],
  },
  "µH–mH · Isat limited",
  { kind: "two-terminal", style: "inductor", pins: ["1", "2"], label: "Radial wire-wound" },
);

export const PASSIVES: ReadonlyArray<PartEntry> = [resistor, capacitor, inductor];
