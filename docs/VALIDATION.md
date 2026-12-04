# NEXUS numerical validation

This file records how NEXUS's solvers were checked against an independent simulator. It is an engineering record, not a
certification: agreement on these circuits does not make NEXUS SPICE-equivalent in general. NEXUS has far fewer device
models and model parameters than a production SPICE, and the limits listed under "Model differences" apply.

## External reference: ngspice

- **Reference simulator:** ngspice-45.2 (build of 24 Oct 2026), run through **EEcircuit-engine 1.9.0** (ngspice compiled
  to WebAssembly, MIT licence) under Node 24. It is installed in a scratch folder outside the project and is not a
  NEXUS dependency.
- **Harness:** `tools/validation/ngspice-compare.ts`. Each case builds a NEXUS circuit (the same templates the app opens,
  or a small circuit built in code), exports it with NEXUS's own SPICE exporter (`lib/nexus/sim/spice.ts`), replaces
  `.op` with the analysis being compared, runs ngspice, and compares with NEXUS's DC, AC or transient result at the
  same points. Each run gets a unique title and the harness refuses ngspice output whose title doesn't match (ngspice
  keeps the previous plot when it rejects a netlist; an early run of the harness was caught reading stale data this way).
- **ngspice options:** `.options reltol=1e-6 vntol=1e-9 abstol=1e-15 gmin=1e-12`. Transient: `.tran 1u <tstop> 0 1u`
  (maximum step equal to NEXUS's fixed step), trapezoidal (ngspice default).
- **Stimulus equivalence:** the transient source is a 0 → 5 V ramp of 1 ns at t = 0 on both sides (NEXUS `step` with
  `tRise = 1e-9`; ngspice `PULSE(0 5 0 1n 1n 10 20)`), from a DC operating point at 0 V. AC: `AC 1` on the driving source.
- **Frozen in the regression suite:** `lib/nexus/__tests__/ngspice-reference.test.ts` (13 tests) holds the ngspice
  numbers below with documented tolerances, so the suite catches any solver change that moves away from them without
  needing ngspice installed.

To re-run:

```sh
mkdir -p /tmp/ngs && cd /tmp/ngs && npm init -y && npm install eecircuit-engine@1.9.0
cd <nexus> && node tools/validation/ngspice-compare.ts /tmp/ngs/node_modules/eecircuit-engine/dist/eecircuit-engine.mjs out.json
```

### Component-model assumptions (identical on both sides)

| NEXUS part | Exported as | Parameters |
|---|---|---|
| Resistor, capacitor, inductor, V and I sources | R, C, L, V, I | values in SI; ideal |
| Closed switch | 0 V source | ideal 0 Ω |
| 1N4148 / 1N4007 / LEDs | `D(IS N RS)` | Shockley fit through one datasheet point plus series resistance; no capacitance, breakdown or temperature |
| 2N3904 / 2N3906 | `NPN/PNP(IS BF BR VAF)` | Gummel–Poon with only these four parameters is the transport Ebers–Moll model with forward Early effect, which is what NEXUS implements |
| 2N7000 / P-MOSFET | `NMOS/PMOS(LEVEL=1 VTO KP LAMBDA)`, `L = W = 100 µm`, bulk tied to source | level-1 square law; with L = W, KP is the device β |

### Results

Node names such as N1 are the net names NEXUS gave the circuit (they appear the same in the exported netlist). Rows
whose node is held by an ideal source (exactly equal on both sides) are omitted. "Closed form" is given where an exact
analytic answer exists.

Reference: ngspice-45.2 via eecircuit-engine (WebAssembly), .options reltol=1e-6 vntol=1e-9 abstol=1e-15 gmin=1e-12
| Case | Quantity | ngspice | NEXUS | Abs. error | Rel. error | Closed form |
|---|---|---|---|---|---|---|
| Voltage divider (template) | V(VOUT) | 2.8775510 V | 2.8775510 V | 4.44e-16 | 1.54e-16 |  |
| 1N4148, 5 V through 1 kΩ | V(N1) | 0.65322824 V | 0.65322846 V | 2.18e-7 | 3.34e-7 |  |
| 1N4007, 12 V through 220 Ω | V(N1) | 0.74067347 V | 0.74067372 V | 2.50e-7 | 3.37e-7 |  |
| Red LED + 330 Ω (template) | V(N1) | 1.9076352 V | 1.9076359 V | 6.12e-7 | 3.21e-7 |  |
| NPN LED switch, saturated (template) | V(N1) | 1.9973753 V | 1.9973759 V | 6.38e-7 | 3.19e-7 |  |
| NPN LED switch, saturated (template) | V(N2) | 0.092623126 V | 0.092623154 V | 2.75e-8 | 2.97e-7 |  |
| NPN LED switch, saturated (template) | V(N3) | 0.72444526 V | 0.72444550 V | 2.41e-7 | 3.32e-7 |  |
| NPN LED switch, saturated (template) | Q1 I_C | 0.0090988628 A | 0.0090988609 A | 1.93e-9 | 2.12e-7 |  |
| NPN LED switch, saturated (template) | Q1 I_B | 4.203110e-4 A | 4.203110e-4 A | 2.65e-11 | 6.30e-8 |  |
| 2N3904 common-emitter bias (forward-active) | V(N1) | 1.9969229 V | 1.9969229 V | 1.88e-8 | 9.44e-9 |  |
| 2N3904 common-emitter bias (forward-active) | V(N2) | 5.9129622 V | 5.9129632 V | 9.96e-7 | 1.68e-7 |  |
| 2N3904 common-emitter bias (forward-active) | V(N3) | 1.3065880 V | 1.3065878 V | 2.11e-7 | 1.61e-7 |  |
| 2N3904 common-emitter bias (forward-active) | Q1 I_C | 0.0027668353 A | 0.0027668349 A | 4.47e-10 | 1.61e-7 |  |
| 2N3904 common-emitter bias (forward-active) | Q1 I_B | 1.313914e-5 A | 1.313914e-5 A | 2.29e-12 | 1.74e-7 |  |
| 2N7000, V_GS 2.6 V, R_D 330 Ω (saturation) | V(N1) | 5.6422569 V | 5.6422569 V | 3.17e-12 | 5.62e-13 |  |
| 2N7000, V_GS 2.6 V, R_D 330 Ω (saturation) | Q1 I_D | 0.013205282 A | 0.013205282 A | 9.60e-15 | 7.27e-13 |  |
| 2N7000, V_GS 5 V, R_D 1 kΩ (triode) | V(N1) | 0.034557625 V | 0.034557625 V | 2.56e-14 | 7.41e-13 |  |
| 2N7000, V_GS 5 V, R_D 1 kΩ (triode) | Q1 I_D | 0.0099654424 A | 0.0099654424 A | 2.43e-17 | 2.44e-15 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | |A_v| at 10 Hz | 22.448060 dB | 22.448060 dB | 8.62e-8 | 3.84e-9 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | ∠A_v at 10 Hz | -100.74535 ° | -100.74535 ° | 1.62e-6 | 1.61e-8 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | |A_v| at 100 Hz | 40.876817 dB | 40.876815 dB | 1.14e-6 | 2.80e-8 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | ∠A_v at 100 Hz | -121.23887 ° | -121.23888 ° | 1.20e-5 | 9.91e-8 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | |A_v| at 1000 Hz | 46.654010 dB | 46.654006 dB | 4.12e-6 | 8.84e-8 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | ∠A_v at 1000 Hz | -170.42415 ° | -170.42415 ° | 4.55e-6 | 2.67e-8 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | |A_v| at 10000 Hz | 46.776635 dB | 46.776630 dB | 4.24e-6 | 9.07e-8 |  |
| 2N3904 common-emitter amplifier (AC, small signal) | ∠A_v at 10000 Hz | -179.03326 ° | -179.03327 ° | 4.68e-7 | 2.61e-9 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | |H| at 10.0000 Hz | -0.017111504 dB | -0.017111504 dB | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | ∠H at 10.0000 Hz | -3.5952738 ° | -3.5952738 ° | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | |H| at 100.000 Hz | -1.4450701 dB | -1.4450701 dB | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | ∠H at 100.000 Hz | -32.141908 ° | -32.141908 ° | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | |H| at 158.489 Hz | -2.9921368 dB | -2.9921368 dB | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | ∠H at 158.489 Hz | -44.879937 ° | -44.879937 ° | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | |H| at 1000.00 Hz | -16.072235 dB | -16.072235 dB | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | ∠H at 1000.00 Hz | -80.956939 ° | -80.956939 ° | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | |H| at 10000.0 Hz | -35.964697 dB | -35.964697 dB | 0.00e+0 | 0.00e+0 |  |
| RC low-pass 1 kΩ / 1 µF (AC) | ∠H at 10000.0 Hz | -89.088186 ° | -89.088186 ° | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | |H| at 100.000 Hz | -44.002217 dB | -44.002217 dB | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | ∠H at 100.000 Hz | 89.638578 ° | 89.638578 ° | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | |H| at 1000.00 Hz | -19.721166 dB | -19.721166 dB | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | ∠H at 1000.00 Hz | 84.072942 ° | 84.072942 ° | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | |H| at 1584.89 Hz | -0.030406233 dB | -0.030406233 dB | 1.93e-15 | 6.36e-14 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | ∠H at 1584.89 Hz | 4.7913553 ° | 4.7913553 ° | 5.15e-14 | 1.08e-14 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | |H| at 3019.95 Hz | -22.760516 dB | -22.760516 dB | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | ∠H at 3019.95 Hz | -85.826687 ° | -85.826687 ° | 0.00e+0 | 0.00e+0 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | |H| at 30199.5 Hz | -45.539561 dB | -45.539561 dB | 7.82e-14 | 1.72e-15 |  |
| Series RLC 10 mH / 1 µF / 10 Ω (AC) | ∠H at 30199.5 Hz | -89.697206 ° | -89.697206 ° | 4.69e-13 | 5.23e-15 |  |
| RC charging 5 V, τ = 1 ms | V(VC) at 0.5000 ms | 1.9673451 V | 1.9673453 V | 2.29e-7 | 1.16e-7 | 1.9673452 (ngspice 9.9e-8, NEXUS 1.3e-7) |
| RC charging 5 V, τ = 1 ms | V(VC) at 1.000 ms | 3.1606019 V | 3.1606020 V | 1.38e-7 | 4.36e-8 | 3.1606019 (ngspice 1.7e-8, NEXUS 1.5e-7) |
| RC charging 5 V, τ = 1 ms | V(VC) at 2.000 ms | 4.3233233 V | 4.3233234 V | 4.82e-8 | 1.11e-8 | 4.3233232 (ngspice 6.2e-8, NEXUS 1.1e-7) |
| RC charging 5 V, τ = 1 ms | V(VC) at 5.000 ms | 4.9663103 V | 4.9663103 V | 4.75e-9 | 9.57e-10 | 4.9663102 (ngspice 1.4e-8, NEXUS 9.3e-9) |
| Series RLC step 10 Ω / 10 mH / 1 µF | V(VC) at 0.1000 ms | 2.2250106 V | 2.2251235 V | 1.13e-4 | 5.08e-5 | 2.2250214 (ngspice 1.1e-5, NEXUS 1.0e-4) |
| Series RLC step 10 Ω / 10 mH / 1 µF | V(VC) at 0.3150 ms | 9.2722653 V | 9.2720955 V | 1.70e-4 | 1.83e-5 | 9.2722968 (ngspice 3.1e-5, NEXUS 2.0e-4) |
| Series RLC step 10 Ω / 10 mH / 1 µF | V(VC) at 0.6290 ms | 1.3494431 V | 1.3495883 V | 1.45e-4 | 1.08e-4 | 1.3494251 (ngspice 1.8e-5, NEXUS 1.6e-4) |
| Series RLC step 10 Ω / 10 mH / 1 µF | V(VC) at 1.000 ms | 7.6461825 V | 7.6460763 V | 1.06e-4 | 1.39e-5 | 7.6460522 (ngspice 1.3e-4, NEXUS 2.4e-5) |
| Series RLC step 10 Ω / 10 mH / 1 µF | V(VC) at 2.000 ms | 4.1242141 V | 4.1242500 V | 3.59e-5 | 8.70e-6 | 4.1244956 (ngspice 2.8e-4, NEXUS 2.5e-4) |
| Series RLC step 10 Ω / 10 mH / 1 µF | V(VC) at 3.000 ms | 4.9251291 V | 4.9251333 V | 4.15e-6 | 8.42e-7 | 4.9248566 (ngspice 2.7e-4, NEXUS 2.8e-4) |

### Summary of errors

| Analysis | Circuits | Largest relative difference from ngspice |
|---|---|---|
| Linear DC | divider | 1.5e-16 |
| Diode / LED DC (Newton) | 1N4148, 1N4007, red LED | 3.4e-7 |
| BJT DC | saturated LED switch, forward-active CE bias | 3.3e-7 (voltages), 2.1e-7 (currents) |
| MOSFET DC | 2N7000 saturation and triode | 7.4e-13 |
| AC, passive | RC low-pass, series RLC | 6.4e-14 |
| AC, BJT small signal | CE amplifier 10 Hz–10 kHz | 9.9e-8 (dB), 1.2e-5° |
| Transient, RC | RC charging | 1.2e-7 (both within 1.5e-7 V of the closed form) |
| Transient, RLC | underdamped step | 1.1e-4 relative, 1.7e-4 V absolute |

The DC and AC differences are at the level of the two programs' convergence tolerances (both use reltol 1e-6). The RLC
transient differences come from time discretisation: NEXUS uses a fixed 1 µs trapezoidal step; ngspice uses
truncation-error step control with a 1 µs maximum. Against the closed form both are off by up to about 3e-4 V after
3 ms; neither is exact, and their errors have similar size.

### Model differences that the comparison does not exercise

- **No device capacitances in NEXUS.** Real 2N3904 models carry CJE, CJC, TF, TR; MOSFETs carry CGS, CGD and junction
  capacitance. With those, ngspice's AC gain rolls off and its transients show storage and Miller effects. NEXUS's
  exported cards leave them out, so the comparison is like-for-like only for the simplified models.
- **MOSFET bulk diodes.** A SPICE level-1 MOSFET has drain/source–bulk junction diodes (IS = 1e-14 A by default). NEXUS
  has none. They only conduct when V_DS reverses, which none of the compared circuits do.
- **Diode models** have no junction capacitance, reverse breakdown (BV) or temperature dependence.
- **gmin.** ngspice places gmin across every junction; NEXUS uses gmin stepping only as a convergence aid. At the
  operating points compared, the effect is below the reported differences.
- **Not compared externally:** digital logic (verified by exhaustive truth tables and timing tests), Arduino firmware
  timing (verified against cycle counts), the 555, 74HC00 and boards (no NEXUS model).

## Internal validation (unchanged from earlier cycles)

The closed-form and self-consistency checks listed in NEXUS.md under Verification (DC against hand solutions and
bisection references, AC at f_c and resonance to 1e-9, transient against exponential solutions to 1e-5, transistor
Jacobians against finite differences, DC = transient steady state, AC gain = transient small-signal gain) remain in the
suite.

## PCB manufacturing exports: independent parse

- **Reader:** tracespace **gerber-parser 4.2.7, gerber-plotter 4.2.8** (MIT; the parser and plotter behind the tracespace.io viewer), installed outside
  the project. Harness: `tools/validation/gerber-compare.ts`.
- **Boards:** the four example boards (LED + resistor, divider, RC low-pass, NPN LED switch), the divider with two
  added vias (the examples have none), and a board with the Phase 14 footprints (Bourns 3386P trimmer rotated 90°,
  Vishay IM-1 axial inductor).
- **Method:** every Gerber and Excellon file is parsed and plotted by tracespace; the plotted geometry is compared with
  the board document itself: each pad's plotted extent against its footprint pad (size, rotation, position), no stray
  flashes, each trace's ends and width, vias, the board outline, soldermask openings, every drill hit and diameter
  against its pad or via, non-plated holes, units and the set of files.
- **Result: 147/147 checks pass.** Largest geometric difference 3.6e-15 mm (floating-point rounding; the format's
  resolution is 1e-6 mm in Gerber and 1e-4 mm in Excellon).
- **Notices that are not defects** (counted, not failed): tracespace's parser predates Gerber X2 and skips the
  `%TF`/`%TA`/`%TD` attribute blocks, which the specification allows; the Excellon `T0` (unload tool) before `M30` is
  standard and KiCad writes it too; the drill files declare no zero suppression because every coordinate carries a
  decimal point (KiCad's decimal format does the same; a `; FORMAT={-:-/ absolute / metric / decimal}` line was
  added in Phase 14 to match KiCad's header).
- **Fixed during this check:** two footprints stored KiCad's rounded corner ratio (0.113636, 0.096154), which made the
  rounded-rectangle pads' corner radius 0.2500005 mm and wrote apertures as `2.099999`. They now keep the 0.25 mm radius
  exactly. Pad outer extents were already exact.

| Board | File | Check | Result | Detail |
|---|---|---|---|---|
| pcb-led-resistor | (set) | file completeness | pass | F_Cu.gbr, B_Cu.gbr, F_Mask.gbr, B_Mask.gbr, F_SilkS.gbr, Edge_Cuts.gbr, PTH.drl, NPTH.drl |
| pcb-led-resistor | F_Cu.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-led-resistor | F_Cu.gbr | traces (3) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 3 |
| pcb-led-resistor | B_Cu.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-led-resistor | B_Cu.gbr | traces (3) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 3 |
| pcb-led-resistor | F_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-led-resistor | B_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-led-resistor | Edge_Cuts.gbr | outline closed and equal to the board | pass | 4 edges; extent error 0.0e+0 mm; board 45.000 × 24.000 mm |
| pcb-led-resistor | PTH.drl | drill hits (6) at pad centres with pad drill sizes | pass | largest error 0.0e+0 mm; missing 0; plotted 6 |
| pcb-led-resistor | NPTH.drl | drill hits (2) at pad centres with pad drill sizes | pass | largest error 0.0e+0 mm; missing 0; plotted 2 |
| pcb-divider | (set) | file completeness | pass | F_Cu.gbr, B_Cu.gbr, F_Mask.gbr, B_Mask.gbr, F_SilkS.gbr, Edge_Cuts.gbr, PTH.drl |
| pcb-divider | F_Cu.gbr | pads (6) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider | F_Cu.gbr | traces (5) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 5 |
| pcb-divider | B_Cu.gbr | pads (6) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider | B_Cu.gbr | traces (0) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 0 |
| pcb-divider | F_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider | B_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider | Edge_Cuts.gbr | outline closed and equal to the board | pass | 4 edges; extent error 0.0e+0 mm; board 45.000 × 22.000 mm |
| pcb-divider | PTH.drl | drill hits (6) at pad centres with pad drill sizes | pass | largest error 3.6e-15 mm; missing 0; plotted 6 |
| pcb-rc-lowpass | (set) | file completeness | pass | F_Cu.gbr, B_Cu.gbr, F_Mask.gbr, B_Mask.gbr, F_SilkS.gbr, Edge_Cuts.gbr, PTH.drl |
| pcb-rc-lowpass | F_Cu.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-rc-lowpass | F_Cu.gbr | traces (5) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 5 |
| pcb-rc-lowpass | B_Cu.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-rc-lowpass | B_Cu.gbr | traces (0) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 0 |
| pcb-rc-lowpass | F_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-rc-lowpass | B_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pcb-rc-lowpass | Edge_Cuts.gbr | outline closed and equal to the board | pass | 4 edges; extent error 0.0e+0 mm; board 45.000 × 22.000 mm |
| pcb-rc-lowpass | PTH.drl | drill hits (6) at pad centres with pad drill sizes | pass | largest error 0.0e+0 mm; missing 0; plotted 6 |
| pcb-npn-led-switch | (set) | file completeness | pass | F_Cu.gbr, B_Cu.gbr, F_Mask.gbr, B_Mask.gbr, F_SilkS.gbr, Edge_Cuts.gbr, PTH.drl |
| pcb-npn-led-switch | F_Cu.gbr | pads (15) at footprint size and position | pass | largest extent error 8.9e-16 mm; missing none; stray flashes 0 |
| pcb-npn-led-switch | F_Cu.gbr | traces (12) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 12 |
| pcb-npn-led-switch | B_Cu.gbr | pads (15) at footprint size and position | pass | largest extent error 8.9e-16 mm; missing none; stray flashes 0 |
| pcb-npn-led-switch | B_Cu.gbr | traces (3) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 3 |
| pcb-npn-led-switch | F_Mask.gbr | pads (15) at footprint size and position | pass | largest extent error 8.9e-16 mm; missing none; stray flashes 0 |
| pcb-npn-led-switch | B_Mask.gbr | pads (15) at footprint size and position | pass | largest extent error 8.9e-16 mm; missing none; stray flashes 0 |
| pcb-npn-led-switch | Edge_Cuts.gbr | outline closed and equal to the board | pass | 4 edges; extent error 0.0e+0 mm; board 58.000 × 38.000 mm |
| pcb-npn-led-switch | PTH.drl | drill hits (15) at pad centres with pad drill sizes | pass | largest error 8.9e-16 mm; missing 0; plotted 15 |
| pcb-divider + 2 vias | (set) | file completeness | pass | F_Cu.gbr, B_Cu.gbr, F_Mask.gbr, B_Mask.gbr, F_SilkS.gbr, Edge_Cuts.gbr, PTH.drl |
| pcb-divider + 2 vias | F_Cu.gbr | pads (6 + 2 vias) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider + 2 vias | F_Cu.gbr | traces (5) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 5 |
| pcb-divider + 2 vias | B_Cu.gbr | pads (6 + 2 vias) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider + 2 vias | B_Cu.gbr | traces (0) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 0 |
| pcb-divider + 2 vias | F_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider + 2 vias | B_Mask.gbr | pads (6) at footprint size and position | pass | largest extent error 3.6e-15 mm; missing none; stray flashes 0 |
| pcb-divider + 2 vias | Edge_Cuts.gbr | outline closed and equal to the board | pass | 4 edges; extent error 0.0e+0 mm; board 45.000 × 22.000 mm |
| pcb-divider + 2 vias | PTH.drl | drill hits (8) at pad centres with pad drill sizes | pass | largest error 3.6e-15 mm; missing 0; plotted 8 |
| pot (3386P, 90°) + inductor (IM-1) | (set) | file completeness | pass | F_Cu.gbr, B_Cu.gbr, F_Mask.gbr, B_Mask.gbr, F_SilkS.gbr, Edge_Cuts.gbr, PTH.drl |
| pot (3386P, 90°) + inductor (IM-1) | F_Cu.gbr | pads (7) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pot (3386P, 90°) + inductor (IM-1) | F_Cu.gbr | traces (0) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 0 |
| pot (3386P, 90°) + inductor (IM-1) | B_Cu.gbr | pads (7) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pot (3386P, 90°) + inductor (IM-1) | B_Cu.gbr | traces (0) at their ends and widths | pass | largest end error 0.0e+0 mm; unmatched 0; plotted segments 0 |
| pot (3386P, 90°) + inductor (IM-1) | F_Mask.gbr | pads (7) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pot (3386P, 90°) + inductor (IM-1) | B_Mask.gbr | pads (7) at footprint size and position | pass | largest extent error 0.0e+0 mm; missing none; stray flashes 0 |
| pot (3386P, 90°) + inductor (IM-1) | Edge_Cuts.gbr | outline closed and equal to the board | pass | 4 edges; extent error 0.0e+0 mm; board 50.000 × 30.000 mm |
| pot (3386P, 90°) + inductor (IM-1) | PTH.drl | drill hits (7) at pad centres with pad drill sizes | pass | largest error 0.0e+0 mm; missing 0; plotted 7 |

### What this does and does not show

It shows that the files are well-formed enough for an independent reader to reconstruct the same copper, mask, outline
and drill geometry NEXUS holds, at the right units and positions. It does **not** show that a board is fit to
manufacture: there was no fabricator CAM/DFM review, no check in KiCad GerbView or gerbv, and no inspection of
annular ring, acid traps, silkscreen over pads, minimum drill or mask sliver against a real fab's capabilities. Vias
are tented (no mask opening). Mask openings equal the pad size (zero expansion); most fabs apply their own.
**The exports stay labelled experimental. Inspect them in a CAM viewer and get the fabricator's DFM report before
ordering boards.**
