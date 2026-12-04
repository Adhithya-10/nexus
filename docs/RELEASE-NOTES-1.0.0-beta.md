# NEXUS v1.0.0-beta — release notes

**Date:** 2026-12-04 · **Status:** beta, tagged locally (`v1.0.0-beta`), not deployed · **Project format:** v3 (reads v1–v3)

NEXUS is an electronics workspace that runs in the browser: lessons, a part library, breadboard and schematic editing, DC/AC/transient/digital simulation, advanced analysis, a two-layer PCB editor and Arduino Uno emulation, all on one circuit model and stored in the visitor's browser. What's included is in [CHANGELOG.md](../CHANGELOG.md). How to use it is in [USER-GUIDE.md](USER-GUIDE.md).

## What "beta" means here

- The engineering numbers are checked: by closed-form tests, by external references (ngspice and tracespace) and in a real browser on the production build. The models are simplified, and their limits are listed below and in the README.
- Gerber and Excellon export is **experimental**. An independent parser reads it correctly, but it has not been through a fabricator's DFM check. Don't send boards to manufacture without checking them in your own CAM or viewer.
- The local engineering assistant is a fixed set of deterministic rules over the solved circuit. It is **not** a language model, and "NEXUS AI" is still planned.
- Accessibility has been improved and tested, but this release makes **no claim of compliance**.

## Verification summary

**Automated tests:** `node --test 'lib/nexus/__tests__/*.test.ts'`. Every calculator, solver, model, file format, PCB export and storage path is tested against analytical or reference values. The result: **557 tests passed and 0 failed**. TypeScript reports 0 errors and `next build` succeeds (46 static pages).

**External SPICE comparison** against ngspice-45.2, run through EEcircuit-engine (WebAssembly) with identical model cards. Details are in [VALIDATION.md](VALIDATION.md).

| Analysis | Circuits / models | Largest relative difference |
|---|---|---|
| Linear DC | Voltage divider | 1.5e-16 |
| Diode / LED DC | 1N4148, 1N4007, red LED (Shockley + R_S) | 3.4e-7 |
| BJT DC | 2N3904 saturated LED switch, forward-active CE bias (transport Ebers–Moll + Early) | 3.3e-7 |
| MOSFET DC | 2N7000 saturation and triode (level-1 square law) | 7.4e-13 |
| AC, passive | RC low-pass, series RLC | 6.4e-14 |
| AC, BJT small signal | CE amplifier, 10 Hz–10 kHz | 9.9e-8 (dB) |
| Transient | RC charging; RLC underdamped step | 1.2e-7; 1.1e-4 (fixed vs adaptive step) |

**Independent PCB check:** the Gerber and Excellon files of 6 example boards were parsed and plotted by tracespace's gerber-parser and plotter. All **147/147** checks passed: pad positions and sizes, drill hits and sizes, trace widths, the outline, and the layer count. There are 29 footprints, with pad data copied from the KiCad official library.

**Lighthouse 13.7** on the production build (`next start`), one run per page. Scores are mobile / desktop:

| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| / | 83 / 91 | 100 / 100 | 100 | 100 |
| /workspace | 94 / 99 | 100 / 100 | 100 | 100 |
| /build | 82 / 99 | 100 / 100 | 100 | 100 |
| /simulate | 89 / 99 | 100 / 100 | 100 | 100 |
| /projects | 88 / 99 | 100 / 100 | 100 | 100 |
| /learn | 93 / 99 | 100 / 96 | 100 | 100 |
| /learn/ohms-law | 100 / 100 | 100 / 96 | 100 | 100 |
| /toolkit | 91 / 99 | 100 / 96 | 100 | 100 |
| /components | 91 / 99 | 100 / 100 | 100 | 100 |
| /embedded | 88 / 99 | 96 / 97 | 100 | 100 |

The contrast issues behind the 96–97 accessibility scores were fixed after this run, and the pages weren't measured again. Gzipped JavaScript: Home 267 kB (it was 662 kB before code was split per page) and Build 493 kB.

**Browser acceptance** was run on the production build in headless Chrome through Playwright:
- Learn → Build → Simulate.
- Breadboard ↔ schematic sync.
- DC, AC, transient and digital simulation.
- Sweep, Monte Carlo and optimise.
- Uno Blink at 500 ms intervals and serial output.
- The assistant's diagnosis and an undoable correction.
- PCB: create, move, route, a refused short, DRC and export.
- Save and recovery, versions, and import/export, including invalid and future-version files.
- CSV, BOM, report and Gerber downloads, with their contents checked.
- 11 routes at 1280, 768 and 390 px.
- Reduced motion, and no WebGL.

Every workflow passed after the fixes listed in the changelog. Details are in NEXUS.md → Verification.

## Accessibility findings

- An axe-core scan (WCAG 2.1 A/AA rules) of `/`, `/workspace`, `/build`, `/simulate`, `/embedded`, `/projects`, `/learn/ohms-law`, `/toolkit` and a component page found **no violations on eight of them**. On `/build`, one finding remains from axe's experimental label-in-name rule. The bench-supply part's drawn live readout (5.000 V CV · DC SUPPLY) is not in its accessible name, "V1 dc voltage source 5V", and the same numbers are in the Results tab as text. Automated scans catch only part of the real problems.
- **Keyboard:**
  - Build's parts and wires can be focused, moved, rotated and deleted.
  - Pins are connected with the inspector's **Connections** form.
  - Dialogs keep focus inside, close with Escape and return focus to their opener.
  - Menus return focus to their button.
  - The code editor says how to leave it (Escape, then Tab).
- **Known gaps:**
  - The PCB canvas can't be used from the keyboard. Placing, moving and routing need a pointer.
  - Drawing a wire *path* needs a pointer.
  - Plots are drawings. Their numbers are available as text.
  - Build has no skip link to the canvas.
  - Nothing has been tested with screen readers or with disabled users.

## Known limitations

These are listed in full in README → Known limitations. The main ones:
- Transistors and diodes have no capacitances.
- Transient analysis uses a fixed step.
- The 555, 74HC00, Uno and ESP32 can be placed in Build but are design-only there.
- Only the Uno is emulated, and there's no in-browser compiler.
- Projects live in one browser, with no cloud storage or collaboration.
- The PCB editor has two layers and no auto-router or pours.
- Component and lesson data were written from datasheet knowledge and have flagged fields to verify.

## Data safety

- Every stored item is versioned and checked when it's read.
- Data that can't be read is never overwritten silently. It is kept under `<key>.damaged`, and the Project Hub offers a download.
- Project files from a newer NEXUS are refused, and nothing is changed.
- Imports are size-limited: 8 MB, 400 parts, 2,000 wires and 2,000 nodes.
- Deleted projects stay in Trash for 30 days.
- Users should export important projects as `.nexus.json` files, because clearing site data deletes them.

## Deployment

See README → Deployment. The steps are `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm start`, on any Node 20+ Next.js host. No environment variables, database or keys are needed. This release has not been deployed or pushed.

## Licensing considerations

- Runtime dependencies are MIT.
- The builder-installed `agentation` (the preview's Annotate overlay) is PolyForm Shield 1.0.0.
- The KiCad-derived footprint data is CC-BY-SA 4.0, so attribute it when you redistribute it.
- NEXUS itself has no licence file yet.

Details are in README → Licensing. This isn't legal advice; check the terms before a public release.
