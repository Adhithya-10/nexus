// NEXUS shared data models: one vocabulary for components, terminals, parameters, circuits, projects, signals,
// measurements and learning content. Learn, Build, Simulate and the Toolkit all speak it.
//
// Design rules (so future SPICE export, PCB layout and MCU emulation are not blocked):
// - Every persisted document carries `schema` (a literal kind) and `version` (an integer). Readers migrate forward.
// - Components are referenced by a stable `ComponentId` (kebab-case slug, never renamed; deprecate instead).
// - Terminals have stable ids per component (e.g. "anode", "cathode", "GPIO2"); nets connect (instance, terminal) pairs,
//   never coordinates, so a breadboard view, a schematic view and a PCB view are all projections of the same netlist.
// - Electrical values are SI numbers. A part's `spice` field is the hook for a future netlist exporter.
// - Typical values, recommended operating conditions and absolute maximum ratings are kept in separate lists.

import type { Quantity } from "./units.ts";

// ---------- Capability honesty ----------

export type Stage = "available" | "preview" | "development" | "planned";

// ---------- Components ----------

/** Stable component identifier: kebab-case, permanent. */
export type ComponentId = string;

export type ComponentCategory =
  | "passive"
  | "semiconductor"
  | "integrated-circuit"
  | "development-board"
  | "sensor"
  | "display"
  | "electromechanical";

export type TerminalKind =
  | "passive"
  | "power"
  | "ground"
  | "input"
  | "output"
  | "bidirectional"
  | "analog"
  | "no-connect";

export type Terminal = {
  /** Stable within the component, e.g. "1", "anode", "GPIO21". */
  readonly id: string;
  /** What the datasheet or silkscreen calls it. */
  readonly name: string;
  readonly kind: TerminalKind;
  /** Physical pin number on the stated package/variant, when meaningful. */
  readonly pin?: number | string;
  /** Alternate functions (ADC1_CH0, SDA, PWM…). */
  readonly functions?: ReadonlyArray<string>;
  readonly description?: string;
};

export type ParameterCondition = "typical" | "recommended" | "absolute-max" | "nominal" | "range";

export type ElectricalParameter = {
  readonly id: string;
  readonly label: string;
  readonly quantity: Quantity | "temperature" | "other";
  /** SI value(s). A range uses min/max; a single value uses typ. */
  readonly min?: number;
  readonly typ?: number;
  readonly max?: number;
  /** Display unit symbol when the quantity is "other" or "temperature" (e.g. "°C", "%RH", "mA/LED"). */
  readonly unit?: string;
  readonly condition: ParameterCondition;
  /** Test conditions, e.g. "VCC = 5 V, TA = 25 °C". */
  readonly conditions?: string;
  readonly note?: string;
};

export type SourceRef = { readonly title: string; readonly publisher: string; readonly url?: string; readonly note?: string };

export type ComponentDefinition = {
  readonly schema: "nexus.component";
  readonly version: 1;
  readonly id: ComponentId;
  readonly name: string;
  readonly category: ComponentCategory;
  /** The exact variant/package the pinout and specs describe, e.g. "ESP32-DevKitC V4 (ESP32-WROOM-32E), 38-pin". */
  readonly variant?: string;
  readonly summary: string;
  readonly principle: ReadonlyArray<string>;
  readonly terminals: ReadonlyArray<Terminal>;
  readonly typical: ReadonlyArray<ElectricalParameter>;
  readonly recommended: ReadonlyArray<ElectricalParameter>;
  readonly absoluteMax: ReadonlyArray<ElectricalParameter>;
  readonly applications: ReadonlyArray<string>;
  readonly cautions?: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<SourceRef>;
  /** Fields marked here need checking against the datasheet of the exact part used. */
  readonly verify?: ReadonlyArray<string>;
  readonly tags: ReadonlyArray<string>;
  /** Hooks for later phases. */
  readonly spice?: { readonly prefix: string; readonly model?: string; readonly nodes: ReadonlyArray<string> };
  readonly related?: ReadonlyArray<ComponentId>;
  readonly lessons?: ReadonlyArray<string>;
};

// ---------- Circuits (Build / Simulate) ----------

export type ComponentInstance = {
  /** Unique within the circuit, e.g. "R1". */
  readonly ref: string;
  readonly component: ComponentId;
  /** SI parameter overrides, e.g. { resistance: 330 }. */
  readonly params: Readonly<Record<string, number | string | boolean>>;
  /** View-specific placement, kept per view so views stay independent of the netlist. */
  readonly placement?: Readonly<Partial<Record<"schematic" | "breadboard" | "pcb", { x: number; y: number; rotation: 0 | 90 | 180 | 270 }>>>;
};

export type TerminalRef = { readonly ref: string; readonly terminal: string };

export type Net = { readonly id: string; readonly name?: string; readonly nodes: ReadonlyArray<TerminalRef> };

export type Circuit = {
  readonly schema: "nexus.circuit";
  readonly version: 1;
  readonly id: string;
  readonly name: string;
  readonly instances: ReadonlyArray<ComponentInstance>;
  readonly nets: ReadonlyArray<Net>;
  /** The ground net id, required by nodal analysis and SPICE export. */
  readonly ground?: string;
};

export type Project = {
  readonly schema: "nexus.project";
  readonly version: 1;
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly circuits: ReadonlyArray<Circuit>;
  /** Firmware sources by file name, for future MCU emulation. */
  readonly sources?: Readonly<Record<string, string>>;
  readonly target?: "arduino-uno" | "esp32-devkitc-v4" | "raspberry-pi-pico";
};

export function emptyCircuit(id: string, name: string): Circuit {
  return { schema: "nexus.circuit", version: 1, id, name, instances: [], nets: [] };
}

/** Structural checks a circuit must pass before any analysis: unique refs, known terminals, no empty nets. */
export function validateCircuit(c: Circuit, lookup: (id: ComponentId) => ComponentDefinition | undefined): string[] {
  const errors: string[] = [];
  const refs = new Map<string, ComponentDefinition | undefined>();
  for (const inst of c.instances) {
    if (refs.has(inst.ref)) errors.push(`Duplicate reference ${inst.ref}`);
    const def = lookup(inst.component);
    if (!def) errors.push(`${inst.ref}: unknown component "${inst.component}"`);
    refs.set(inst.ref, def);
  }
  for (const net of c.nets) {
    if (net.nodes.length < 2) errors.push(`Net ${net.name ?? net.id} connects fewer than two terminals`);
    for (const n of net.nodes) {
      if (!refs.has(n.ref)) errors.push(`Net ${net.name ?? net.id}: unknown reference ${n.ref}`);
      else {
        const def = refs.get(n.ref);
        if (def && !def.terminals.some((t) => t.id === n.terminal)) errors.push(`${n.ref}: no terminal "${n.terminal}"`);
      }
    }
  }
  if (c.ground !== undefined && !c.nets.some((n) => n.id === c.ground)) errors.push(`Ground net "${c.ground}" does not exist`);
  return errors;
}

// ---------- Signals and measurements ----------

/** Where a waveform comes from: be explicit so a generated signal is never presented as a circuit measurement. */
export type SignalOrigin = "generated" | "educational-model" | "circuit-simulation";

export type SampledSignal = {
  readonly origin: SignalOrigin;
  /** Sample rate in Hz. */
  readonly fs: number;
  /** Time of the first sample, s. */
  readonly t0: number;
  readonly samples: Float64Array;
  readonly unit: "V" | "A" | "";
  readonly label?: string;
};

export type MeasurementKind =
  | "vpk"
  | "vpp"
  | "vrms"
  | "vavg"
  | "vmax"
  | "vmin"
  | "period"
  | "frequency"
  | "duty"
  | "phase";

export type Measurement = {
  readonly kind: MeasurementKind;
  readonly value: number;
  /** SI unit symbol. */
  readonly unit: string;
  /** False when the record is too short or the signal has no edges to measure. */
  readonly valid: boolean;
  readonly origin: SignalOrigin;
};

// ---------- Learning ----------

export type Level = "beginner" | "intermediate" | "advanced" | "professional";
export const LEVELS: ReadonlyArray<{ id: Level; label: string; blurb: string }> = [
  { id: "beginner", label: "Beginner", blurb: "Charge, current, voltage and the parts you can hold." },
  { id: "intermediate", label: "Intermediate", blurb: "Network analysis, reactive parts and semiconductors." },
  { id: "advanced", label: "Advanced", blurb: "Frequency domain, feedback, embedded and mixed-signal." },
  { id: "professional", label: "Professional", blurb: "RF, signal integrity, VLSI and design for production." },
];

export type TrackId =
  | "fundamentals"
  | "components"
  | "analog"
  | "digital"
  | "embedded"
  | "signal-processing"
  | "communications"
  | "rf-microwave"
  | "vlsi";

export type LessonMeta = {
  readonly slug: string;
  readonly title: string;
  readonly track: TrackId;
  readonly level: Level;
  readonly minutes: number;
  readonly summary: string;
  readonly stage: Stage;
  readonly components?: ReadonlyArray<ComponentId>;
  readonly tools?: ReadonlyArray<string>;
};

export type QuizQuestion = {
  readonly id: string;
  readonly prompt: string;
  readonly choices: ReadonlyArray<string>;
  readonly answer: number;
  readonly explanation: string;
};

// ---------- User progress (local only) ----------

export type LessonProgress = {
  readonly visited: boolean;
  /** Ids of lesson parts the learner has reached. */
  readonly parts: ReadonlyArray<string>;
  /** Best quiz score as a fraction 0..1, or null if not attempted. */
  readonly quizBest: number | null;
  readonly completed: boolean;
  readonly updatedAt: string;
};

export type ProgressDoc = {
  readonly lessons: Readonly<Record<string, LessonProgress>>;
};
