# NEXUS

Build circuits on a virtual breadboard, simulate their behaviour and explore the maths behind them. NEXUS runs in your browser and saves projects locally. No account is required.

[Getting started](#running-it) · [User guide](docs/USER-GUIDE.md) · [Validation](docs/VALIDATION.md) · [Release notes](docs/RELEASE-NOTES-1.0.0-beta.md) · [Changelog](CHANGELOG.md)

![LED and series resistor on a virtual breadboard with a multimeter reading 1.908 V](docs/screenshots/build.png)

The breadboard, schematic, simulator and PCB editor share one circuit model. In this example, the virtual multimeter reads **1.908 V** across the LED. Change the series resistor and run the circuit again to see how the reading changes.

## Inside the simulator

How closely does a simulated filter match the textbook prediction? For a **1 kΩ** resistor and a **1 µF** capacitor, the expected cutoff frequency is 1 / (2πRC), or **159.15 Hz**. The built-in RC low-pass example reports **159 Hz** with a phase shift of **−45°**.

| Set up the AC sweep | Inspect the frequency response |
| --- | --- |
| [![RC filter schematic and sweep settings from 1 Hz to 100 kHz](docs/screenshots/ac.png)](docs/screenshots/ac.png) | [![Bode plot showing magnitude and phase with the cutoff at 159 Hz](docs/screenshots/response.png)](docs/screenshots/response.png) |

<details>
<summary>Explore the Ohm’s law lesson, PCB editor and Arduino emulator</summary>

### Learn Ohm’s law

Adjust the supply voltage and compare the current through different resistors on the same graph.

![Ohm’s law lesson showing a 470 Ω resistor and a current versus voltage graph](docs/screenshots/learn.png)

### Lay out a board (preview)

Create a board from the LED circuit. The thin lines show which pads still need copper traces.

![Unrouted LED board with power connector, resistor and LED footprints](docs/screenshots/board.png)

### Run Blink (preview)

Step through the bundled Arduino Uno example and watch the digital pins. To run your own firmware, compile it externally and import the Intel HEX file.

![Arduino Uno emulator with Blink source, pin states and serial monitor](docs/screenshots/uno.png)

</details>

## What is built

Feature status for **NEXUS v1.0.0-beta**.
**Available**

- **Learn:** 10 complete interactive lessons. Each has equations with units, a lab computed from the library, a worked example, a quiz and progress tracking.
- **Component Explorer:** 21 parts with pinouts, separate rating tables, cautions and "verify" flags.
- **Engineering Toolkit:** 27 calculators (11 circuit, 10 AC and analog, 6 communications), each showing its formula and step-by-step working.
- **Build:** breadboard and schematic editors on one netlist, live electrical rule check (ERC), bill of materials, SPICE export, project import and export, a virtual multimeter, and undo and redo.
- **Simulation:**
  - DC operating point (modified nodal analysis; diodes, LEDs, BJTs and MOSFETs solved by Newton–Raphson).
  - AC small-signal sweeps with Bode plots.
  - Transient analysis, run in a Web Worker.
  - Digital logic, from built-in examples only.
- **Advanced analysis:** parameter sweep, tolerance, seeded Monte Carlo, sensitivity, one-part standard-value optimisation, and a power and thermal summary.
- **Instruments:** a function generator with an oscilloscope, a DSP lab and a communications lab. These show generated signals and educational models and are badged that way. They do not measure a circuit.
- **Circuit assistant:** Build's Assistant tab. It is a local, deterministic rule engine, **not AI and not a language model**. It answers eight kinds of question from your circuit's solved results, and nothing leaves the browser.
- **Project Hub:** a library with search and filters, Trash, named versions, templates, exports and an engineering report.

**Preview**

- **PCB layout** (Build → PCB tab): two layers, footprints from the KiCad library, live design rule check (DRC), and **experimental** Gerber and Excellon export.
- **Embedded:**
  - Arduino Uno R3 firmware emulation (avr8js). You import Intel HEX built elsewhere; there is no compiler in the browser.
  - ESP32 and Raspberry Pi Pico examples are source only.
- The homepage's series-loop mini workspace.
- Structured learning paths.

**In development**

- Guided build tutorials in the Project Hub.
- Guided experiments in Learn.

**Planned**

- **NEXUS AI.** No language model is connected anywhere in NEXUS today. The NEXUS AI section on the homepage is an illustrative preview.
- The 13 remaining lessons, which are listed as planned in the library:
  - analog, digital, embedded, signal processing and communications tracks;
  - RF, microwave and VLSI.
- Transmission-line and RF tools.
- Engineering mathematics.

**Not started (recorded as future work in NEXUS.md)**

- Transistor junction and gate capacitances.
- Adaptive time-step control.
- A gate-level editor and mixed-signal coupling.
- Uno firmware driving a Build circuit.
- RP2040 emulation.

## Routes

| Route | What it is |
|---|---|
| `/` | Homepage: an overview of the modules and their status. |
| `/workspace` | Starting point: the getting-started guide, the modes and your recent items. |
| `/learn` | Learning library: levels, tracks, the 10 available lessons and the planned ones. |
| `/learn/<lesson>` | One lesson (e.g. `/learn/ohms-law`). There are 10 static pages. |
| `/build` | Circuit editor with Breadboard, Schematic, Netlist, Results, Assistant and PCB tabs. Accepts `?example=<id>`, `?project=<id>` and `?tab=bb\|sch\|netlist\|results\|assist\|pcb`. |
| `/simulate` | Analyses and instruments: `?lab=dc\|ac\|tran\|analysis\|digital` with `&example=<id>`, or `?lab=scope\|dsp\|comms` with `&demo=<id>`. |
| `/embedded` | Firmware workspace with an editor, emulated Uno, virtual board and serial monitor. Accepts `?example=<id>&project=<id>`. |
| `/projects` | Project Hub: library, details, versions, templates, export and Trash. |
| `/toolkit` | The 27 calculators. `?tool=<id>` opens one (e.g. `/toolkit?tool=led-resistor`). |
| `/components` | Component Explorer: search and categories. |
| `/components/<slug>` | One part (e.g. `/components/bjt-2n3904`). There are 21 static pages. |

## Running it

You need Node.js and pnpm. The repository pins `pnpm@10.34.5` in `package.json`.

```sh
pnpm install
pnpm dev      # development server
pnpm build    # production build
pnpm start    # serve the production build
```

## Tests

The engine tests use Node's built-in test runner on TypeScript files directly (NEXUS.md records Node 24). Use the glob form; Node won't accept the folder form.

```sh
node --test 'lib/nexus/__tests__/*.test.ts'   # 557 tests, all passing at the time of writing
npx tsc --noEmit                               # type check, 0 errors expected
```

The tests cover:

- every calculator against analytical values;
- the DC, AC and transient solvers against closed forms and frozen ngspice numbers;
- digital truth tables and the firmware's cycle timing;
- project migration, import limits and storage handling;
- PCB footprints, DRC, and Gerber/Excellon read back by NEXUS's own reader.

The project has no ESLint configuration, so there is no lint step.

## External validation

`docs/VALIDATION.md` is an engineering record, not a certification.

- **Solvers against ngspice-45.2.** ngspice ran through EEcircuit-engine 1.9.0 (WebAssembly). The harness exports each circuit with NEXUS's own SPICE exporter and compares DC, AC and transient results at the same points. The circuits were: a divider, 1N4148 and 1N4007 diodes, a red LED, a saturated NPN LED switch, a 2N3904 common-emitter stage (DC and AC), a 2N7000 in saturation and in triode, an RC low-pass, a series RLC, RC charging and an underdamped RLC step. Largest relative differences:
  - linear DC: 1.5e-16;
  - diode and LED DC: 3.4e-7;
  - BJT DC: 3.3e-7;
  - MOSFET DC: 7.4e-13;
  - passive AC: 6.4e-14;
  - RC transient: 1.2e-7;
  - RLC transient: 1.1e-4. This one comes from NEXUS's fixed 1 µs step against ngspice's step control.

  The ngspice numbers are frozen in `lib/nexus/__tests__/ngspice-reference.test.ts` (13 tests), so the regular suite catches drift without ngspice installed. The comparison covers only the simplified models: the device capacitances that real SPICE models carry are absent on both sides.
- **Gerber and Excellon against tracespace.** gerber-parser 4.2.7 and gerber-plotter 4.2.8 parsed and plotted every file for six boards: the four examples, a divider with two vias, and a trimmer-plus-inductor board. The plotted geometry was compared with the board document: pads, traces, vias, outline, mask openings, drill hits and units. **147/147 checks pass.** The largest difference is 3.6e-15 mm. This does not make the files fit to manufacture. There was no fabricator DFM review and no check in KiCad GerbView or gerbv, so the exports stay labelled experimental.

To re-run either check, install the external tools in a scratch folder outside the project. They are not NEXUS dependencies.

```sh
# ngspice comparison
mkdir -p /tmp/ngs && cd /tmp/ngs && npm init -y && npm install eecircuit-engine@1.9.0
cd <nexus> && node tools/validation/ngspice-compare.ts /tmp/ngs/node_modules/eecircuit-engine/dist/eecircuit-engine.mjs out.json

# Gerber / Excellon check
mkdir -p /tmp/gp && cd /tmp/gp && npm init -y && npm install gerber-parser@4 gerber-plotter@4
cd <nexus> && node tools/validation/gerber-compare.ts /tmp/gp/node_modules
```

## Architecture

- **`lib/nexus/`: the engines.** This is framework-free TypeScript with no React and no DOM, and it uses SI units throughout. It contains:
  - the canonical circuit document (`circuit/`);
  - the DC, AC and transient solvers and the SPICE exporter (`sim/`);
  - the digital logic engine (`digital/`);
  - advanced analysis (`analysis/`);
  - the PCB model, DRC and exports (`pcb/`);
  - the AVR tooling and examples (`embedded/`);
  - the project format and library (`projects/`);
  - the local assistant (`assist/`);
  - the calculators (`toolkit/`), signal processing (`signal/`), lessons (`learn/`) and component data (`components/`);
  - the versioned browser stores (`storage.ts`) and the registry of stable ids and routes (`registry.ts`).

  Tests live in `lib/nexus/__tests__/`.
- **`components/originkit/*.tsx`: page sections.** These are the homepage sections and one section per app page.
- **`components/originkit/ui/*`: their UI.** This covers the workspace shell, the Build editor (`build/editor/`), the PCB studio (`pcb/`), the Simulate panels and Web Workers (`simulate-app/`), the Embedded workspace (`embedded/`), the Project Hub (`projects-app/`), the instruments, the lessons and the Toolkit.
- **One circuit model.** One `CircuitDoc` drives the breadboard, the schematic, the netlist, every simulation, the assistant, the PCB sync and every export. Each view keeps its own placement, but connectivity is derived once from both views' links. A wire drawn in either view is the same electrical connection.
- **Versioned data.** Every stored document and project file carries a schema and a version. Invalid, corrupt or future-version data is reported or falls back to defaults instead of crashing.

## Data and privacy

- Everything is stored in your browser's `localStorage`, under keys that begin with `nexus.`. Examples are `nexus.prefs`, `nexus.progress`, `nexus.build.autosave`, `nexus.build.library`, `nexus.projects.*`, `nexus.pcb.*`, `nexus.embedded.*` and `nexus.analysis.saved`.
- There are no accounts, no server, no database and no paid APIs. The assistant reads no API key, and nothing you build is uploaded.
- Clearing site data in the browser deletes your projects. **To back up, export your projects as files:**
  - Project Hub → a project's Export → Project file (`.nexus.json`);
  - or Build → File → Export → Project (NEXUS JSON).
- To restore a project, use Import in the Project Hub or in Build.
- Saved versions exist only in the browser that made them.
- Stored data NEXUS can't read (corrupt, the wrong shape, or written by a newer version) is never overwritten silently: before anything new is saved over it, the old bytes are kept under the same key plus `.damaged`. The Project Hub lists them with **Download raw copy**.

## Known limitations

This list is condensed from NEXUS.md and corrected where the code has moved on.

- **Transistors have no capacitances.** AC uses low-frequency hybrid-π conductances, so gain never rolls off by itself. Transient is quasi-static. Leakage, series resistance, breakdown, temperature and body effect are not modelled. These are simplified educational fits, not production SPICE models.
- **Diodes and LEDs** are Shockley fits through one datasheet point. They have no breakdown, temperature dependence or capacitance.
- **Design-only parts.** The 555, 74HC00, Arduino Uno and ESP32 can be placed in Build but have no circuit model. Firmware runs in `/embedded` only. There is no analog–digital coupling and no MCU–circuit coupling.
- **Transient** uses a fixed step with no error-based step control, and backward Euler visibly damps oscillating circuits. Cancel discards the run. An ideal switch interrupting an inductor reports a spike of about 1e10 V, with a warning.
- **AC:** one singular frequency fails the whole sweep. Single-input helpers need exactly one AC source.
- **Digital:** examples only (no gate editor) and no setup or hold timing.
- **Embedded:**
  - Uno only, with no in-browser compiler: import a `.hex` built elsewhere.
  - The bundled firmware is hand-assembled, and the `.ino` files are reference source.
  - ESP32 and Pico are source only.
  - Firmware is saved back to a hub project only when `/embedded` was opened with `?project=`.
- **Projects** are local to one browser, with no cloud or collaboration. The engineering report flags stale saved results without showing their values. Analysis runs are not yet in the report.
- **Assistant:** fixed rules and eight question types. It explains what the models predict, not what a bench circuit does.
- **Advanced analysis:**
  - Parameters vary independently, with no correlation.
  - Sensitivity is numerical.
  - Optimisation searches one part over one E-series exhaustively.
  - Temperatures are a lumped estimate from a θ you enter.
- **PCB:**
  - Two layers, through-hole and chip parts only.
  - No auto-router, copper pours, differential pairs or impedance control.
  - Generic P-MOSFETs, current sources and development boards have no footprint and are listed as unassigned.
  - Switches and supplies are placed as off-board headers or terminal blocks.
  - **Gerber and Excellon output is experimental.** It is checked by NEXUS's reader and by tracespace, but not by a fabricator.
- **Schematic routing:** breadboard connections appear in the schematic as dashed unrouted links, and there is no auto-router.
- **Component and lesson data** were written from datasheet knowledge without fetching each datasheet. Flagged fields are listed on each part's page. DHT11, HC-SR04 and SG90 have no published absolute maximum ratings.
- **Layout:**
  - With both side panels open at 1280–1440 px, lesson lab figures render small. Collapse the properties panel with `]`.
  - ESP32 and Pico pinout labels are small on 390 px phones.
- **Toolkit:** changing a unit keeps the typed number (4.7 kΩ becomes 4.7 Ω) instead of converting it.
- The homepage RC analyser is a closed-form model. The homepage series-loop preview models LEDs as fixed voltage drops.
- Reduced motion is browser-checked (CSS animations stop, the hero headline stays visible) and the homepage works without WebGL (a static NX-01 drawing replaces the 3D chip). Canvas-loop pausing has been code-reviewed only. Without WebGL the nav logo's glass sphere is blank and three.js logs its context error before the fallback takes over.
- **Accessibility (beta, not a compliance claim):** an automated axe-core scan (WCAG 2.1 A/AA rules) of nine key pages reports no violations except one on Build (axe's experimental label-in-name rule: the bench supply's drawn readout "5.000 V CV · DC SUPPLY" is not in the part's name; the numbers are in the Results tab as text), and Build, PCB dialogs and Embedded were walked by keyboard. Remaining gaps:
  - **PCB canvas:** footprints can't be selected, moved or routed by keyboard; use a pointer. Board-level actions (create, sync, DRC, export) are keyboard reachable.
  - Drawing a wire *path* on the breadboard or schematic needs a pointer; keyboard users connect pins with the inspector's **Connections** form instead.
  - Plots (Bode, scope, analyser) are drawings; their numbers are given as text (markers, measurement tables, CSV), not as an accessible chart.
  - Reaching the canvas from the top of Build takes many Tab stops (no skip link yet).
  - Not tested with real screen readers (VoiceOver, NVDA) or by users with disabilities.

## Deployment

NEXUS is a Next.js 16 app with no server-side state, environment variables, database or API keys.

```sh
pnpm install --frozen-lockfile
pnpm build          # 46 static pages + the builder's dynamic preview routes
pnpm start -p 3000  # or any Node.js host that runs `next start`
```

- Any host that runs Next.js (Node 20+) works, including Vercel. Pages are prerendered; the Simulate solver worker and the Advanced analysis worker are emitted as their own chunks and need no configuration.
- All user data stays in each visitor's browser (`localStorage`); nothing needs backing up on the server. Tell users to export projects as files (see Data and privacy).
- The `/originkit-canvas/*` routes and the Annotate overlay belong to the OriginKit builder's preview; they are not linked from the site.
- **v1.0.0-beta is not deployed.** It is tagged locally (`v1.0.0-beta`); publishing is a separate decision.

## Licensing

- NEXUS has no licence file yet: choose one before publishing the source.
- Runtime dependencies are all MIT: Next.js, React, three.js, motion, CodeMirror 6 (`@codemirror/*`, `@lezer/highlight`), avr8js, cannon-es, modern-screenshot.
- `agentation` (PolyForm Shield 1.0.0) is installed by the OriginKit builder for its preview's Annotate mode (`app/originkit-annotate.tsx`, builder-managed). It is not part of NEXUS's own features; check its terms, or have the builder leave it out, before a public deployment.
- **PCB footprints:** pad positions, sizes and drills in `lib/nexus/pcb/footprints.ts` were copied from the KiCad official footprint library, which is licensed CC-BY-SA 4.0 (with an exception for designs that use the footprints). Redistributing that data needs attribution to the KiCad libraries and, for the footprint data itself, the same licence. Boards and Gerbers you make are covered by KiCad's exception.
- External validation tools (`tools/validation/`, not shipped): ngspice through EEcircuit-engine (ngspice is BSD-licensed; EEcircuit-engine MIT) and tracespace's gerber-parser/plotter (MIT).

## Files managed by the OriginKit builder

The OriginKit builder generates and owns these files. Do not edit them by hand:

- `site.json`
- `app/sections.generated.tsx`
- `app/[[...page]]/page.tsx`
- `app/layout.tsx`
- `app/theme.css`
- `package.json` (and the lockfile)

Site pages are sections in `site.json`, rendered from `components/originkit/*.tsx`. The lesson and component detail pages (`app/learn/[lesson]`, `app/components/[slug]`) are ordinary Next.js routes, because the builder's page system is one level deep.
