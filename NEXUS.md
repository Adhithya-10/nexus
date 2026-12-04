# NEXUS — engineering notes

NEXUS is an electronics engineering workspace built around **Learn · Build · Simulate**. This file records the architecture, what is complete, how it was verified, and what remains. Last updated: Development Cycle 2 (Phases 5–7, verified 2026-12-04).

## Resume point — Cycle 3 (Phases 8–10)

Baseline: 6425b2e, 192/192 tests, tsc clean, `next build` OK. Work is split into milestones that own disjoint files, so each can be checked and committed alone. Resume at the first unticked item; uncommitted files belong to the milestone that owns them.

**Wave 1: engines and foundations (parallel)**
- [x] P0 Editor pre-flight: no empty-circuit flash; schematic parts keyboard/screen-reader reachable. Owns `ui/build/editor/{schematic-view,breadboard-view,editor}.tsx`, `use-editor.ts`
- [x] 8.M1 Transistors (NPN/PNP Ebers–Moll, NMOS/PMOS square-law) in DC. Owns `sim/dc.ts`, `sim/devices.ts`, `sim/spice.ts`, `circuit/parts.ts`, `circuit/templates.ts`, `ui/build/editor/{symbols.ts,bb-art.tsx}`
- [x] 8.M2 AC analysis (complex MNA, sweeps, Bode). Owns `sim/complex.ts`, `sim/ac.ts`, `circuit/templates-ac.ts`
- [x] 8.M3 Transient (companion models, BE/trapezoidal). Owns `sim/transient.ts`, `circuit/templates-tran.ts`
- [x] 8.M5 Digital logic engine + lab UI (lab component built, not yet on a page). Owns `lib/nexus/digital/*`, `ui/simulate/digital/*`
- [x] 9 Embedded workspace (page /embedded, browser-verified: Blink toggles D13 every 500 ms emulated) (editor, boards, AVR runtime evaluation, examples). Owns `lib/nexus/embedded/*`, `ui/embedded/*`, `app-embedded.tsx`
- [x] 10.M1–M3 Project format v3, library, snapshots (browser-verified: Build save mirrors into the hub, version save, duplicate, restore). Owns `circuit/project.ts`, `lib/nexus/projects/*`, `ui/projects-app/*`, `app-projects.tsx`

Wave 1 checkpoint: commits 9426755 (Phase 8 engines), 8f8add0 (Phase 9), 555c07e (Phase 10 M1–M3). 333/333 tests, tsc clean.

**Wave 2: integration**
- [ ] Build: `?project=<id>` opens a hub project in the editor (Open in Build); toolbar hides the name before hydration (replace P0's style workaround); shortcuts dialog lists the part keys; `bb-geometry` hit boxes for pnp/pmos; results panel no longer calls transistors design-only
- [ ] 8.M4 + 8 UX: Simulate analysis modes (DC, AC/Bode, transient + circuit-driven oscilloscope, digital), CSV export
- [ ] 10.M4–M5 Templates gallery, firmware/waveform/config export, engineering report
- [ ] Final: full regression, `next build`, browser checks (desktop, 390 px, reduced motion), NEXUS.md, commit

## Stack and constraints

- Next.js 16 (App Router), React 19, Tailwind CSS v4, TypeScript 7, three.js (homepage NX-01 only).
- The OriginKit builder manages `site.json`, `app/[[...page]]/page.tsx`, `app/layout.tsx`, `app/sections.generated.tsx`, `app/theme.css`, `package.json` and the lockfile; they are not edited by hand.
- No authentication, databases or paid APIs. All user state is local to the browser.

## Routes

| Route | Source | Kind |
|---|---|---|
| `/` | site.json sections (`components/originkit/*.tsx`) | Cinematic homepage (unchanged design) |
| `/workspace` | `components/originkit/app-workspace.tsx` | site.json page |
| `/learn` | `components/originkit/app-learn.tsx` | site.json page |
| `/learn/[lesson]` | `app/learn/[lesson]/page.tsx` | Next route, 10 static params |
| `/build` | `components/originkit/app-build.tsx` | site.json page |
| `/simulate` (`?lab=scope\|dsp\|comms&demo=…`) | `components/originkit/app-simulate.tsx` | site.json page |
| `/components` | `components/originkit/app-components.tsx` | site.json page |
| `/components/[slug]` | `app/components/[slug]/page.tsx` | Next route, 21 static params |
| `/toolkit` (`?tool=<id>`) | `components/originkit/app-toolkit.tsx` | site.json page |
| `/projects` | `components/originkit/app-projects.tsx` | site.json page |

**Decision.** The builder's page system is one level deep, so lesson and component detail pages are ordinary Next.js routes. They use the same shell and build statically, but the builder doesn't list them as pages.

## Architecture

```
lib/nexus/                 pure TypeScript: no React, no DOM, SI units throughout
  units.ts                 quantities, SI prefixes, parseQuantity (4k7, 2.2µF, 470R), formatSI, constants
  models.ts                versioned shared models: ComponentDefinition, Terminal, ElectricalParameter,
                           Circuit / Net / ComponentInstance, Project, SampledSignal (with origin), Measurement,
                           LessonMeta, QuizQuestion, progress
  storage.ts               versioned localStorage stores (prefs, progress, recent) with validation and migration hooks
  registry.ts              stable ids and routes: lessons, tracks, component ids, calculators, labs, capabilities, search
  circuit.ts  ac.ts        DC and AC relations; solveLinear (the seed of the future MNA engine)
  colour-code.ts           IEC 60062 4/5/6-band decode and encode
  comms.ts                 wavelength, dB, dBm, FSPL/Friis, Shannon, Nyquist
  components/              the single source of truth for the 21 parts (definitions, terminals, package layouts)
  learn/                   lesson models (semiconductors, logic, Kirchhoff), worked examples, quizzes, progress maths
  toolkit/                 the calculator framework: 27 definitions with inputs, validation, outputs and step-by-step working
  signal/                  waveforms, measurements, FFT and windows, DSP (sampling, quantization, MA, FIR), modulation
  build/netlist.ts         ERC, BOM, project import/export, reference circuits (Cycle 1 preview)
  circuit/                 the canonical circuit document (Phase 5):
    model.ts parts.ts      CircuitDoc v2: parts with per-view placement (sch, bb), links between pins/holes; part catalogue
    board.ts nets.ts       830-point breadboard topology; one net builder over both views' links (union-find)
    edit.ts history.ts     pure edit commands (place, move, rotate, wire, delete…) and snapshot undo/redo
    erc.ts                 electrical rule check over the derived netlist
    project.ts templates.ts  ProjectV2 files (validate, v1 migration), local library + autosave, BOM CSV; six examples
  sim/                     DC engine (Phase 6):
    linalg.ts              dense LU with partial pivoting and singularity detection
    dc.ts                  MNA DC operating point; Newton–Raphson with junction limiting for diodes/LEDs;
                           diagnostics (no ground, floating islands, voltage loops, current-source cut-sets,
                           unsupported parts); result key for strict invalidation
    spice.ts               SPICE netlist export and validator
  __tests__/               Node built-in test runner
components/originkit/ui/
  shell/                   AppShell (top bar, mode switch, breadcrumbs, ⌘K search, settings, collapsible sidebar,
                           properties panel via portal, phone drawer and bottom sheet), shared controls, store hooks
  instruments/             Oscilloscope, FunctionGenerator, SpectrumView, TraceStack, Constellation, and the labs
  parts/                   schematic symbols (with pin coordinates for the future schematic editor), pinout views
  learn-app/               lesson view and the ten interactive labs
  build/editor/            Build workspace (Phase 7): breadboard view, schematic view, netlist and results panels,
                           palette, inspector, multimeter, dialogs, toolbar; use-editor.ts holds the one document
  toolkit-app/             instrument panel and calculator diagrams
```

### Key decisions

- **SI inside, units only at the edges.** Every library function takes and returns SI values. Prefixes are parsed and formatted in the UI layer only.
- **Stable ids.** Components (`esp32-devkitc-v4`…), calculators, lessons and labs have permanent ids in `registry.ts`. Terminals have stable ids per part.
- **The netlist is the document.** A `Circuit` connects `(instance ref, terminal id)` pairs. Placement is stored per view (schematic, breadboard, PCB), so all three editors project one netlist. Each part has a `spice` hook (prefix, model, node order) for a future SPICE exporter. `Project` carries `sources` and a `target` for MCU emulation later.
- **Versioned everything.** Persisted documents carry `schema` and `version`. Stores are `{ v, data }`. Invalid, corrupt or future-version data falls back to defaults instead of crashing.
- **Separate rating lists.** Component data keeps typical values, recommended operating conditions and absolute maximum ratings in separate lists. Anything not confirmed against the datasheet is listed in `verify` and shown on the page.
- **Honest signal origin.** `SignalOrigin` is `generated`, `educational-model` or `circuit-simulation`. Every instrument shows a badge. No display claims to measure a circuit; there is no circuit engine yet.
- **Performance.** Canvas loops go through the OriginKit motion gate (they stop off screen and draw less at low quality). They pause when the scope is stopped or reduced motion is on. three.js is loaded only on the homepage.

## Completed (Cycle 1)

**Phase 2: Learn and the shared workspace**
- Workspace shell:
  - Mode switch, breadcrumbs, ⌘K or `/` search across pages, lessons, parts, calculators and labs.
  - Settings: grid, reduced motion, density, precision, clear data.
  - Sidebar that collapses (`[`), properties panel (`]`), phone drawer and bottom sheet.
  - Keyboard controls; settings, progress and recent items persist.
- Learning library: 4 levels × 9 tracks, 10 complete lessons and 13 honestly labelled planned lessons. Each lesson has:
  - an explanation, equations with units and an interactive lab computed from the library;
  - applications, a worked example computed by the library and a 4–5 question quiz;
  - progress tracking (parts reached, best quiz score, completion).
- Component Explorer: 21 parts with exact variants, symbols, interactive pinouts, separate rating tables, cautions, sources, verify flags, and links to related parts and lessons. Search covers names, part numbers and pin functions.
- Homepage:
  - Navigation goes to the app routes and Enter Workspace opens `/workspace`.
  - The duplicate waveform section is merged into the Simulate section (Filter analyser | Signal generator).
  - Status labels are updated.

**Phase 3: Engineering Toolkit.** All 27 calculators: 11 circuit, 10 AC and analog, 6 communications. Each has:
- inputs with units and validation, live results, the formula and step-by-step working;
- a live circuit diagram, presets, Reset, Copy, assumptions, and deep links (`?tool=`).

**Phase 4: Simulate.**
- **Function generator:** 2 channels; sine, square, triangle, sawtooth and pulse; frequency, peak amplitude, phase, offset and duty.
- **Oscilloscope:** 2 channels, 10×8 divisions, time/div and V/div in 1-2-5 steps, CH1 edge trigger, run/stop.
  - Time and voltage cursors.
  - Measurements: Vpk, Vpp, Vrms, Vavg, period, frequency, duty and CH1→CH2 phase.
- **DSP lab:** sampling and Nyquist, aliasing, quantization (theoretical and measured SQNR), FFT spectrum (windows, bin resolution, leakage), moving average, windowed-sinc FIR low-pass, superposition.
- **Comms lab:** AM, FM, PM, ASK, FSK, BPSK and QPSK, each with message, carrier and output on one time axis, the FFT spectrum, and constellations for the PSK schemes.

**Build foundation (ahead of Phase 5)**
- `/build` hosts the working series-loop design preview.
- A netlist inspector runs live ERC (structure, duplicate nets, supply shorts, mixed supplies, LED without a resistor, floating passives) and a BOM on three reference circuits.
- Versioned project JSON can be copied or downloaded.

## Completed (Cycle 2: Phases 5–7)

**Phase 5: one circuit model.** Breadboard, schematic, netlist and results all read one `CircuitDoc`. Each view keeps its own placement; connectivity is derived from both views' links into one netlist, so a wire drawn in either view is the same electrical connection. Moving a part in the schematic never changes nets; moving it on the breadboard re-seats its leads. Crossing schematic wires are not joined; a tap makes a junction.

**Phase 6: DC simulation.** Modified nodal analysis for R, pot, V/I sources, switch, C (open at DC) and L (short at DC). Diodes and LEDs use a Shockley model fitted to the documented datasheet point and solved by Newton–Raphson with junction limiting; LED V_F is not forced to the fitted value. Non-convergence, singular matrices, missing ground, floating islands, contradictory voltage loops and current sources into open circuits are reported as diagnostics with no values shown. Parts without a model (2N3904, 2N7000, 555, 74HC00, Uno, ESP32) are labelled DESIGN-ONLY and block simulation explicitly. Any change to wiring or values invalidates the previous result. The results view shows power balance and the KCL residual.

**Phase 7: Build workspace.**
- Breadboard editor: 830 holes, click or drag to place, snap-to-hole seating, jumper wires in six colours, hover to see a net.
- Schematic editor: symbols, rotate and flip, wires with junctions, net labels, unrouted breadboard links drawn dashed.
- Netlist tab, Results tab, live ERC bar, voltage and current overlays, Beginner and Pro modes.
- Virtual multimeter: DC volts and amps, probe by net or by clicking the canvas, optional 10 MΩ meter loading (re-solves the changed circuit).
- Projects: save to a local library, Open…, autosave with recovery, import and export (`.nexus.json`), BOM CSV, SPICE `.cir`, schematic SVG and PNG, six example circuits.
- Undo and redo with snapshots (⌘Z / ⇧⌘Z).
- Phone and tablet: parts drawer, properties sheet, a More menu for tools, floating zoom controls.

## Verification

- `node_modules/.bin/tsc --noEmit -p .`: **0 errors**.
- `node --test 'lib/nexus/__tests__/*.test.ts'`: **192 tests, 192 pass, 0 fail** (138 from Cycle 1 plus 54 for the circuit model, DC solver and project files). Use the glob form; Node 24 won't take the folder form.

  | Area | Tests | What they cover |
  |---|---|---|
  | Toolkit | 52 | Every calculator against analytical values, error cases, every preset |
  | Components | 24 | Registry coverage, rating conditions, DIP pin counts, ESP32 cross-check, `validateCircuit` |
  | Learn | 24 | Quiz integrity, logic truth tables, BJT/MOSFET regions, Kirchhoff hand solution |
  | Signal | 29 | Waveform amplitude and frequency, RMS, duty, phase, aliasing, SQNR, FFT bin and amplitude scaling, Parseval, MA/FIR responses, AM sidebands, FM Carson, PSK mapping |
  | Build and shared | 9 | ERC, BOM, project I/O, storage fallback, units parsing, search |
  | DC solver | 27 | Series, parallel, divider, current divider, superposition, Wheatstone, switch, pot, C/L at DC; LED fit through its datasheet point, LED and 1N4148/1N4007 against a bisection reference, reverse bias, convergence failure reported; no ground, floating island, open current source, voltage loops, unsupported parts, invalid parameters, singular matrix, power warning; result invalidation key |
  | Circuit editor | 18 | Breadboard topology, seating, bypassed parts, rotation and moves per view, delete, wires, junctions vs crossings, breadboard ↔ schematic net equality for every example, undo/redo |
  | Project files | 9 | Export/import round trip, invalid files, v1 → v2 migration, library save, autosave recovery, BOM CSV, SPICE export and validator |

- `next build` (Cycle 2): **succeeds**. 39 static pages: 8 site pages, 21 component pages and 10 lesson pages.
  - Warnings come only from builder-managed files (`originkit-seo.ts` file tracing).
- Browser end-to-end on `/build` (Cycle 2):
  - A 10 V supply with 1 kΩ + 1 kΩ gives **5.000 V** unloaded (5.000 mA).
  - Switching to the schematic shows the same parts, values and 5.000 V.
  - Changing R2 to 2 kΩ in the schematic gives **6.6667 V** (10 × 2/3); power balance is about 1e-17 W.
  - Save, then reload: the circuit comes back intact (10 V, 1 kΩ, 2 kΩ, 9 links), marked Saved; the library copy matches.
  - At 390 px the toolbar, parts drawer, properties sheet and status bar were exercised with no console errors.
  - Fixed during verification: a save followed by an immediate reload restored an older "unsaved" autosave; undo, redo and shortcuts buttons overlapped the view tabs on phones; the phone parts drawer and properties sheet could stack, and Escape cleared the selection instead of closing them.
- Browser checks at 1280 px and 390 px (Cycle 1):
  - Homepage nav and Enter Workspace → `/workspace`.
  - ⌘K search → `/simulate?lab=comms&demo=qpsk`.
  - Netlist ERC flags the supply short.
  - Settings persist across a reload.
  - No console errors.
  - The builders also checked lessons, component pages, calculators and instruments at both widths.

## Known limitations

- **DC only.** No AC sweep or transient analysis; capacitors and inductors are treated at DC steady state. The oscilloscope still shows generated signals, and the homepage RC analyser is a closed-form model.
- **Design-only parts.** 2N3904, 2N7000, 555, 74HC00, Arduino Uno and ESP32 can be placed and wired but have no simulation model.
- **Diode and LED models** are Shockley fits through one datasheet point (no series resistance, breakdown or temperature); they are validated against a numerical reference, not against SPICE output.
- **Schematic routing:** connections made on the breadboard appear in the schematic as dashed unrouted links; there is no auto-router.
- **Schematic accessibility:** breadboard parts are exposed to screen readers as buttons; schematic parts are not yet individually focusable.
- **Load flash:** on a slow first load the editor briefly shows an empty "Untitled circuit" before the saved project is restored.
- **No PCB, MCU code editor or emulation**, and projects live only in this browser (no accounts or cloud).
- The Cycle 1 series-loop preview on the homepage still models LEDs as fixed voltage drops.
- **Component data** was written from datasheet knowledge without fetching each datasheet in this cycle. Every part has `verify` items to check before relying on edge values. DHT11, HC-SR04 and SG90 have no published absolute maximum ratings, and the pages say so.
- **Lesson facts written from memory**, not yet checked against sources: the 1N4007 rating, 74HCT V_IH, the 2N7000 V_GS(th) range, the 2N3904 hFE range, and LED V_f ranges (labelled typical).
- **Narrow lab column:** with both side panels open at 1280–1440 px, lesson lab figures render small (about 9 px text). Collapsing the properties panel (`]`) fixes it.
- **Small pinout labels:** on 390 px phones the ESP32 and Pico drawings have very small labels; the pin table underneath carries the same detail.
- **Not visually checked:** reduced-motion and motion-gate pausing (code-reviewed only). Some DSP and comms demos (sampling, PM, ASK, BPSK) were checked by their numbers, not by eye.
- **Lint:** the project has no ESLint configuration, so no lint step was run.
- **Detail routes in the builder:** `capture_preview` and the builder's page list don't cover `/learn/<slug>` and `/components/<id>`.
- **Toolkit unit switching:** changing a unit keeps the typed number (4.7 kΩ → 4.7 Ω) rather than converting the value.

## Outstanding work and readiness

- **Next (not started, by instruction):** transistor DC models (2N3904 Ebers–Moll, 2N7000 square-law), then transient analysis (companion models), then AC small-signal sweep, each validated against analytic cases and SPICE.
- **Build polish:** schematic auto-routing of breadboard links, keyboard-focusable schematic parts, a loading state instead of the empty-circuit flash.
- **Phase 8 and embedded:** `Project.sources`/`target` and board terminal data are in place; MCU code editing and emulation are not started.
- **Data:** verify the flagged component fields against manufacturer datasheets; add parts for the Project Hub's other hardware (flame sensor, LCD, buzzer).
