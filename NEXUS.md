# NEXUS — engineering notes

NEXUS is an electronics engineering workspace built around **Learn · Build · Simulate**. This file records the architecture, what is complete, how it was verified, and what remains. Last updated: Development Cycle 3 (Phases 8–10, verified 2026-12-04).

## Resume point

Cycle 3 (Phases 8–10) is complete and verified. Checkpoints: 9426755 (Phase 8 engines), 8f8add0 (Phase 9), 555c07e (Phase 10 M1–M3), 594847f (Phase 8 UX, Build integration, Phase 10 M4–M5), then the final notes commit. 360/360 tests, tsc clean, `next build` OK (46 static pages). Phase 11 has not been started.

**Cycle 3 completion pass (in progress).** Order: M1 transient Web Worker (progress, Cancel, stale-run guard) → M2 `/embedded?example=` + hub links → M3 transistors in AC (hybrid-π at the DC point) and transient (Newton on the DC equations) → M4 numerical reference tests → M5 browser end-to-end → M6 regression and notes. Each milestone is committed on its own; resume from the first one without a commit. Done: M1 172435f, M2 5ae39eb, M3 7516bfb, M4 (reference-cases.test.ts). Next: M5 browser end-to-end, then M6.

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
    spice.ts               SPICE netlist export and validator (now with Q/M lines and .model cards)
    devices.ts             BJT (Ebers–Moll transport, Early effect) and MOSFET (level-1 square law) equations + Jacobians
    complex.ts ac.ts       complex LU; AC small-signal MNA, sweeps, Bode, −3 dB and peak finders, impedance
    transient.ts           time-domain MNA: BE/trapezoidal companion models, breakpoints, Newton with step halving
    measure.ts             Vpk, Vpp, Vrms, Vavg, frequency/period of sampled traces
  digital/                 Phase 8: 4-state (0/1/X/Z) event-driven logic engine, truth tables, examples
  projects/                Phase 10: v3 format + migration, library, snapshots, engineering templates, export and report
  __tests__/               Node built-in test runner
components/originkit/ui/
  shell/                   AppShell (top bar, mode switch, breadcrumbs, ⌘K search, settings, collapsible sidebar,
                           properties panel via portal, phone drawer and bottom sheet), shared controls, store hooks
  instruments/             Oscilloscope, FunctionGenerator, SpectrumView, TraceStack, Constellation, and the labs
  parts/                   schematic symbols (with pin coordinates for the future schematic editor), pinout views
  learn-app/               lesson view and the ten interactive labs
  embedded/                Phase 9: avr8js ATmega328P runtime, Intel HEX parser, AVR assembler, examples, RUNTIME.md
  ui/simulate-app/         Phase 8: DC, AC (Bode) and transient panels, stored-trace scope
  ui/simulate/digital/     Phase 8: Digital Logic lab (schematic, truth table, logic analyser)
  ui/projects-app/         Phase 10: Project Hub (library, details, versions, templates, export)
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

## Completed (Cycle 3: Phases 8–10)

**Phase 8: advanced simulation**
- **Transistor DC models:** NPN 2N3904 and PNP 2N3906 (transport Ebers–Moll with Early voltage), N-MOSFET 2N7000 and a generic P-MOSFET (level-1 square law, λ, source/drain swap). Regions are reported (cutoff, forward-active, saturation, reverse-active, triode). SPICE-style junction limiting plus gmin and source stepping; non-convergence is reported with no values. These are simplified educational fits, not production SPICE models.
- **AC analysis:** complex MNA for R, pot, C, L, V/I sources (SPICE "AC mag phase" on existing sources), switches and ground. Diodes and LEDs are linearised at the DC operating point. Linear and log sweeps (≤ 2000 points), complex node voltages and branch currents, magnitude, phase, impedance and Bode data. Transistors, ICs and boards are rejected in AC with a diagnostic.
- **Transient analysis:** backward Euler and trapezoidal (BE start-up after breakpoints), step/pulse/sine/PWL sources, switch events, initial conditions (operating point, zero or user values), diodes and LEDs by Newton with step halving. A failed run returns a partial trace flagged incomplete with the failure time. Limits: 100,000 points and 1 s of compute in the UI.
- **Circuit-driven scope:** two channels from any nets plus CH1−CH2, time/div and V/div in 1-2-5 steps, time and voltage cursors, Vpk/Vpp/Vrms/Vavg/frequency, CSV export. Badged "Circuit simulation", separate from the generated-signal scope and the DSP/comms educational models.
- **Digital logic:** a separate engine with states 0/1/X/Z; NOT, AND, OR, NAND, NOR, XOR, XNOR (2–4 inputs), buffer, clock, constants and D flip-flop (rising edge, async CLR/PRE). Deterministic event queue with gate delays. Floating inputs give X plus a warning; multiple drivers are an error; oscillation hits the event cap and is reported. Feedback loops are allowed (the SR latch needs one). The lab has 8 examples, input toggles, click-to-probe wires, a truth table and a logic analyser. No mixed-signal, and the UI says so.
- **Simulate workspace** (`/simulate?lab=dc|ac|tran|digital|scope|dsp|comms&example=<id>|my-build`): the circuit can be an example or the Build autosave ("My Build circuit"). The old `?lab=scope|dsp|comms&demo=` links still work.
- **Examples:** AC (RC low-pass, RC high-pass, RL, series RLC, parallel tank), transient (RC charge, RC discharge, RL rise, RLC step, square wave into RC) and DC (NPN LED switch). They open in Build and Simulate.

**Phase 9: embedded workspace** (`/embedded`, linked in the workspace sidebar)
- CodeMirror 6 editor (loaded only on this page), file explorer, board selector, examples, pinout, serial monitor, CPU and diagnostics tabs, virtual board (LED, button, potentiometer, live pin states with PWM duty and frequency), local persistence.
- **Runtime:** Arduino Uno R3 (ATmega328P at 16 MHz) on avr8js 0.21.1 (MIT). It runs Intel HEX firmware (checksums validated), in real time or as fast as possible, with Run, Pause, Step and Reset. GPIO, Timer0/1/2, interrupts, USART and ADC are supported. The evaluation is in `lib/nexus/embedded/RUNTIME.md`.
- **No compiler in the browser** and none on this machine. Compile is shown disabled with the workaround (Arduino IDE: Export Compiled Binary, then Import .hex). Bundled firmware is assembled by NEXUS's own AVR assembler from documented assembly; the `.ino` is the reference source and is labelled that way.
- **Executable (verified in tests):** Blink, Timer-interrupt blink, Button to LED, Hardware PWM, Potentiometer dimmer (ADC → PWM), Serial hello and echo.
- **Source only:** ESP32-DevKitC Wi-Fi LED and Pico SDK blink. There is no practical in-browser ESP32 emulator, and nothing can build RP2040 firmware in NEXUS.

**Phase 10: project management** (`/projects`)
- **Format v3:** migrates v1 and v2 automatically. Holds circuit, logic, firmware, analysis configs, instrument settings, notes, category, difficulty, tags and favourite. Saved results carry the circuit's electrical key and are reported stale when it changes.
- **Library:** create, rename, duplicate, Trash with restore, search (name, tags, notes, part refs), category/difficulty/favourite filters, sort, recently opened, thumbnails drawn from the real schematic, isolation of corrupt entries. Projects saved in Build are mirrored into the hub automatically; Open in Build uses `/build?project=<id>`.
- **Versions:** named snapshots with timestamps; restore (saves "Before restore" first and validates before applying); duplicate as a new project; delete. The UI separates undo (editor session) from saved versions (this browser only, no cloud).
- **Templates:** LED, voltage divider, Wheatstone bridge, NPN LED switch, RC charging, RC low-pass, series RLC, full adder (logic) and Arduino blink (firmware). Each has notes, its governing equation and analysis settings.
- **Export:** project JSON, BOM CSV, SPICE, schematic SVG and PNG, firmware files and bundle, notes (.md), simulation configs (JSON), waveform and Bode CSV, and an engineering report (Markdown or printable HTML: parts, netlist, DC results computed fresh, diagnostics, assumptions, configs, stale-result flags, firmware summary).

**Pre-flight**
- No empty-circuit flash: the editor shows "Loading circuit…" until the project is restored.
- Schematic and breadboard parts and wires are focusable, labelled buttons (Enter/Space select, arrows move, Shift ×5, R rotate, Delete), and the shortcuts dialog lists these keys.

## Verification

- `node_modules/.bin/tsc --noEmit -p .`: **0 errors**.
- `node --test 'lib/nexus/__tests__/*.test.ts'`: **360 tests, 360 pass, 0 fail**: 192 before Cycle 3 plus 168 new: transistors 19, AC 26, transient 23, digital 25, embedded runtime 14, embedded tools 9, project format 9, library 16, templates 17, measurements 10. The two old tests that used the 2N3904 as an unsupported part now use the 555. Use the glob form; Node 24 won't take the folder form.

  | Area | Tests | What they cover |
  |---|---|---|
  | Toolkit | 52 | Every calculator against analytical values, error cases, every preset |
  | Components | 24 | Registry coverage, rating conditions, DIP pin counts, ESP32 cross-check, `validateCircuit` |
  | Learn | 24 | Quiz integrity, logic truth tables, BJT/MOSFET regions, Kirchhoff hand solution |
  | Signal | 29 | Waveform amplitude and frequency, RMS, duty, phase, aliasing, SQNR, FFT bin and amplitude scaling, Parseval, MA/FIR responses, AM sidebands, FM Carson, PSK mapping |
  | Build and shared | 9 | ERC, BOM, project I/O, storage fallback, units parsing, search |
  | DC solver | 27 | Series, parallel, divider, current divider, superposition, Wheatstone, switch, pot, C/L at DC; LED fit through its datasheet point, LED and 1N4148/1N4007 against a bisection reference, reverse bias, convergence failure reported; no ground, floating island, open current source, voltage loops, unsupported parts, invalid parameters, singular matrix, power warning; result invalidation key |
  | Circuit editor | 18 | Breadboard topology, seating, bypassed parts, rotation and moves per view, delete, wires, junctions vs crossings, breadboard ↔ schematic net equality for every example, undo/redo |
  | Transistors | 19 | Common-emitter bias vs independent bisection (Ic 1.8763 mA, β 201.35), LED-switch saturation (Vce 92.6 mV, Ic 9.10 mA), cutoff, PNP/PMOS mirrors, NMOS saturation/triode vs closed form (1e-6), Jacobians vs finite differences, failure diagnostics, SPICE Q/M export |
  | AC | 26 | RC 1k/1µ: fc 159.155 Hz, −3.0103 dB and −45° at fc (1e-9); −20.04 dB a decade up; HP +45°; RL corner; series RLC 10 mH/1 µF peak 1591.55 Hz, Q 10; impedance R(1−j); superposition; diode gd; invalid sweep, no ground, unsupported parts |
  | Transient | 23 | RC charge: Vc(τ) 3.16060 V, Vc(5τ) 4.96631 V (trapezoidal, 2.4e-7 rel.); second-order convergence; BE matches its recurrence; RL rise; RLC ωd and decay; energy and KCL; breakpoints; switch events; rectifier; invalid configs; cancel; partial-run failure; CSV |
  | Digital | 25 | Every gate's full truth table with X rules, 3- and 4-input gates, adders, mux, DFF edge capture, divide-by-2, 2-bit counter, SR latch, ring oscillation, floating input, multiple drivers, determinism, serialisation |
  | Embedded | 23 | HEX checksums; Blink toggles D13 every 8,000,011 cycles (500 ms at 16 MHz); Timer1 CTC every 8,000,000; button with pull-up; PWM duty at 976.56 Hz; ADC → PWM; exact serial bytes at 9615 baud and echo; step/reset, runaway, short-circuit diagnostics; only verified examples labelled executable |
  | Projects v3 | 42 | v1/v2 → v3 migration preserves circuits; round trip; invalid and future files; stale results; library CRUD, search, filters, favourites, recent, trash; snapshots incl. failed restore; corrupt storage; templates solve to their key numbers; report contents |
  | Project files | 9 | Export/import round trip, invalid files, v1 → v2 migration, library save, autosave recovery, BOM CSV, SPICE export and validator |

- `next build` (Cycle 3): **succeeds**, 46 static pages (adds `/embedded`). Cycle 2: **succeeds**. 39 static pages: 8 site pages, 21 component pages and 10 lesson pages.
  - Warnings come only from builder-managed files (`originkit-seo.ts` file tracing).
- Browser checks (Cycle 3):
  - `/simulate?lab=ac`, series RLC: peak 0.00 dB at 1.59 kHz, −3 dB at 1.51 and 1.67 kHz, Q ≈ 10.000. RC low-pass marker at 159.15 Hz.
  - `/simulate?lab=tran`, RC charge: CH1 4.966 V at 5 ms, average 4.006 V (analytic 4.0067 V), 5,001 points in 6 ms.
  - The Digital mode loads with no errors. The 390 px AC layout fits without horizontal scroll.
  - `/build?example=npn-led-switch` solves by Newton in 12 iterations. In the schematic, 22 parts and wires are focusable with labels.
  - `/embedded`: Blink runs at 100 % real time, and D13 alternates 1/0 every ~500 ms of emulated time, sampled live.
  - `/projects`: a divider saved in Build appears with a real thumbnail. A named version saved, duplicated as a new project and restored, with "Before restore" kept.
  - Fixed during checks: the Bode plot's last frequency label was clipped.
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

- **Transistors are DC only.** AC and transient analysis reject them with a diagnostic; there is no small-signal hybrid-π linearisation and no junction or gate capacitance. Models leave out gain roll-off, leakage, series resistance, breakdown, temperature and body effects. ngspice wasn't available, so there is no external cross-check.
- **Design-only parts.** 555, 74HC00, Arduino Uno and ESP32 can be placed in Build but have no circuit model. Firmware runs in `/embedded`, not inside a Build circuit, and there is no analog↔digital or MCU↔circuit coupling.
- **Transient:** fixed step on the output grid (no error-based step control). Backward Euler visibly damps oscillating circuits. The UI run is synchronous with point and time caps (no progress bar or Cancel). An ideal switch interrupting an inductor reports a ~1e10 V spike with a warning.
- **AC:** one singular frequency fails the whole sweep. Diodes have no capacitance. Single-input helpers need exactly one AC source.
- **Digital:** examples only (no gate editor yet); no setup or hold timing.
- **Embedded:** Uno only, with no in-browser compiler (import .hex built elsewhere). Bundled firmware is hand-assembled; the `.ino` is reference source. ESP32 and Pico are source only. `/embedded` has no deep link to a given example.
- **Projects:** local to this browser; no cloud or collaboration. The report shows stale saved results as flagged without their values.
- The homepage RC analyser remains a closed-form model.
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

- **Phase 11+ (not started):** transistor small-signal and transient models; a Web Worker with progress and Cancel for long transient runs; adaptive step control; a gate-level editor and mixed-signal coupling; Uno firmware connected to Build circuits (GPIO driving the DC/transient engine); RP2040 via rp2040js with UF2 import; PCB.
- **Polish:** dragging scope cursors; an `/embedded?example=` deep link; showing saved result values in the report; schematic auto-routing of breadboard links.
- **Data:** verify the flagged component fields against manufacturer datasheets.
