# Changelog

## NEXUS v1.0.0-beta — 2026-12-04

The first beta of the NEXUS electronics workspace: Learn, Build and Simulate in the browser, on one circuit model, with no accounts or server. Tagged locally as `v1.0.0-beta`; not deployed. Full notes: [docs/RELEASE-NOTES-1.0.0-beta.md](docs/RELEASE-NOTES-1.0.0-beta.md).

### Included

- **Learn:** 10 interactive lessons with labs, worked examples and quizzes; progress kept in the browser. Each lesson opens a matching example circuit in Build.
- **Component Explorer:** 21 parts with specifications, pinouts and flagged fields to verify against datasheets.
- **Build:** breadboard and schematic editors on one model, DC solver (Newton for diodes, LEDs, BJTs and MOSFETs), electrical rule check, BOM, SPICE netlist, local engineering assistant (deterministic rules, not a language model), two-layer PCB layout with DRC and experimental Gerber/Excellon export, 29 verified footprints.
- **Simulate:** AC (Bode), transient in a Web Worker with progress and Cancel, digital logic, signals, DSP and communications labs, and Advanced analysis (sweeps, Monte Carlo, sensitivity, single-part optimisation, power and thermal).
- **Embedded:** Arduino Uno (ATmega328P via avr8js) running bundled or imported `.hex` firmware; ESP32 and Pico as source only.
- **Project Hub:** project file format v3 with migration from v1/v2, saved versions (snapshots), Trash, import/export, engineering report (Markdown/HTML), size limits.
- **Engineering Toolkit:** 27 calculators with formulas and working.

### Phase 14 (release readiness)

- External validation: DC, AC and transient of the reference circuits against ngspice-45.2 (including the BJT and MOSFET models); Gerber/Excellon output of six example boards parsed by tracespace, 147/147 checks.
- Performance: pages load their code on demand (Home 662 → 267 kB gzipped JS); Lighthouse measured on the production build (see the release notes).
- Accessibility: keyboard wiring from the inspector's **Connections** form; modal dialogs keep focus inside, close with Escape and return focus to their opener; menus return focus to their button; the phone navigation drawer moves focus in and out; Build's view tabs stay reachable at tablet width; the code editor says how to leave it; axe-core (WCAG 2.1 A/AA rules) reports no violations on eight of nine key pages; on Build, one finding from axe's experimental label-in-name rule remains on the bench-supply part (its drawn live readout is not part of its name).
- Version module (`lib/nexus/version.ts`) shown in the workspace's About panel.

### Fixed in the final acceptance pass

- **Data loss:** saving in Build over a damaged saved-projects store replaced it, and the Project Hub then moved projects to Trash with a wrong message. Unreadable stored data is now always kept under `<key>.damaged` before anything is written over it; the Hub lists it for download and no longer trashes projects because of it.
- The Toolkit scaled a unit typed into a field a second time by the unit selector ("20 mA" with mA selected gave 20 µA; "10 kΩ" with kΩ gave 10 MΩ).
- Build → "AC sweep / Transient in Simulate" opened an example instead of the user's circuit.
- `/build?example=…` stayed in the address bar, so a reload replaced saved work on screen with a fresh example; an unknown example id was ignored silently; an unreadable recovery copy was dropped without a word.

### Known limitations

See README.md → Known limitations. In short: transistor models have no capacitances; fixed-step transient; design-only 555/74HC00/Uno/ESP32 in Build; Uno-only emulation without an in-browser compiler; projects live in one browser; Gerber output is experimental and not validated for manufacturing; PCB editing needs a pointer; accessibility is not certified.

### Tests

557 unit and numerical tests (93 suites) (`node --test 'lib/nexus/__tests__/*.test.ts'`), TypeScript clean, `next build` succeeds.
