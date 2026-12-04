// Engineering templates (Phase 10 M4): complete v3 projects built from the engines' own example data, never from
// hand-copied numbers. Each one carries a category, a difficulty, beginner notes (what to try, what to expect, the
// governing equation) and, where an engine needs one, its analysis configuration:
//
//   DC (lib/nexus/circuit/templates.ts TEMPLATES)        led-circuit, voltage-divider, wheatstone-bridge, npn-led-switch
//   Transient (templates-tran.ts TRAN_TEMPLATES)          rc-charging            → analyses.tran = its TranConfig
//   AC (templates-ac.ts AC_TEMPLATES)                     rc-lowpass, series-rlc → analyses.ac = its AcConfig (+ plot)
//   Digital (lib/nexus/digital/examples.ts)               full-adder             → project.logic, analyses.digital
//   Embedded (lib/nexus/embedded/examples.ts)             arduino-blink          → project.firmware (exampleBundle)
//
// The numbers quoted in the notes are checked against the solvers by lib/nexus/__tests__/projects-templates.test.ts.

import { emptyDoc, type CircuitDoc } from "../circuit/model.ts";
import { setParam } from "../circuit/edit.ts";
import { PROJECT_SCHEMA } from "../circuit/project.ts";
import { templateById, type Template } from "../circuit/templates.ts";
import { acTemplateById, type AcTemplate } from "../circuit/templates-ac.ts";
import { tranTemplateById, type TranTemplate } from "../circuit/templates-tran.ts";
import { exampleById, type DigitalExample } from "../digital/examples.ts";
import { exampleBundle, getExample, type EmbeddedExample } from "../embedded/examples.ts";
import { PROJECT_VERSION_V3, canonical, newProjectId, normaliseTags, type Analyses, type Category, type Difficulty, type Firmware, type JsonObject, type LogicDoc, type ProjectV3 } from "./format.ts";

export type TemplateEngine = "dc" | "ac" | "tran" | "digital" | "embedded";

export type EngineeringTemplate = {
  readonly id: string;
  readonly name: string;
  /** One line for the gallery. */
  readonly summary: string;
  readonly category: Category;
  readonly difficulty: Difficulty;
  readonly tags: ReadonlyArray<string>;
  /** The engine whose example data the project is built from, and that example's id there. */
  readonly engine: TemplateEngine;
  readonly source: string;
  /** The governing equation, for the gallery and the notes. */
  readonly equation: string;
};

type Def = EngineeringTemplate & { readonly make: () => Omit<ProjectV3, "schema" | "version" | "id" | "name" | "createdAt" | "updatedAt" | "generator" | "category" | "difficulty" | "tags" | "favorite"> };

const need = <T>(x: T | undefined, what: string): T => {
  if (x === undefined) throw new Error(`template source missing: ${what}`);
  return x;
};

const list = (xs: ReadonlyArray<string>) => xs.map((s, i) => `${i + 1}. ${s}`).join("\n");

function notes(o: { title: string; intro: string; equation: string; expect: string; steps: ReadonlyArray<string>; tryNext: ReadonlyArray<string>; source: string; extra?: string }): string {
  return [
    `# ${o.title}`,
    "",
    o.intro,
    "",
    "## Governing equation",
    "",
    "```",
    o.equation,
    "```",
    "",
    "## What to expect",
    "",
    o.expect,
    "",
    "## Steps",
    "",
    list(o.steps),
    "",
    "## Things to try",
    "",
    ...o.tryNext.map((t) => `- ${t}`),
    ...(o.extra ? ["", o.extra] : []),
    "",
    `_Built from NEXUS's ${o.source}. The expected values above are checked against the solver by an automated test._`,
    "",
  ].join("\n");
}

const DC_ANALYSES: Analyses = { dc: { kind: "operating-point" }, active: "dc" };

function dcDef(t: Template, o: Omit<EngineeringTemplate, "engine" | "source" | "name"> & { tryNext: ReadonlyArray<string>; name?: string; intro?: string }): Def {
  return {
    id: o.id,
    name: o.name ?? t.name,
    summary: o.summary,
    category: o.category,
    difficulty: o.difficulty,
    tags: o.tags,
    engine: "dc",
    source: t.id,
    equation: o.equation,
    make: () => ({
      description: t.blurb,
      notes: notes({ title: o.name ?? t.name, intro: o.intro ?? t.blurb, equation: o.equation, expect: t.expect, steps: t.steps, tryNext: o.tryNext, source: `DC example "${t.id}"` }),
      circuit: t.build(),
      analyses: DC_ANALYSES,
    }),
  };
}

function acDef(t: AcTemplate, o: Omit<EngineeringTemplate, "engine" | "source" | "name"> & { tryNext: ReadonlyArray<string> }): Def {
  return {
    ...o,
    name: t.name,
    engine: "ac",
    source: t.id,
    make: () => ({
      description: t.blurb,
      notes: notes({ title: t.name, intro: t.description, equation: o.equation, expect: t.expect, steps: t.steps, tryNext: o.tryNext, source: `AC example "${t.id}"` }),
      circuit: t.build(),
      analyses: { ac: { ...(t.analysis as unknown as JsonObject), plot: { ...t.plot } }, active: "ac" },
    }),
  };
}

function tranDef(t: TranTemplate, o: Omit<EngineeringTemplate, "engine" | "source" | "name"> & { tryNext: ReadonlyArray<string> }): Def {
  return {
    ...o,
    name: t.name,
    engine: "tran",
    source: t.id,
    make: () => ({
      description: t.blurb,
      notes: notes({ title: t.name, intro: t.description, equation: o.equation, expect: t.expect, steps: t.steps, tryNext: o.tryNext, source: `transient example "${t.id}"` }),
      circuit: t.build(),
      analyses: { tran: { ...(t.analysis as unknown as JsonObject), plot: [...t.plot], ...(t.plotCurrents ? { plotCurrents: [...t.plotCurrents] } : {}) }, active: "tran" },
    }),
  };
}

function digitalDef(x: DigitalExample, o: Omit<EngineeringTemplate, "engine" | "source" | "name"> & { tryNext: ReadonlyArray<string>; steps: ReadonlyArray<string> }): Def {
  return {
    id: o.id,
    name: x.name,
    summary: o.summary,
    category: o.category,
    difficulty: o.difficulty,
    tags: o.tags,
    engine: "digital",
    source: x.id,
    equation: o.equation,
    make: () => ({
      description: x.summary,
      notes: notes({ title: x.name, intro: x.note, equation: o.equation, expect: x.summary, steps: o.steps, tryNext: o.tryNext, source: `digital logic example "${x.id}"`, extra: "This project has no analog circuit: the logic lives in the project's digital logic document and opens in Simulate's Digital Logic lab." }),
      circuit: emptyDoc(),
      logic: JSON.parse(JSON.stringify(x.doc)) as LogicDoc,
      analyses: { digital: { example: x.id, inputs: [...x.inputs], outputs: [...x.outputs], probes: [...x.probes] }, active: "digital" },
    }),
  };
}

/** The pin-level equivalent of the blink example's LED: D13 driving an external red LED through 220 Ω. */
function d13LedCircuit(): CircuitDoc {
  const base = need(templateById("led-resistor"), "led-resistor").build();
  const r1 = need(base.parts.find((p) => p.ref === "R1"), "led-resistor R1");
  const r = setParam(base, r1.id, "resistance", 220);
  if (!r.ok) throw new Error(`template arduino-blink: ${r.message}`);
  return r.doc;
}

function embeddedDef(x: EmbeddedExample, o: Omit<EngineeringTemplate, "engine" | "source" | "name"> & { tryNext: ReadonlyArray<string>; steps: ReadonlyArray<string> }): Def {
  return {
    id: o.id,
    name: `Arduino LED blink`,
    summary: o.summary,
    category: o.category,
    difficulty: o.difficulty,
    tags: o.tags,
    engine: "embedded",
    source: x.id,
    equation: o.equation,
    make: () => {
      const b = exampleBundle(x.id);
      const firmware: Firmware = { board: b.board, files: b.files.map((f) => ({ ...f })), ...(b.activeFile ? { activeFile: b.activeFile } : {}) };
      const status =
        x.status === "executable"
          ? `Status: **executable**. firmware.hex is assembled by NEXUS from the bundled assembly and runs in the ATmega328P emulator on /embedded. Verified by: ${x.verifiedBy ?? "the embedded test suite"}.`
          : "Status: **source only**. NEXUS cannot run this firmware.";
      return {
        description: x.summary,
        notes: notes({
          title: "Arduino LED blink",
          intro: `${x.summary} ${x.expected}`,
          equation: o.equation,
          expect: x.expected,
          steps: o.steps,
          tryNext: o.tryNext,
          source: `embedded example "${x.id}"`,
          extra: [
            "## About the firmware",
            "",
            status,
            "",
            "sketch.ino is reference source only: NEXUS has no C++ compiler.",
            "",
            "## About the circuit",
            "",
            "The circuit models one output pin, not the whole board: V1 (5 V) stands for D13 driven high (an ideal source; a real pin sags under load), feeding a red LED through R1 = 220 Ω. Run DC to see the pin current. Keep it well under the ATmega328P's 40 mA absolute maximum per pin (20 mA is the usual design limit).",
          ].join("\n"),
        }),
        circuit: d13LedCircuit(),
        firmware,
        analyses: DC_ANALYSES,
      };
    },
  };
}

const DEFS: ReadonlyArray<Def> = [
  dcDef(need(templateById("led-resistor"), "led-resistor"), {
    id: "led-circuit",
    name: "LED circuit",
    summary: "A red LED and a 330 Ω resistor on 5 V: the first circuit everyone builds.",
    category: "analog",
    difficulty: "beginner",
    tags: ["LED", "Ohm's law", "diode"],
    equation: "I = (V_S − V_LED) / R      V_LED from the diode equation I = I_S·(e^(V/(n·V_T)) − 1)",
    tryNext: ["Change R1 to 1 kΩ: the current falls to roughly a third.", "Change R1 to 100 Ω and read the warnings: the LED is overdriven.", "Swap the LED colour: a blue LED drops more voltage, so less current flows."],
  }),
  dcDef(need(templateById("divider"), "divider"), {
    id: "voltage-divider",
    summary: "10 kΩ over 4.7 kΩ from 9 V: VOUT is a fixed fraction of the supply.",
    category: "analog",
    difficulty: "beginner",
    tags: ["divider", "Ohm's law", "KVL"],
    equation: "VOUT = V_IN · R2 / (R1 + R2)",
    tryNext: ["Make R1 = R2: VOUT becomes exactly half the supply.", "Load VOUT with a 4.7 kΩ resistor to ground and watch it sag: a divider is not a regulator."],
  }),
  dcDef(need(templateById("wheatstone"), "wheatstone"), {
    id: "wheatstone-bridge",
    summary: "Two dividers side by side; the bridge voltage A − B measures the imbalance.",
    category: "analog",
    difficulty: "intermediate",
    tags: ["bridge", "sensor", "divider"],
    equation: "V_A − V_B = V_S · ( R2/(R1+R2) − R4/(R3+R4) )      balanced when R1·R4 = R2·R3",
    tryNext: ["Set R4 to 1 kΩ to balance the bridge: A − B goes to 0 V.", "Change one arm by 1 % and see how small the output is: that is why bridges feed an amplifier."],
  }),
  dcDef(need(templateById("npn-led-switch"), "npn-led-switch"), {
    id: "npn-led-switch",
    summary: "A 2N3904 switches an LED: a small base current controls a larger collector current.",
    category: "analog",
    difficulty: "intermediate",
    tags: ["BJT", "transistor", "switch", "LED"],
    equation: "I_B = (V_S − V_BE) / R1      saturated when β·I_B > I_C(load) = (V_S − V_LED − V_CE(sat)) / R2",
    tryNext: ["Open S1: Q1 goes to cutoff and the LED goes dark.", "Set R1 to 1 MΩ: Q1 leaves saturation and I_C ≈ β·I_B."],
  }),
  tranDef(need(tranTemplateById("tran-rc-charge"), "tran-rc-charge"), {
    id: "rc-charging",
    summary: "A 5 V step charges 1 µF through 1 kΩ; τ = RC = 1 ms.",
    category: "analog",
    difficulty: "beginner",
    tags: ["RC", "transient", "time constant"],
    equation: "V_C(t) = V_S · (1 − e^(−t/τ)),   τ = R·C",
    tryNext: ["Double R1: the curve stretches to τ = 2 ms.", "Switch the method to backward Euler and compare V_C(1 ms)."],
  }),
  acDef(need(acTemplateById("ac-rc-lowpass"), "ac-rc-lowpass"), {
    id: "rc-lowpass",
    summary: "1 kΩ into 1 µF: flat below 159 Hz, then −20 dB per decade.",
    category: "analog",
    difficulty: "beginner",
    tags: ["filter", "RC", "Bode", "AC"],
    equation: "H(jω) = 1 / (1 + jωRC),   f_c = 1 / (2πRC)",
    tryNext: ["Double C1: the corner moves down an octave to about 79.6 Hz.", "Read the phase at f_c: −45°."],
  }),
  acDef(need(acTemplateById("ac-series-rlc"), "ac-series-rlc"), {
    id: "series-rlc",
    summary: "10 mH, 1 µF and 10 Ω in series: a sharp resonance at 1.59 kHz (Q = 10).",
    category: "analog",
    difficulty: "intermediate",
    tags: ["resonance", "RLC", "band-pass", "AC"],
    equation: "f₀ = 1 / (2π√(LC)),   Q = (1/R)·√(L/C),   bandwidth = f₀ / Q",
    tryNext: ["Raise R1 to 100 Ω: Q drops to 1 and the peak broadens.", "Quadruple C1: f₀ halves."],
  }),
  digitalDef(need(exampleById("full-adder"), "full-adder"), {
    id: "full-adder",
    summary: "Adds three bits (A, B, carry in) with two half adders and an OR gate.",
    category: "digital",
    difficulty: "beginner",
    tags: ["logic", "adder", "combinational"],
    equation: "S = A ⊕ B ⊕ C_IN,   C_OUT = A·B + C_IN·(A ⊕ B)",
    steps: ["Open the project in Simulate's Digital Logic lab.", "Toggle A, B and CIN and watch S and COUT.", "Generate the truth table: 8 rows, S is 1 when an odd number of inputs are 1."],
    tryNext: ["Chain two full adders (COUT → CIN) for a 2-bit ripple-carry adder.", "Count the gate delays from CIN to COUT."],
  }),
  embeddedDef(need(getExample("uno-blink"), "uno-blink"), {
    id: "arduino-blink",
    summary: "The Uno toggles D13 every 500 ms; firmware, assembly and .hex included.",
    category: "embedded",
    difficulty: "beginner",
    tags: ["Arduino", "Uno", "GPIO", "firmware"],
    equation: "half period = cycles / f_CPU = 8 000 011 / 16 MHz ≈ 500.0 ms      I_pin = (V_OH − V_LED) / R",
    steps: ["Open the Embedded workspace and load the Blink example.", "Run it: the on-board LED L toggles every 500 ms of emulated time.", "Open this project in Build and run DC to see the current the pin would source for an external LED on 220 Ω."],
    tryNext: ["Change the delay loop count in the assembly and predict the new period.", "Change R1 and keep the pin current under 20 mA."],
  }),
];

/** The gallery, in display order. */
export const ENGINEERING_TEMPLATES: ReadonlyArray<EngineeringTemplate> = DEFS.map(({ make: _m, ...t }) => t);

export const engineeringTemplateById = (id: string): EngineeringTemplate | undefined => ENGINEERING_TEMPLATES.find((t) => t.id === id);

/** A new, complete v3 project from a template, with a fresh id (every call). Null for an unknown id. */
export function projectFromTemplate(id: string, now = new Date(), opts: { name?: string; id?: string } = {}): ProjectV3 | null {
  const d = DEFS.find((t) => t.id === id);
  if (!d) return null;
  const body = d.make();
  const t = now.toISOString();
  return canonical({
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION_V3,
    id: opts.id ?? newProjectId(now),
    name: opts.name?.trim() || d.name,
    createdAt: t,
    updatedAt: t,
    generator: `NEXUS template ${d.id}`,
    category: d.category,
    difficulty: d.difficulty,
    tags: normaliseTags(["template", ...d.tags]),
    favorite: false,
    ...body,
  });
}

export type TemplateLink = { readonly kind: "build" | "simulate" | "embedded"; readonly label: string; readonly href: string };

/** Where a project made from this template can be opened. Simulate links use the engine example's id. */
export function templateLinks(t: Pick<EngineeringTemplate, "engine" | "source">, projectId: string): TemplateLink[] {
  const build: TemplateLink = { kind: "build", label: "Open in Build", href: `/build?project=${encodeURIComponent(projectId)}` };
  const sim = (lab: "ac" | "tran" | "digital"): TemplateLink => ({ kind: "simulate", label: "Open in Simulate", href: `/simulate?lab=${lab}&example=${encodeURIComponent(t.source)}` });
  switch (t.engine) {
    case "dc":
      return [build];
    case "ac":
      return [build, sim("ac")];
    case "tran":
      return [build, sim("tran")];
    case "digital":
      return [sim("digital")];
    case "embedded":
      return [{ kind: "embedded", label: "Open in Embedded", href: `/embedded?example=${encodeURIComponent(t.source)}&project=${encodeURIComponent(projectId)}` }, build];
  }
}
