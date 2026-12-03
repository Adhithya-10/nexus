# NEXUS — engineering notes

NEXUS is an electronics engineering workspace built around **Learn · Build · Simulate**. This file records the architecture, what is complete, how it was verified, and what remains. Last updated: Development Cycle 1 (Phases 2–4).

## Resume point (Phases 5–7 verification)

Implementation is committed (81c6860, 12bcff7, 60d76b9). Verification checklist; tick as done, resume at the first unticked item:

- [x] 1. Regression suite + tsc (192/192, 0 errors)
- [x] 2. Solver accuracy, diode/LED Newton, floating node, unsupported parts (scripted)
- [x] 3. Browser E2E: 10 V + 1 kΩ + 1 kΩ divider → 5 V, view switch, edit R, save/reload
- [x] 4. Desktop + 390 px layout pass on /build, fixes (toolbar overlap, exclusive phone panels)
- [ ] 5. `next build`
- [ ] 6. NEXUS.md final update, commit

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
  build/netlist.ts         ERC, BOM, project import/export, reference circuits
  __tests__/               Node built-in test runner
components/originkit/ui/
  shell/                   AppShell (top bar, mode switch, breadcrumbs, ⌘K search, settings, collapsible sidebar,
                           properties panel via portal, phone drawer and bottom sheet), shared controls, store hooks
  instruments/             Oscilloscope, FunctionGenerator, SpectrumView, TraceStack, Constellation, and the labs
  parts/                   schematic symbols (with pin coordinates for the future schematic editor), pinout views
  learn-app/               lesson view and the ten interactive labs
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

## Verification

- `node_modules/.bin/tsc --noEmit -p .`: **0 errors**.
- `node --test 'lib/nexus/__tests__/*.test.ts'`: **138 tests, 138 pass, 0 fail**. Use the glob form; Node 24 won't take the folder form.

  | Area | Tests | What they cover |
  |---|---|---|
  | Toolkit | 52 | Every calculator against analytical values, error cases, every preset |
  | Components | 24 | Registry coverage, rating conditions, DIP pin counts, ESP32 cross-check, `validateCircuit` |
  | Learn | 24 | Quiz integrity, logic truth tables, BJT/MOSFET regions, Kirchhoff hand solution |
  | Signal | 29 | Waveform amplitude and frequency, RMS, duty, phase, aliasing, SQNR, FFT bin and amplitude scaling, Parseval, MA/FIR responses, AM sidebands, FM Carson, PSK mapping |
  | Build and shared | 9 | ERC, BOM, project I/O, storage fallback, units parsing, search |

- `next build`: **succeeds**. 39 static pages: 8 site pages, 21 component pages and 10 lesson pages.
  - Warnings come only from builder-managed files (`originkit-seo.ts` file tracing).
- Browser checks at 1280 px and 390 px:
  - Homepage nav and Enter Workspace → `/workspace`.
  - ⌘K search → `/simulate?lab=comms&demo=qpsk`.
  - Netlist ERC flags the supply short.
  - Settings persist across a reload.
  - No console errors.
  - The builders also checked lessons, component pages, calculators and instruments at both widths.

## Known limitations

- **No circuit simulation engine.** The oscilloscope shows generated signals only, and the homepage RC analyser is a closed-form model. MNA/SPICE is in development.
- **Build:** no breadboard or schematic editor, no saving of user projects, no PCB. The series-loop preview models LEDs as fixed voltage drops.
- **Component data** was written from datasheet knowledge without fetching each datasheet in this cycle. Every part has `verify` items to check before relying on edge values. DHT11, HC-SR04 and SG90 have no published absolute maximum ratings, and the pages say so.
- **Lesson facts written from memory**, not yet checked against sources: the 1N4007 rating, 74HCT V_IH, the 2N7000 V_GS(th) range, the 2N3904 hFE range, and LED V_f ranges (labelled typical).
- **Narrow lab column:** with both side panels open at 1280–1440 px, lesson lab figures render small (about 9 px text). Collapsing the properties panel (`]`) fixes it.
- **Small pinout labels:** on 390 px phones the ESP32 and Pico drawings have very small labels; the pin table underneath carries the same detail.
- **Not visually checked:** reduced-motion and motion-gate pausing (code-reviewed only). Some DSP and comms demos (sampling, PM, ASK, BPSK) were checked by their numbers, not by eye.
- **Lint:** the project has no ESLint configuration, so no lint step was run.
- **Detail routes in the builder:** `capture_preview` and the builder's page list don't cover `/learn/<slug>` and `/components/<id>`.
- **Toolkit unit switching:** changing a unit keeps the typed number (4.7 kΩ → 4.7 Ω) rather than converting the value.

## Outstanding work and readiness

- **Phase 5 (Build editors).** Ready to start: netlist model, terminal ids, symbol pin coordinates, ERC/BOM and project I/O exist.
  - Next: a schematic canvas over `Circuit`, wire routing, a breadboard view, and local project saving with the versioned project schema.
- **Phase 6 (circuit simulation).** `solveLinear` and the instrument APIs (`SignalSource`, `SampledSignal` with `origin: "circuit-simulation"`) are the integration points.
  - Next: MNA for DC operating point, then transient (companion models) and AC sweep, validated against analytical cases and SPICE.
- **Phase 7 (embedded / advanced).** `Project.sources`/`target` and board terminal data (GPIO functions, strapping pins) are in place.
  - MCU emulation and code editing are not started.
- **Data:** verify the flagged component fields against manufacturer datasheets; add parts for the Project Hub's other hardware (flame sensor, LCD, buzzer).
