// AC example circuits (filters and resonators), each paired with a default AC analysis and the net to plot.
//
// Built exactly like templates.ts: with the user's own editing commands, wired on BOTH the breadboard (seated parts and
// jumpers) and the schematic (routed wires, net labels VIN and VOUT), so the two views agree and neither shows ratsnest.
// The bench supply V1 is DC 0 V with the AC stimulus "AC 1 0" attached by the analysis (SPICE: V1 VIN 0 DC 0 AC 1), so
// the plotted |VOUT| is the transfer function itself.

import { addPart, addWire, tapWire } from "./edit.ts";
import { emptyDoc, type CircuitDoc, type End, type ParamValue, type Rot } from "./model.ts";
import { railX } from "./board.ts";
import type { Template } from "./templates.ts";
import type { AcConfig } from "../sim/ac.ts";

export type AcTemplate = Template & {
  /** One paragraph on what the circuit does and what the plot shows. */
  readonly description: string;
  /** The default analysis: sweep and the AC stimulus on V1. */
  readonly analysis: AcConfig;
  /** The output to plot as a Bode diagram: V(out) − V(ref) over the stimulus (ref defaults to ground). */
  readonly plot: { readonly out: string; readonly ref?: string };
};

const RED = "#e5484d";
const BLACK = "#1f2937";
const YELLOW = "#f5c542";

/** The same small builder templates.ts uses (it is not exported there). */
class Builder {
  doc: CircuitDoc = emptyDoc();
  private ids = new Map<string, string>();
  part(ref: string, kind: string, params: Record<string, ParamValue>, sch: [number, number, Rot?], bb?: [number, number, Rot?]) {
    const r = addPart(this.doc, kind, { ref, params, sch: { x: sch[0], y: sch[1], rot: sch[2] ?? 0 }, bb: bb ? { x: bb[0], y: bb[1], rot: bb[2] ?? 0 } : undefined });
    if (!r.ok || !r.id) throw new Error(`AC template: ${ref}: ${r.message}`);
    if (r.message && bb && kind !== "vsource" && kind !== "isource" && kind !== "ground") throw new Error(`AC template: ${ref}: ${r.message}`);
    this.doc = r.doc;
    this.ids.set(ref, r.id);
    return this;
  }
  private end(s: string): End {
    if (s.startsWith("@")) return { t: "node", node: s.slice(1) };
    const dot = s.indexOf(".");
    if (dot > 0) return { t: "pin", part: this.ids.get(s.slice(0, dot))!, pin: s.slice(dot + 1) };
    return { t: "hole", hole: s };
  }
  bb(a: string, b: string, colour = YELLOW) {
    const r = addWire(this.doc, this.end(a), this.end(b), { bb: { colour } });
    if (!r.ok) throw new Error(`AC template wire ${a}–${b}: ${r.message}`);
    this.doc = r.doc;
    return this;
  }
  sch(a: string, b: string, points: Array<[number, number]> = []) {
    const r = addWire(this.doc, this.end(a), this.end(b), { sch: { points } });
    if (!r.ok) throw new Error(`AC template wire ${a}–${b}: ${r.message}`);
    this.doc = r.doc;
    return r.id!;
  }
  /** Taps a schematic wire at (x, y) and wires the new junction to `to`. Returns the new branch wire's id. */
  tap(wire: string, x: number, y: number, to: string, points: Array<[number, number]> = []) {
    const r = tapWire(this.doc, wire, x, y);
    if (!r.ok) throw new Error(`AC template tap: ${r.message}`);
    this.doc = r.doc;
    return { branch: this.sch(`@${r.id}`, to, points) };
  }
  /**
   * Bench supply (DC 0 V; the analysis attaches AC 1 V) and ground beside the board, wired to the top rails. In the
   * schematic V1.pos runs to `first` (the first series part's pin at (13, 8)) and is labelled VIN.
   */
  bench(first: string) {
    this.part("V1", "vsource", { voltage: 0 }, [6, 14], [-10, -3]);
    this.part("GND1", "ground", {}, [6, 21], [-5, -3]);
    this.part("NL1", "label", { name: "VIN" }, [6, 4]);
    this.bb("V1.pos", "tp1", RED).bb("V1.neg", "tn1", BLACK).bb("GND1.gnd", "tn2", BLACK);
    this.sch("V1.neg", "GND1.gnd");
    const w = this.sch("V1.pos", first, [[6, 8]]);
    this.tap(w, 6, 8, "NL1.net");
    return this;
  }
}

/** The top-rail hole nearest a column (rails have a gap every five holes). */
const rail = (row: "tp" | "tn", col: number) => {
  let best = 1;
  for (let k = 1; k <= 50; k++) if (Math.abs(railX(k) - col) < Math.abs(railX(best) - col)) best = k;
  return `${row}${best}`;
};

const stimulus = [{ sourceRef: "V1", magnitude: 1, phaseDeg: 0 }] as const;
const logSweep = (start: number, stop: number, perDecade: number): AcConfig => ({ sweep: { kind: "log", start, stop, points: perDecade }, stimulus });

export const AC_TEMPLATES: ReadonlyArray<AcTemplate> = [
  {
    id: "ac-rc-lowpass",
    name: "RC low-pass filter",
    level: "Beginner",
    blurb: "1 kΩ into 1 µF: passes low frequencies, rolls off above 159 Hz.",
    description:
      "R1 and C1 form a voltage divider whose lower leg, the capacitor, has impedance 1/(jωC) that falls with frequency. Below the corner VOUT follows VIN; above it the output falls at 20 dB per decade and lags by up to 90°.",
    expect: "f_c = 1/(2πRC) = 159.15 Hz, where |H| = −3.01 dB and the phase is −45°. At 1.59 kHz (10·f_c): −20.04 dB.",
    steps: [
      "V1 drives VIN with a 1 V AC test signal (its DC value is 0 V).",
      "Run the AC analysis and read the Bode plot of VOUT: flat at 0 dB, then −20 dB per decade.",
      "Find the −3 dB point and compare it with 1/(2πRC).",
      "Double C1 and watch the corner move down an octave.",
    ],
    analysis: logSweep(1, 100e3, 50),
    plot: { out: "VOUT" },
    build: () => {
      const b = new Builder();
      b.part("R1", "resistor", { resistance: 1000 }, [16, 8], [10, 5]);
      b.part("C1", "capacitor", { capacitance: 1e-6 }, [26, 13, 90], [14, 6]);
      b.part("GND2", "ground", {}, [26, 19]);
      b.part("NL2", "label", { name: "VOUT" }, [30, 8]);
      b.bench("R1.1");
      b.bb(rail("tp", 10), "a10", RED).bb("a16", rail("tn", 16), BLACK);
      const out = b.sch("R1.2", "C1.1", [[26, 8]]);
      b.tap(out, 26, 8, "NL2.net");
      b.sch("C1.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "ac-rc-highpass",
    name: "RC high-pass filter",
    level: "Beginner",
    blurb: "1 µF into 1 kΩ: blocks DC and low frequencies, passes above 159 Hz.",
    description:
      "The same two parts swapped: the capacitor is now in series, so it blocks DC and the low frequencies, and the resistor carries the output. The response rises at 20 dB per decade up to the corner and leads by up to 90°.",
    expect: "f_c = 1/(2πRC) = 159.15 Hz, where |H| = −3.01 dB and the phase is +45°.",
    steps: [
      "Run the AC analysis and compare the plot with the low-pass: a mirror image about the corner.",
      "At the corner the phase is +45°: the output leads the input.",
    ],
    analysis: logSweep(1, 100e3, 50),
    plot: { out: "VOUT" },
    build: () => {
      const b = new Builder();
      b.part("C1", "capacitor", { capacitance: 1e-6 }, [15, 8], [10, 6]);
      b.part("R1", "resistor", { resistance: 1000 }, [24, 13, 90], [12, 5]);
      b.part("GND2", "ground", {}, [24, 20]);
      b.part("NL2", "label", { name: "VOUT" }, [28, 8]);
      b.bench("C1.1");
      b.bb(rail("tp", 10), "a10", RED).bb("a16", rail("tn", 16), BLACK);
      const out = b.sch("C1.2", "R1.1", [[24, 8]]);
      b.tap(out, 24, 8, "NL2.net");
      b.sch("R1.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "ac-rl-lowpass",
    name: "RL low-pass filter",
    level: "Beginner",
    blurb: "10 mH in series, 100 Ω to ground: the inductor's jωL rises with frequency.",
    description:
      "An inductor's impedance jωL grows with frequency, so in series it passes low frequencies and blocks high ones. The output across R1 is a first-order low-pass with its corner where ωL = R.",
    expect: "f_c = R/(2πL) = 1591.5 Hz, where |H| = −3.01 dB and the phase is −45°.",
    steps: ["Run the AC analysis and find the −3 dB point.", "Compare it with R/(2πL); then halve L and see the corner double."],
    analysis: logSweep(10, 1e6, 50),
    plot: { out: "VOUT" },
    build: () => {
      const b = new Builder();
      b.part("L1", "inductor", { inductance: 0.01 }, [16, 8], [10, 5]);
      b.part("R1", "resistor", { resistance: 100 }, [26, 13, 90], [14, 4]);
      b.part("GND2", "ground", {}, [26, 20]);
      b.part("NL2", "label", { name: "VOUT" }, [30, 8]);
      b.bench("L1.1");
      b.bb(rail("tp", 10), "a10", RED).bb("a18", rail("tn", 18), BLACK);
      const out = b.sch("L1.2", "R1.1", [[26, 8]]);
      b.tap(out, 26, 8, "NL2.net");
      b.sch("R1.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "ac-series-rlc",
    name: "Series RLC band-pass",
    level: "Intermediate",
    blurb: "10 mH, 1 µF and 10 Ω in series: a sharp peak at 1.59 kHz.",
    description:
      "In series, the inductor's +jωL and the capacitor's −j/(ωC) cancel at one frequency, leaving only R1: the whole input appears across it. Away from resonance the reactance dominates and the output falls. Q = (1/R)·√(L/C) sets how sharp the peak is.",
    expect: "f₀ = 1/(2π√(LC)) = 1591.55 Hz with |H| = 1 (0 dB) and phase 0°; Q = 10, so the −3 dB bandwidth is f₀/Q = 159.2 Hz.",
    steps: [
      "Run the AC analysis: the output across R1 peaks at resonance.",
      "Read the peak frequency and compare it with 1/(2π√(LC)).",
      "Measure the bandwidth between the two −3 dB points and compute Q = f₀ / bandwidth.",
      "Raise R1 to 100 Ω: Q drops to 1 and the peak broadens.",
    ],
    analysis: logSweep(10, 100e3, 100),
    plot: { out: "VOUT" },
    build: () => {
      const b = new Builder();
      b.part("L1", "inductor", { inductance: 0.01 }, [16, 8], [10, 5]);
      b.part("C1", "capacitor", { capacitance: 1e-6 }, [25, 8], [14, 6]);
      b.part("R1", "resistor", { resistance: 10 }, [34, 13, 90], [16, 5]);
      b.part("GND2", "ground", {}, [34, 20]);
      b.part("NL2", "label", { name: "VOUT" }, [38, 8]);
      b.bench("L1.1");
      b.bb(rail("tp", 10), "a10", RED).bb("a20", rail("tn", 20), BLACK);
      b.sch("L1.2", "C1.1");
      const out = b.sch("C1.2", "R1.1", [[34, 8]]);
      b.tap(out, 34, 8, "NL2.net");
      b.sch("R1.2", "GND2.gnd");
      return b.doc;
    },
  },
  {
    id: "ac-parallel-tank",
    name: "Parallel LC tank",
    level: "Intermediate",
    blurb: "10 mH ∥ 1 µF fed through 1 kΩ: the tank's impedance peaks at 1.59 kHz.",
    description:
      "In parallel, L1 and C1 draw equal and opposite currents at resonance, so the ideal tank's impedance is infinite and VOUT equals VIN. Off resonance one of them shorts the output to ground. Fed through R1, the circuit is a band-pass with Q = R·√(C/L).",
    expect: "f₀ = 1/(2π√(LC)) = 1591.55 Hz with |H| = 1 and phase 0°; Q = R·√(C/L) = 10.",
    steps: [
      "Run the AC analysis: VOUT peaks at resonance where the tank looks like an open circuit.",
      "Compare the peak with the series RLC: the same f₀, but here a larger R1 makes the peak sharper.",
    ],
    analysis: logSweep(10, 100e3, 100),
    plot: { out: "VOUT" },
    build: () => {
      const b = new Builder();
      b.part("R1", "resistor", { resistance: 1000 }, [16, 8], [10, 5]);
      b.part("L1", "inductor", { inductance: 0.01 }, [26, 13, 90], [14, 4]);
      b.part("C1", "capacitor", { capacitance: 1e-6 }, [34, 13, 90], [14, 6]);
      b.part("GND2", "ground", {}, [26, 20]);
      b.part("GND3", "ground", {}, [34, 20]);
      b.part("NL2", "label", { name: "VOUT" }, [30, 4]);
      b.bench("R1.1");
      b.bb(rail("tp", 10), "a10", RED).bb("a18", rail("tn", 18), BLACK).bb("a16", rail("tn", 16), BLACK);
      const feed = b.sch("R1.2", "L1.1", [[26, 8]]);
      const toC = b.tap(feed, 26, 8, "C1.1", [[34, 8]]).branch;
      b.tap(toC, 30, 8, "NL2.net");
      b.sch("L1.2", "GND2.gnd");
      b.sch("C1.2", "GND3.gnd");
      return b.doc;
    },
  },
];

export const acTemplateById = (id: string) => AC_TEMPLATES.find((t) => t.id === id);
