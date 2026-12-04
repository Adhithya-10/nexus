# NEXUS — engineering notes

NEXUS is an electronics engineering workspace built around **Learn · Build · Simulate**. This file records the architecture, what is complete, how it was verified, and what remains. Last updated: Phase 14 complete, **v1.0.0-beta** (2026-12-04).

## Resume point

**Phase 14 is complete: NEXUS v1.0.0-beta** (local tag `v1.0.0-beta`, not pushed or deployed). Release notes: `docs/RELEASE-NOTES-1.0.0-beta.md`; `CHANGELOG.md`. Final session, each committed:
- **M7 keyboard wiring** (c383a5d): Build inspector → **Connections** lists each pin's net and connects a pin to any other part's pin with the same `addWire(pin, pin, { sch: { points: [] } })` the schematic uses (undoable, announced in the live region). `keyboard-wiring.test.ts` (4).
- **M11 acceptance on the production build** (three parallel Playwright runs, headless Chrome, `next start`): every workflow listed under Verification → Phase 14 final. Found and fixed (cc8850d): **data loss** — Build's save over an unreadable `nexus.build.library` replaced it and the Hub then trashed mirrored projects with a false message; now `storage.write` keeps unreadable data under `<key>.damaged` first, the Hub lists that copy (Download / Delete the old copy) and re-mirrors instead of trashing (`storage-damaged.test.ts`, 4). Toolkit scaled a typed unit twice (`unitFactor`, +1 test). Build → Simulate opened an example instead of My Build. `?example=` stayed in the URL (a reload hid saved work); unknown example ids and an unreadable recovery copy were silent.
- **M7 focus management** (8cbb09d): `ui/shared/modal-focus.ts` (focus in, Tab loop, Escape from anywhere, focus back to the opener captured at first render) in Build's Dialog, PCB sync and assistant review dialogs; menus focus their button before running an item and on Escape; phone drawer focuses Close and returns to the menu button; Build view tabs scroll and the Auto toggle folds into More tools below 900 px (all six tabs reachable at 390/768/1024); CodeMirror states "press Escape, then Tab" to leave; axe fixes (search and pin button names, analyser `group`, focusable table regions, comment contrast, decorative breadboard art hidden). axe-core WCAG 2.1 A/AA: **0 violations on 8 of 9 pages**; Build keeps 1 (experimental label-content-name-mismatch on the bench-supply part: its drawn readout is not in its name, even with the art aria-hidden).
- **Release** (this commit): lessons open a matching Build example; README (deployment, licensing, limits), user guide, CHANGELOG, release notes.

Earlier Phase 14 milestones:
- **M2a** (bb30a41): external numerical validation against ngspice-45.2 (`tools/validation/ngspice-compare.ts`, results in `docs/VALIDATION.md`, frozen in `__tests__/ngspice-reference.test.ts`, 13 tests).
- **M3a** (faa3780): independent Gerber/Excellon parse with tracespace gerber-parser/plotter (`tools/validation/gerber-compare.ts`); roundrect corner radii made exact; KiCad `FORMAT` line in drill files.
- **M3b** (28bf4db): Bourns 3386P trimmer and Vishay IM-1 axial inductor footprints; external check 147/147 on 6 boards. Tests intentionally updated: `pcb-core` "unverified parts stay unmapped" (pot and inductor are now mapped) and "parts with no verified footprint" (uses a P-MOSFET instead of a pot).

- **M2b** (this commit): Advanced analysis in a real browser (Playwright Chromium on the dev preview, worker instrumented): Monte Carlo 10,000 samples ran in **one background worker** (created 1, terminated 1 after the job, 102 messages), progress in 8 steps, 391 ms, page kept drawing frames (longest frame gap 50 ms); same seed → identical statistics, other seed → different; Cancel at 35 % terminated the worker and kept nothing; a cancelled run followed by a new one showed only the new run (stale gate); 20,000 samples refused in words before running; a Worker that fails before its first message falls back to the page and gives the worker's exact numbers ("in the page"); sensitivity of the divider = ∓0.68027 (closed form ∓R1/(R1+R2)); results text labels min/max as observed, not guaranteed; no console errors. Fixed: app pages nested two `main` landmarks (the site page's and the shell's); the shell's content is now a labelled region, and `main` only on standalone lesson/component routes.

- **M1** (this commit): route audit in Playwright Chromium on the dev preview. 85 routes (every site page, 10 lessons, 21 component pages, every toolkit/simulate deep link, Build tabs) load with status 200, no runtime errors, one `main`, every link with a target and every control named. 14 key routes at 390 and 768 px: no horizontal overflow. Fixed: Build and Embedded had no `h1` (screen-reader headings added); the search field and hidden file inputs had no labels; Build's "Dismiss" notice button was 13 px (now 28 px); breadcrumbs truncated parent links to 15 px at 768 px. Homepage capability labels corrected to match what is built (AC/transient, digital and analysis available; PCB and Uno emulation preview; local assistant available and stated not to be AI; NEXUS AI still planned; "Project Hub · in development" was about tutorials and now says so); page descriptions for Home, Build, Simulate and Projects updated. A single 404 seen once on the ESP32 page did not reproduce on a clean load (0 failed requests): a dev-server compile request.

- **M5** (this commit): a getting-started guide at the top of `/workspace` (`ui/shell/first-run.tsx`): the Learn → Build → Simulate → Make workflow and six entry points that each open a real, editable example (first lesson, Component Explorer, LED circuit in Build, RC low-pass in AC, Uno Blink in Embedded, the LED circuit's PCB tab). "Hide this guide" is remembered in `nexus.prefs` (`introDismissed`, older stores read as not dismissed) and folds to "Show the getting-started guide", which brings it back and moves focus to its heading. Browser-checked: shown on first visit, hidden after a reload, every link opens what it names, no overflow at 390 px; grids follow the content column's width (container queries). Workspace mode descriptions updated (they still said "DC simulation" only).

- **M8** (this commit): import and storage limits audited. Already in place: project files ≤ 8 MB (Project Hub), project text fields, tags, notes and firmware sizes (`projects/format.ts` LIMITS), HEX ≤ 512 kB, firmware ≤ 32 files × 256 kB, every stored key versioned and validated on read, quota errors reported in words (library, PCB store). Fixed: Build's own Import had no size check (now the same 8 MB, and a read failure is reported); circuits had no size cap (now ≤ 400 parts, 2000 wires, 2000 nodes, `CIRCUIT_LIMITS`, refused before per-part checks); "Save configuration" in Advanced analysis threw on a full browser store (now says so and suggests Download). 548/548 tests (+1), tsc clean.

- **M6** (this commit): production build measured. Every page renders through one route, so every client component was in every page's bundle: **662 kB gzipped JS on every page**, Home included (PCB exporter, avr8js, analysis lab). The eight app sections (`app-*.tsx`) are now thin `next/dynamic` wrappers (still server-rendered) around their bodies in `ui/pages/<x>-page.tsx`. After: Home **267 kB** (framework + homepage sections), workspace/learn 286, toolkit 316, components 325, embedded 401, simulate/projects 414, build 493. Headings still in the server HTML; `next build` OK, 46 static pages. Lighthouse not run yet (no local runner installed).
- **M9** (this commit): `README.md` and `docs/USER-GUIDE.md`, written from the code. The pass found inconsistencies to fix next: `registry.ts` CAPABILITIES still marks AC/transient and PCB "planned" (workspace shows it); the Assistant tab's short label says "AI" / "NEXUS AI"; PCB Export says files are checked only by NEXUS's own reader (tracespace also checks them); limitations still say transistors have no external cross-check and schematic parts aren't focusable; the shortcuts dialog omits tab keys 5–6.

- **Fixed after M9** (this commit): workspace capability list now matches what is built (AC/transient available, PCB layout & Gerber export preview, Uno emulation preview, local rule-based assistant available, NEXUS AI planned), each with a working link.

- **Corrections** (this commit): Assistant tab labelled "Assist" / "Local engineering assistant (deterministic rules)", never "AI"; PCB Export note states the tracespace check and "experimental, not validated for manufacturing"; shortcuts dialog lists tab keys 1–6 (as the editor handles them); limitations updated (ngspice cross-check exists, schematic parts focusable, 29 footprints).

- **M10 (part)** (this commit): `lib/nexus/version.ts` (NEXUS_VERSION 1.0.0-beta; package.json is builder-managed), shown in the workspace's About panel with the project format and a beta notice.
- **Site optimizer:** started at the end of the previous session but never produced an audit (get_site_audit: "not audited yet") and changed no files (no commits or diffs after 9544ab7).
- **Lighthouse (M6), measured** (this commit): Lighthouse 13.7.0 CLI (in $TMPDIR, not the project) with Chrome 158 headless against `next start` (production build), 10 pages × mobile (default: Moto G-class, 4× CPU, slow 4G) and desktop preset, one run each (single runs vary by a few points). Lighthouse 12 failed with INVALID_URL on this Chrome. Before → after the fixes:

  | Page | Mobile perf | Desktop perf | Accessibility (m/d) | Best practices | SEO |
  |---|---|---|---|---|---|
  | / | 80 → 83 | 88 → 91 | 97/97 → 100/100 | 100 | 100 |
  | /workspace | **56 → 94** (LCP 8.2 → 3.1 s) | 89 → 99 (CLS 0.21 → 0.001) | 100/96 → 100/100 | 100 | 100 |
  | /build | **70 → 82** | 98 → 99 | 100/100 | 100 | 100 |
  | /simulate | 88 → 89 | 99 → 99 | 100/96 → 100/100 | 100 | 100 |
  | /projects | 88 → 88 | 99 → 99 | 100/97 → 100/100 | 100 | 100 |
  | /learn | 89 → 93 | 100 → 99 | 100/96 → 100/96* | 100 | 100 |
  | /learn/ohms-law | 98 → 100 | 100 → 100 | 100/96 → 100/96* | 96 → 100 | 100 |
  | /toolkit | 98 → 91 | 100 → 99 | 100/96 → 100/96* | 100 | 100 |
  | /components | 98 → 91 | 100 → 99 | 100/96 → 100/100 | 100 | 100 |
  | /embedded | 98 → 88 | 99 → 99 | 96/97 → 96/97* | 100 | 100 |

  \* the remaining contrast failures (faded small labels, code-editor line numbers) were fixed after this run; not re-measured. Fixes: the workspace guide is now in the server HTML (was client-only: 8.5 s render delay on mobile and a 0.21 layout shift); a duplicate render-blocking Inter `@import` in globals.css removed (first paint 1.9 → 0.9 s on mobile; the trade-off is that Lighthouse's LCP now lands on the web-font swap, which is why Toolkit/Components/Embedded mobile read lower); sidebar/label contrast; a valid `<dl>` in Home's mini workspace; site icon on lesson and component pages (their `/favicon.ico` 404 was the console error). Remaining cost: Build on mobile hydrates a large editor (framework chunk ~0.7 s scripting); the homepage NX-01 WebGL loads after first paint.

**Was next (now done):** M7 accessibility in a real browser (agent-browser on the dev preview; keyboard through Build/PCB/Embedded, dialog focus, results text, reduced motion, WebGL fallback; drawing a new wire needs a pointer: document as a beta limitation) → M11 end-to-end incl. exported files → final regression → README/CHANGELOG/release notes → local tag `v1.0.0-beta` → completion report.

**Cycle 4 (Phases 11–13) is complete.** Checkpoints: 9dc54a0, 0e0fcfd (engines and tests), 3ef1185 (project format v3 with `pcb` and analysis set-ups), ff92d1a (Build: Assistant and PCB tabs), ef6bf91 (Simulate: Advanced analysis lab; Learn → assistant link), then the completion commit. 534/534 tests, tsc clean, `next build` OK. **Phase 14 has not been started.**

Cycle 3 (Phases 8–10) is complete, including the completion pass. Checkpoints: 9426755, 8f8add0, 555c07e, 594847f (Cycle 3), then 172435f (M1 transient worker), 5ae39eb (M2 embedded deep links), 7516bfb (M3 transistors in AC and transient), 264169d (M4 reference cases), and the final M5/M6 commit. 392/392 tests, tsc clean, `next build` OK (46 static pages). **Phase 11 has not been started.**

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
| `/embedded` (`?example=<id>&project=<id>`) | `components/originkit/app-embedded.tsx` | site.json page |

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
    tran-run.ts            worker protocol, point/memory limits, latest-run gate (worker: ui/simulate-app/tran.worker.ts)
    measure.ts             Vpk, Vpp, Vrms, Vavg, frequency/period of sampled traces
  digital/                 Phase 8: 4-state (0/1/X/Z) event-driven logic engine, truth tables, examples
  projects/                Phase 10: v3 format + migration, library, snapshots, engineering templates, export and report
  assist/                  Phase 11: local deterministic engineering assistant (not a language model)
    diagnose.ts health.ts  findings from ERC, the DC solver and checks on the solved result, each with evidence and certainty
    explain.ts             ask(): eight question intents answered from this circuit's results; suggestQuestions()
    change.ts recommend.ts proposed changes (preview, apply, refuse when stale); design calculators with E-series picks
    provider.ts            LOCAL_PROVIDER only; a "language-model" kind is reserved, none implemented
  analysis/                Phase 12: sweep, tolerance, Monte Carlo (seeded), sensitivity, optimisation, power;
                           run.ts = limits, cost estimate, worker protocol (worker: ui/simulate-app/analysis/)
  pcb/                     Phase 13: two-layer board document (mm), verified KiCad-derived footprints, circuit→board sync,
                           connectivity, DRC, edit commands, exports (JSON, netlist, BOM, placement, SVG, experimental
                           Gerber/Excellon), an independent Gerber/Excellon reader (parse.ts), four example boards
  eseries.ts               IEC 60063 E6–E96 values, nearest/neighbour lookup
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
  assist/                  Phase 11: Build's Assistant tab (health, diagnostics, ask, guided calculations, history)
  pcb/                     Phase 13: Build's PCB tab (pcb-studio.tsx) and its browser store
  simulate-app/analysis/   Phase 12: Advanced analysis lab, plots, worker and run hook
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

**Completion pass (after the Cycle 3 checkpoint)**
- **Transient in a Web Worker** (`sim/tran-run.ts`, `ui/simulate-app/use-tran-run.ts`, `tran.worker.ts`): the page stays responsive during a run.
  - Live progress bar (fraction of simulated time) and Cancel. Cancel terminates the worker (a solve in progress can't read messages) and discards that run; the previous completed trace stays, flagged "Settings changed".
  - Limits checked before anything is allocated: 200,000 steps in a worker, 100,000 in the page, 64 MB of estimated trace memory, a 60 s compute budget (1 s in the page). A run that reaches the budget returns a partial trace marked at its stop time.
  - A run gate gives each run an id; messages from an older or cancelled run are ignored, so a stale result never replaces a newer one. The worker is terminated on unmount.
  - Failures are shown in words: invalid settings, limits, a worker error, or a result that couldn't be read.
  - If the worker fails before its first message (e.g. a host that rewrites `Worker` and drops Turbopack's bootstrap hash, as the OriginKit test browser does), that run and later ones fall back to the page automatically.
- **Embedded deep links** (`embedded/link.ts`): `/embedded?example=<id>&project=<id>`.
  - An unknown example or invalid project id shows a notice and is ignored.
  - A reload keeps the user's edits to a linked example, and the address follows the example in use.
  - A Project Hub project seeds the workspace from its saved firmware on first open, and firmware edits are written back to the project.
  - The Arduino blink template's "Open in Embedded" and the project details' "Open in Embedded" (projects with firmware) use these links.
- **Transistors in AC and transient.**
  - AC stamps each transistor's 3×3 terminal Jacobian at the DC operating point. This is the low-frequency hybrid-π model (g_m, g_π, g_o; for a MOSFET g_m and g_ds) with no capacitances. The AC panel lists g_m, r_π and r_o per device.
  - Transient solves the large-signal BJT and MOSFET equations by Newton at every time point, with the DC solver's pnjlim/fetlim limiting. Quasi-static: no charge storage.
  - The 555, 74HC00, Uno and ESP32 are still rejected with a diagnostic.
- **Bode marker:** My Build's default sweep now starts at 1 Hz (it started at 10 Hz, where a 2 kΩ/1 µF low-pass is already 0.068 dB down, which moved the relative −3 dB marker to 80.8 Hz instead of 79.6 Hz). A note now appears when the largest |H| is at the edge of the sweep.

**Pre-flight**
- No empty-circuit flash: the editor shows "Loading circuit…" until the project is restored.
- Schematic and breadboard parts and wires are focusable, labelled buttons (Enter/Space select, arrows move, Shift ×5, R rotate, Delete), and the shortcuts dialog lists these keys.

## Completed (Cycle 4: Phases 11–13)

**Phase 11: engineering assistant** (Build → Assistant tab, `/build?tab=assist`; linked from every lesson's side panel)
- A local, deterministic rule engine over the circuit and the solvers' results. It is labelled as such and is not a language model; nothing leaves the browser and no API key is read.
- **Health and diagnostics:** findings from ERC, the DC solver's refusals and rating warnings, and the assistant's own checks on the solved circuit (LED current against its model's limits, resistor power, reversed diodes, floating gates…). Each finding has a severity, a certainty (confirmed or potential), the measured evidence and a suggestion. The status text never says a circuit is "safe".
- **Fixes:** a proposed change is previewed with before/after solves and applied only on confirmation, through the editor's undo history. A proposal made against an older circuit is refused, not applied.
- **Questions:** eight intents (LED not on, simulation fails, node voltage, transistor region, frequency response, "what if I change R1" (re-solved at ×0.5 and ×2), power, waveform), at beginner, intermediate or professional wording; numbers are identical at every level. The suggested questions are chosen for the circuit on screen and use its own part and net names. Anything else is refused with the list of what it can answer.
- **Guided calculations:** LED resistor, voltage divider, RC filter, RC timing and NPN switch, with steps, assumptions and the nearest E-series value. History is kept in this browser only.

**Phase 12: advanced analysis** (Simulate → Analysis, `/simulate?lab=analysis&example=<id>|my-build`)
- Every result re-solves the circuit with the existing DC, AC or transient solver: nothing is interpolated or estimated from a formula.
- **Parameter sweep** (linear, logarithmic or a list) with any DC, AC or transient metric, and an overlay of each run's Bode curve.
- **Tolerance:** per-part ± % or absolute bands, uniform or truncated normal; corner runs plus optional seeded samples.
- **Monte Carlo:** seeded and repeatable (same seed and settings give identical numbers), statistics with percentiles (from n ≥ 20), histogram, scatter against each parameter, optional limits with an estimated yield, sample CSV.
- **Sensitivity:** central differences checked at two step sizes; unstable estimates are flagged, not hidden. Ranked bars.
- **Optimise:** exhaustive search of one part over an E6–E96 range to hit a target, minimise or maximise a metric; "best within the searched set" only. Proposals can be sent to Build.
- **Power and thermal:** per-part power from the DC point, supply/consumption balance, use of ratings (resistor power, transistor model ratings), and a lumped ΔT = P·θ estimate from a θ the user enters. No thermal simulation.
- **Limits checked before running:** 10,000 samples, 20,000 solver calls, 20,000 points per transient run, 2,000,000 transient points per job; refusals are stated in words. Jobs run in a Web Worker with progress and Cancel, with an in-page fallback (2 s budget). Configurations can be saved locally or downloaded.

**Phase 13: PCB layout** (Build → PCB tab, `/build?tab=pcb`)
- **Board from the circuit:** sync assigns each part a footprint with an explicit pin → pad map and reports what was added, changed or left unassigned. Re-syncing keeps placement and routing; copper whose net changed is kept dashed for review, never deleted silently.
- **Footprints:** 29 (Phase 14), read from the KiCad official library (pads, drills, pitches cited in `pcb/footprints.ts`): axial and 0603/0805 resistors; disc, radial and chip capacitors; DO-35/DO-41 diodes; 3 and 5 mm LEDs; TO-92; DIP-8/DIP-14; a 2-pin header; a 5.08 mm screw terminal.
- **Editing:** place, move and rotate; 45° routing on top and bottom copper with selectable widths; vias; snapping grid; undo/redo; routing, top, bottom and board views; nets list with highlighting.
- **Live DRC:** unrouted connections, shorts between nets, wrong-net copper, clearance, hole clearance and board-edge checks, each with location, measured value and the rule; clicking one goes to it. Routing refuses to end on another net's copper and says which nets it would short.
- **Exports:** board JSON (validated on import), netlist, BOM CSV, placement CSV, SVG, and **experimental** Gerber RS-274X (copper, mask, silk, edge) and Excellon drill files. Four example boards (LED, divider, RC low-pass, NPN switch) are fully routed and DRC-clean in tests.
- Boards are saved in the browser and in the project file (format v3, optional `pcb`; older files load unchanged).

## Verification

**Phase 14 final (v1.0.0-beta), production build (`next build` + `next start`), headless Chrome 158 via playwright-core**
- Unit and numerical tests: **557 pass, 0 fail** (93 suites; 548 before this session + keyboard wiring 4, damaged-storage guard 4, toolkit typed unit 1); tsc 0 errors; `next build` OK, 46 static pages.
- 1 Learn → Build → Simulate: lesson → Build (lessons now open a matching example) → File → AC sweep in Simulate opens **My Build** (fixed): RC low-pass with R1 = 2 kΩ, −3 dB at **79.6 Hz, −45.0°** (79.577 Hz).
- 2 Sync: divider 9 V 10k/4.7k → 2.878 V in both views; R2 = 10k in the schematic → **4.500 V** in both; back to 4.7k from the breadboard → 2.878 V.
- 3 DC VOUT 2.8776 V, power balance −2.2e-19 W; AC "−3 dB at 159 Hz (−45.0°)"; transient V(VC) 4.966 V at 5τ, 5,001 points in the worker; digital full adder 8-row truth table.
- 4 Analysis: sweep 9/9 solved; Monte Carlo 1000/1000, mean 2.88117 V vs nominal 2.8776 V; Optimise without target disabled with "Enter the target value"; 3.3 V target → R1 = 8.2k (3.27907 V).
- 5 Uno Blink D13 every 500.0 ms emulated (8 edges); uno-serial "Hello, NEXUS"; ESP32 Run disabled, "Source only".
- 6 Assistant: "Why is D1 not turning on?" → I_D 9.371 mA, V_AK 1.908 V; header "Local engineering assistant (deterministic rules)", "not a language model"; Apply "Set R1 to 300 Ω" → Ctrl+Z restores 330 Ω.
- 7 PCB: create board (3 footprints, 3 nets, 3 DRC errors), drag R1, wrong-net trace refused ("would short it to N2"), GND routed (2 segments), DRC 2 errors, undo; export: 7–9 files each EXPERIMENTAL.
- 8 Save → reload keeps R2 2.2k (VOUT 1.623 V); unsaved 3.3k → "Recovered your unsaved work"; corrupted `nexus.*` keys: no crash; after the fix a save keeps `nexus.build.library.damaged`, the Hub shows it with Download raw copy / Delete the old copy… and moves nothing to Trash.
- 9 Versions: save "E2E C v1", rename, restore → name back, "Before restore" kept.
- 10 Export `voltage-divider.nexus.json` (6,602 B, schema nexus.project v3, R2 2200) → import as a separate copy with notice; invalid JSON and version 99 refused in words, nothing changed.
- 11 Files inspected: transient CSV 5,002 lines, V(VC)(1 ms) 3.16060203 V, (5 ms) 4.96631026 V; Bode CSV 252 lines, 158.489 Hz −2.992 dB −44.88°; BOM CSV 7 lines; report Markdown 104 lines (VOUT 1.623 V, R2 737.7 µA) and HTML (6 tables); F_Cu.gbr starts `%TF.GenerationSoftware`, `%FSLAX46Y46*%`, experimental G04 note, ends `M02*`; PTH.drl `M48` with experimental note.
- 12 Layout: 11 routes × 1280/768/390 px: no horizontal overflow, 0 console errors; Build tabs all reachable at 390/768/1024 (fixed); phone menus open/close with Escape and move focus.
- 13 Reduced motion: 0 running animations, headline opacity 1. `--disable-webgl`: hero headline and CTAs render, static NX-01 SVG shown, no uncaught errors (three.js logs its context error first; the nav logo sphere is blank).
- Keyboard: keyboard-only wiring (Tab to R1, Enter, Connections, selects, Connect) → "Wire added: R1.Lead 2 to R2.Lead 2.", VOUT 2.878 → 9.000 V, ⌘Z restores. Dialogs: Shortcuts from File keeps 25/25 Tabs inside and returns to File; PCB sync closes on Escape with focus outside and returns to "Sync from circuit". Toolkit: LED 9 V / 2 V / 20 mA → 350 Ω (E12 390 Ω).
- axe-core 4 (wcag2a, wcag2aa, wcag21a, wcag21aa): 0 violations on /, /workspace, /simulate, /embedded, /projects, /learn/ohms-law, /toolkit, /components/esp32-devkitc-v4; /build: 1 (experimental label-content-name-mismatch, bench-supply readout).
- Not verified: screen readers (VoiceOver/NVDA); Safari and Firefox; real phones; Lighthouse after the last contrast fixes.

**Cycle 4 (Phases 11–13)**
- `node --test 'lib/nexus/__tests__/*.test.ts'`: **534 tests, 534 pass, 0 fail**, 88 suites. New since Cycle 3: assistant (diagnose, explain, recommend, health, provider, suggested questions), analysis (each analysis against closed-form results, seeded repeatability, limits and the run protocol), PCB (footprints, sync, connectivity, DRC faults, edits, examples, and Gerber/Excellon exports read back by the independent reader in `pcb/parse.ts`).
- `tsc --noEmit`: 0 errors. `next build`: **succeeds** (same static pages as Cycle 3; warnings only from builder-managed `originkit-seo.ts` tracing).
- Browser checks (OriginKit preview, 1280 px):
  1. Analysis, voltage divider: a 9-point sweep of R1 solved 9/9; Monte Carlo (1,000 samples, R ±5 %) gave a mean V(VOUT) of 2.881 V against the nominal 2.878 V.
  2. Analysis, RC charging: Monte Carlo (200 transient runs) gave V(VC) final 4.964 V mean against 5 V·(1 − e⁻⁵) = 4.966 V. 1,000 transient runs are refused before running (5,001,000 points > 2,000,000).
  3. Power and thermal, LED circuit: supplied = consumed = 46.854 mW, balance 3.6e-15 W; R1 28.98 mW (11.6 % of 250 mW).
  4. Optimise refuses to run without a target and says why.
  5. PCB: "Create board from this circuit" placed V1, R1, D1 and three nets; DRC listed three unrouted nets. A trace started on the wrong net was refused ("would short it to GND"); a trace routed across another pad was reported by DRC as a short; Undo restored the board. Escape closes the sync dialog.
  6. Assistant: "Why is D1 not turning on?" answered from the DC solution (9.371 mA, V_AK 1.908 V) with lesson links; suggestions list only questions that apply.
  7. Lesson page → "Open the circuit assistant in Build" opens the Assistant tab.
- Fixed during verification: blank number fields were read as 0 (Optimise silently targeted 0 V); missing list keys in sweep results; the analysis layout followed the window instead of its own width (cramped between the side panels); transient examples defaulted to measuring the source instead of the response, and Monte Carlo to a sample count over the limit; Build's recovery notice (and the recovered copy) ran twice under React's development double-run.
- In the OriginKit test browser, analysis jobs fall back to the page, as transient runs do (its `Worker` wrapper drops Turbopack's bootstrap). The worker path itself is the same one verified for transient in Cycle 3.

**Cycle 3 and earlier**

- `node_modules/.bin/tsc --noEmit -p .`: **0 errors**.
- `node --test 'lib/nexus/__tests__/*.test.ts'` (completion pass): **392 tests, 392 pass, 0 fail**, 65 suites, 1.5 s. New: transient run protocol 9, embedded links 8, AC transistors 8, transient transistors 4, reference cases 3; two older tests that used the NPN as an unsupported part now use the 555.
- Cycle 3 checkpoint: **360 tests, 360 pass, 0 fail**: 192 before Cycle 3 plus 168 new: transistors 19, AC 26, transient 23, digital 25, embedded runtime 14, embedded tools 9, project format 9, library 16, templates 17, measurements 10. The two old tests that used the 2N3904 as an unsupported part now use the 555. Use the glob form; Node 24 won't take the folder form.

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

- `next build` (completion pass): **succeeds**, 46 static pages; the solver worker is emitted as its own chunk. Warnings only from builder-managed `originkit-seo.ts` file tracing.
- `next build` (Cycle 3): **succeeds**, 46 static pages (adds `/embedded`). Cycle 2: **succeeds**. 39 static pages: 8 site pages, 21 component pages and 10 lesson pages.
  - Warnings come only from builder-managed files (`originkit-seo.ts` file tracing).
- **Numerical reference cases** (`reference-cases.test.ts`, on the same example circuits Simulate opens; the transient through the worker handler):

  | Case | Reference | NEXUS | Error | Tolerance |
  |---|---|---|---|---|
  | RC low-pass 1 kΩ/1 µF, f_c | 159.154943 Hz | 159.154943 Hz | 0 | — |
  | \|H(f_c)\| | −3.0103000 dB | −3.0103000 dB | 4.4e-16 dB | 1e-9 rel |
  | ∠H(f_c) | −45° | −45.0000000° | 0 | 1e-9 rel |
  | −3 dB marker from the 50/decade sweep | 159.154943 Hz | 159.1550 Hz | 2.7e-7 rel | 1e-3 rel |
  | RC charge 5 V, τ = 1 ms: V_C(1 ms) | 3.1606028 V | 3.1606020 V | 2.4e-7 rel | 1e-5 rel |
  | V_C(5 ms) | 4.9663103 V | 4.9663103 V | 1.5e-9 rel | 1e-5 rel |
  | Series RLC 10 mH/1 µF, f_0 | 1591.5494 Hz | 1591.5505 Hz (parabolic peak on 100/decade) | 6.4e-7 rel | 1e-4 rel |
  | \|H(f_0)\|, ∠H(f_0) | 0 dB, 0° | −9.6e-16 dB, 0° | — | 1e-9 |

  Transistors (`sim-ac-transistors`, `sim-tran-transistors`):
  - NMOS common-source gain matches the closed-form square law to 1e-6 (g_m, g_ds checked).
  - NMOS and NPN/PNP AC gains match the slope of two DC solves at ±1 mV to 2e-3.
  - The NPN gain is within 1e-2 of the textbook hybrid-π formula.
  - With no reactive parts the response is flat from 1 Hz to 100 MHz.
  - A coupling capacitor gives its 1/(2πRC) corner to 1e-3.
  - Transient: steady state equals the DC point to 1e-6 V. A 1 mV sine is amplified by the AC gain to 2e-3. A MOSFET switch's on-state matches the triode closed form to 1e-6, and the RC charge after turn-off matches to 1e-4. A pulse train through the NPN LED switch converges at every edge.
  - Digital truth tables and firmware timing are covered by the existing exact tests (Digital 25, Embedded 23).
- **Browser end-to-end (completion pass, Playwright on the dev preview):**
  1. Build: opened the RC low-pass and changed R1 to 2 kΩ in the inspector; the autosave holds it.
  2. Simulate, My Build: AC −3 dB marker at **79.6 Hz, −45.0°** (2 kΩ/1 µF: 79.577 Hz), after the default-sweep fix above. DC panel ran (0 V: the example's V1 is 0 V DC).
  3. Transient, My Build: a 0→5 V step on V1 ran in the worker (5,001 points, 9.3 ms).
  4. Downloaded **scope CSV** (5,002 lines): VOUT(2 ms) = 3.1606026 V, VOUT(4 ms) = 4.3233235 V (exact 3.1606028 V and 4.3233236 V for τ = 2 ms).
  5. Downloaded **Bode CSV** (82 lines): −3.0024 dB and −44.95° at 79.43 Hz.
  6. Saved in Build; after a reload R1 is still 2 kΩ. The project appears in the hub.
  7. Downloaded the **engineering report** (Markdown 3.8 kB, HTML 8.7 kB with 6 tables): parts list with R1 2 kΩ, netlist, a freshly computed DC point, assumptions and firmware sections.
  8. **Versions:** saved "E2E before rename", renamed the project, restored the version: the name came back and an automatic "Before restore" copy was kept.
  9. **Export/import:** the exported `.nexus.json` (schema nexus.project v3, R1 = 2000 Ω) imported as a separate copy, with a notice that the id already existed.
  10. **Embedded:** `/embedded?example=uno-serial` ran and printed "Hello, NEXUS". An invalid example showed its warning. The Arduino blink template → Open in Embedded seeded from the project, and a `sketch.ino` edit was saved into the hub project and kept after a reload. Choosing ESP32 disabled Run and showed "Source only".
  11. **Worker:** a 200,000-step run reported 15 progress updates, the page kept rendering frames, and it finished in 93 ms in the worker. Cancel right after Run stopped at 25 % and kept the previous trace. In the OriginKit test browser (whose `Worker` wrapper drops the bootstrap hash) the run fell back to the page and completed.
  12. **Layouts:** `/`, `/simulate` (transient, AC), `/embedded`, `/projects` and `/build` at 768 px and 390 px have no horizontal overflow and no console errors. Desktop was used for steps 1–11.
  13. **Reduced motion:** the homepage's 7 infinite CSS animations go to 0 and the hero headline stays fully visible. Canvas loop pausing was not confirmed by this check (the generator scope's canvas didn't change over 1 s even without reduced motion in headless Chrome).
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

- **Transistors have no capacitances.** AC uses the low-frequency hybrid-π conductances at the DC point, so a stage's gain never rolls off by itself. Transient is quasi-static: no storage time, Miller plateau or switching delay beyond the circuit's own R, C and L. The models also leave out leakage, series resistance, breakdown, temperature and body effect. Verified analytically, by finite differences and self-consistency (DC = transient steady state, AC gain = transient small-signal gain), and since Phase 14 M2a against ngspice-45.2 for DC operating points, AC and transient of the reference circuits (`docs/VALIDATION.md`).
- **Design-only parts.** 555, 74HC00, Arduino Uno and ESP32 can be placed in Build but have no circuit model. Firmware runs in `/embedded`, not inside a Build circuit, and there is no analog↔digital or MCU↔circuit coupling.
- **Transient:** fixed step on the output grid (no error-based step control). Backward Euler visibly damps oscillating circuits. Runs happen in a Web Worker with progress and Cancel; Cancel discards the run (no partial trace on Cancel; a partial trace only when the compute budget is reached). An ideal switch interrupting an inductor reports a ~1e10 V spike with a warning.
- **AC:** one singular frequency fails the whole sweep. Diodes have no capacitance. Single-input helpers need exactly one AC source.
- **Digital:** examples only (no gate editor yet); no setup or hold timing.
- **Embedded:** Uno only, with no in-browser compiler (import .hex built elsewhere). Bundled firmware is hand-assembled; the `.ino` is reference source. ESP32 and Pico are source only. Firmware in the hub is saved from `/embedded` only when opened with `?project=`.
- **Projects:** local to this browser; no cloud or collaboration. The report shows stale saved results as flagged without their values.
- The homepage RC analyser remains a closed-form model.
- **Diode and LED models** are Shockley fits through one datasheet point (no series resistance, breakdown or temperature); they are validated against a numerical reference, not against SPICE output.
- **Schematic routing:** connections made on the breadboard appear in the schematic as dashed unrouted links; there is no auto-router.
- **Canvas accessibility:** breadboard and schematic parts and wires are focusable, labelled buttons with keyboard moves; keyboard users connect pins with the inspector's Connections form (a straight schematic wire); drawing a wire *path* still needs a pointer. **The PCB canvas has no keyboard path** (footprints are selected, moved and routed with a pointer). No skip link from the toolbar to the canvas. Not tested with screen readers.
- Projects live only in this browser (no accounts or cloud).
- **Assistant:** fixed rules and eight question types; it explains what the models predict, not what a bench circuit does (wiring mistakes outside the model, dead parts). No language model is connected.
- **Advanced analysis:** parameters vary independently (no correlation between parts); sensitivity is numerical; optimisation searches one part over one series exhaustively (no multi-variable optimiser in the UI); temperatures are a lumped estimate from a user-entered θ. Analysis runs don't yet appear in the engineering report.
- **PCB:** two layers, through-hole and chip parts only, 29 footprints (only the generic P-MOSFET, ideal current sources and the Uno/ESP32 development boards have no verified footprint; they are listed as unassigned); no auto-router, copper pours, differential pairs or impedance control. **Gerber and Excellon output is experimental:** read back by NEXUS's own reader and, for the six example boards, by the independent tracespace parser (147/147 checks, Phase 14 M3); not by a fabricator's DFM check.
- The Cycle 1 series-loop preview on the homepage still models LEDs as fixed voltage drops.
- **Component data** was written from datasheet knowledge without fetching each datasheet in this cycle. Every part has `verify` items to check before relying on edge values. DHT11, HC-SR04 and SG90 have no published absolute maximum ratings, and the pages say so.
- **Lesson facts written from memory**, not yet checked against sources: the 1N4007 rating, 74HCT V_IH, the 2N7000 V_GS(th) range, the 2N3904 hFE range, and LED V_f ranges (labelled typical).
- **Narrow lab column:** with both side panels open at 1280–1440 px, lesson lab figures render small (about 9 px text). Collapsing the properties panel (`]`) fixes it.
- **Small pinout labels:** on 390 px phones the ESP32 and Pico drawings have very small labels; the pin table underneath carries the same detail.
- **Not fully checked:** reduced motion and the no-WebGL fallback are browser-checked (Phase 14); canvas loop pausing and the motion gate are code-reviewed only. Without WebGL the nav logo sphere is blank and three.js logs a context error before the hero's fallback. Some DSP and comms demos (sampling, PM, ASK, BPSK) were checked by their numbers, not by eye.
- **Lint:** the project has no ESLint configuration, so no lint step was run.
- **Detail routes in the builder:** `capture_preview` and the builder's page list don't cover `/learn/<slug>` and `/components/<id>`.
- **Toolkit unit switching:** changing a unit keeps the typed number (4.7 kΩ → 4.7 Ω) rather than converting the value.

## Outstanding work and readiness

- **Phase 14+ (not started):** transistor junction and gate capacitances (charge storage); adaptive step control; a gate-level editor and mixed-signal coupling; Uno firmware connected to Build circuits (GPIO driving the DC/transient engine); RP2040 via rp2040js with UF2 import.
- **Cycle 4 follow-ups:** check the Gerber/Excellon output in an external viewer (e.g. KiCad's GerbView or tracespace); footprints for the remaining parts; analysis results in the engineering report; correlated tolerances.
- **Polish:** dragging scope cursors; transistor AC/transient examples in the Simulate pickers (they run from My Build today); showing saved result values in the report; schematic auto-routing of breadboard links.
- **Data:** verify the flagged component fields against manufacturer datasheets.
