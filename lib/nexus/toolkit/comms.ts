// Toolkit: communications calculators (Communications group). Values from lib/nexus/comms.ts.

import {
  aliasFrequency,
  dbFromPowerRatio,
  dbFromVoltageRatio,
  dbmToWatts,
  frequencyFromWavelength,
  FSPL_CONSTANT_DB,
  fspl,
  nyquistRate,
  powerRatioFromDb,
  shannonCapacity,
  snrFromDb,
  voltageRatioFromDb,
  wattsToDbm,
  wattsToDbw,
  wavelength,
} from "../comms.ts";
import { CONSTANTS } from "../units.ts";
import { choice, define, err, num, U } from "./framework.ts";
import type { CalculatorDef, Output } from "./types.ts";

const out = (key: string, label: string, value: number, unit: string, extra: Partial<Output> = {}): Output => ({ key, label, value, unit, ...extra });

export const frequencyWavelength: CalculatorDef = define({
  id: "frequency-wavelength",
  title: "Frequency and wavelength",
  group: "comms",
  summary: "Wavelength from frequency (or back), in free space or a cable with a velocity factor.",
  formula: ["λ = v / f", "v = VF · c, c = 299 792 458 m/s"],
  formulaFor: (c) => (c.mode === "l2f" ? ["f = v / λ", "v = VF · c"] : ["λ = v / f", "v = VF · c"]),
  inputs: [
    choice("mode", "Solve for", [["f2l", "f → λ"], ["l2f", "λ → f"]], "f2l"),
    num("f", "Frequency", "f", "frequency", "2.4 GHz", { when: (c) => c.mode !== "l2f", zeroMessage: "At 0 Hz there is no wave: λ = v / 0 is infinite" }),
    num("lambda", "Wavelength", "λ", "length", "12.5 cm", { when: (c) => c.mode === "l2f" }),
    num("vf", "Velocity factor", "VF", "ratio", "1", { hint: "air 1 · PE coax 0.66", zeroMessage: "Velocity factor must be above 0 (1 in free space)" }),
  ],
  examples: [
    { label: "Wi-Fi 2.4 GHz", values: { mode: "f2l", f: "2.4 GHz", vf: "1" } },
    { label: "FM 100 MHz", values: { mode: "f2l", f: "100 MHz", vf: "1" } },
    { label: "2.4 GHz in RG-58", values: { mode: "f2l", f: "2.4 GHz", vf: "0.66" } },
    { label: "2 m band → f", values: { mode: "l2f", lambda: "2 m", vf: "1" } },
  ],
  assumptions: ["Free space unless a velocity factor is given (air ≈ vacuum within 0.03 %).", "VF = 1/√εr for a TEM line in a uniform dielectric."],
  solve: (c) => {
    const vf = c.n("vf");
    if (vf > 1) return err("vf", "Velocity factor can't exceed 1: nothing carries a signal faster than light in vacuum.");
    const v = CONSTANTS.c * vf;
    const { q } = c;
    c.step("Propagation speed", `v = VF · c = ${c.x(vf)} × 299 792 458 m/s`, q(v, "m/s"));
    let f: number, lam: number;
    if (c.choice("mode") === "l2f") {
      lam = c.n("lambda");
      f = frequencyFromWavelength(lam, vf);
      c.step("Frequency", `f = v / λ = ${q(v, "m/s")} / ${q(lam, "m")}`, q(f, "Hz"));
    } else {
      f = c.n("f");
      lam = wavelength(f, vf);
      c.step("Wavelength", `λ = v / f = ${q(v, "m/s")} / ${q(f, "Hz")}`, q(lam, "m"));
    }
    c.step("Half-wave dipole length (ideal)", `λ / 2`, q(lam / 2, "m"));
    const l2f = c.choice("mode") === "l2f";
    return {
      outputs: [
        l2f ? out("f", "Frequency", f, "Hz", { primary: true }) : out("lambda", "Wavelength λ", lam, "m", { primary: true }),
        l2f ? out("lambda", "Wavelength λ", lam, "m") : out("f", "Frequency", f, "Hz"),
        out("half", "λ / 2", lam / 2, "m"),
        out("quarter", "λ / 4", lam / 4, "m"),
        out("v", "Propagation speed", v, "m/s"),
        out("period", "Period 1/f", 1 / f, "s"),
      ],
    };
  },
});

export const decibels: CalculatorDef = define({
  id: "decibels",
  title: "Decibel conversions",
  group: "comms",
  summary: "Power and voltage ratios to decibels and back.",
  formula: ["dB = 10 · log10(P₂/P₁)", "dB = 20 · log10(V₂/V₁)"],
  formulaFor: (c) =>
    c.mode === "power" ? ["dB = 10 · log10(P₂/P₁)", "V₂/V₁ = √(P₂/P₁)"] : c.mode === "voltage" ? ["dB = 20 · log10(V₂/V₁)", "P₂/P₁ = (V₂/V₁)²"] : ["P₂/P₁ = 10^(dB/10)", "V₂/V₁ = 10^(dB/20)"],
  inputs: [
    choice("mode", "Convert", [["db", "dB → ratios"], ["power", "Power ratio → dB"], ["voltage", "Voltage ratio → dB"]], "db"),
    num("db", "Level", "G", "gain-db", "3 dB", { allowNegative: true, allowZero: true, when: (c) => c.mode === "db" }),
    num("ratio", "Ratio", "ratio", "ratio", "2", { when: (c) => c.mode !== "db", zeroMessage: "A ratio of 0 is −∞ dB: log10(0) is undefined", negativeMessage: "A power or amplitude ratio can't be negative (use magnitudes)" }),
  ],
  examples: [
    { label: "3 dB", values: { mode: "db", db: "3 dB" } },
    { label: "−20 dB", values: { mode: "db", db: "-20 dB" } },
    { label: "Power × 2", values: { mode: "power", ratio: "2" } },
    { label: "Voltage × 10", values: { mode: "voltage", ratio: "10" } },
  ],
  assumptions: ["Voltage (amplitude) ratios in dB equal power ratios only when both voltages are across equal impedances.", "Ratios are magnitudes (output / input)."],
  solve: (c) => {
    const mode = c.choice("mode");
    const { q } = c;
    let db: number;
    if (mode === "db") {
      db = c.n("db");
    } else if (mode === "power") {
      db = dbFromPowerRatio(c.n("ratio"));
      c.step("Power ratio to dB", `10 · log10(${c.x(c.n("ratio"))})`, q(db, "dB"));
    } else {
      db = dbFromVoltageRatio(c.n("ratio"));
      c.step("Voltage ratio to dB", `20 · log10(${c.x(c.n("ratio"))})`, q(db, "dB"));
    }
    const pr = powerRatioFromDb(db);
    const vr = voltageRatioFromDb(db);
    c.step("Power ratio", `P₂/P₁ = 10^(${c.x(db)} / 10)`, `${c.x(pr)}×`);
    c.step("Voltage ratio (equal impedances)", `V₂/V₁ = 10^(${c.x(db)} / 20)`, `${c.x(vr)}×`);
    return {
      outputs: [
        out("db", "Level", db, "dB", { primary: mode !== "db" }),
        out("pr", "Power ratio", pr, "", { primary: mode === "db" }),
        out("vr", "Voltage ratio", vr, ""),
      ].sort((a, b) => Number(!!b.primary) - Number(!!a.primary)),
    };
  },
});

export const dbmWatts: CalculatorDef = define({
  id: "dbm-watts",
  title: "dBm ↔ watts",
  group: "comms",
  summary: "Absolute power level in dBm (referenced to 1 mW) to watts, and back.",
  formula: ["P(dBm) = 10 · log10(P / 1 mW)", "P = 1 mW · 10^(dBm/10)"],
  formulaFor: (c) => (c.mode === "w2dbm" ? ["P(dBm) = 10 · log10(P / 1 mW)", "P(dBW) = P(dBm) − 30"] : ["P = 1 mW · 10^(dBm/10)", "P(dBW) = P(dBm) − 30"]),
  inputs: [
    choice("mode", "Convert", [["dbm2w", "dBm → W"], ["w2dbm", "W → dBm"]], "dbm2w"),
    num("dbm", "Power level", "P", "power-dbm", "30 dBm", { allowNegative: true, allowZero: true, when: (c) => c.mode !== "w2dbm" }),
    num("w", "Power", "P", "power", "1 W", { when: (c) => c.mode === "w2dbm", zeroMessage: "0 W is −∞ dBm: log10(0) is undefined" }),
  ],
  examples: [
    { label: "0 dBm", values: { mode: "dbm2w", dbm: "0 dBm" } },
    { label: "30 dBm", values: { mode: "dbm2w", dbm: "30 dBm" } },
    { label: "Wi-Fi 100 mW", values: { mode: "w2dbm", w: "100 mW" } },
    { label: "Receiver −90 dBm", values: { mode: "dbm2w", dbm: "-90 dBm" } },
  ],
  assumptions: ["dBm is power relative to 1 mW; dBW relative to 1 W.", "Power is average (RMS) power into the system impedance."],
  solve: (c) => {
    const { q } = c;
    let w: number, dbm: number;
    if (c.choice("mode") === "w2dbm") {
      w = c.n("w");
      dbm = wattsToDbm(w);
      c.step("Watts to dBm", `10 · log10(${q(w, "W")} / 1 mW)`, q(dbm, "dBm"));
    } else {
      dbm = c.n("dbm");
      w = dbmToWatts(dbm);
      c.step("dBm to watts", `1 mW × 10^(${c.x(dbm)} / 10)`, q(w, "W"));
    }
    const dbw = wattsToDbw(w);
    c.step("dBW", `P(dBm) − 30 = ${q(dbm, "dBm")} − 30`, q(dbw, "dBW"));
    const w2d = c.choice("mode") === "w2dbm";
    return {
      outputs: [
        w2d ? out("dbm", "Level", dbm, "dBm", { primary: true }) : out("w", "Power", w, "W", { primary: true }),
        w2d ? out("w", "Power", w, "W") : out("dbm", "Level", dbm, "dBm"),
        out("dbw", "Level (dBW)", dbw, "dBW"),
      ],
    };
  },
});

export const fsplCalc: CalculatorDef = define({
  id: "fspl",
  title: "Free-space path loss",
  group: "comms",
  summary: "Loss between two antennas in free space, and the received power from the Friis equation.",
  formula: ["FSPL = 20·log10(d) + 20·log10(f) + 20·log10(4π/c)", "Pr = Pt + Gt + Gr − FSPL"],
  inputs: [
    num("d", "Distance", "d", "length", "1 km"),
    num("f", "Frequency", "f", "frequency", "2.4 GHz"),
    num("pt", "Transmit power (optional)", "Pt", "power-dbm", "20 dBm", { allowNegative: true, allowZero: true, optional: true, hint: "blank = loss only" }),
    num("gt", "Tx antenna gain", "Gt", "gain-db", "0 dBi", { allowNegative: true, allowZero: true, units: U.dbi }),
    num("gr", "Rx antenna gain", "Gr", "gain-db", "0 dBi", { allowNegative: true, allowZero: true, units: U.dbi }),
  ],
  examples: [
    { label: "Wi-Fi 1 km, 2.4 GHz", values: { d: "1 km", f: "2.4 GHz", pt: "20 dBm", gt: "0 dBi", gr: "0 dBi" } },
    { label: "LoRa 10 km, 868 MHz", values: { d: "10 km", f: "868 MHz", pt: "14 dBm", gt: "2 dBi", gr: "2 dBi" } },
    { label: "5.8 GHz dish link", values: { d: "20 km", f: "5.8 GHz", pt: "27 dBm", gt: "30 dBi", gr: "30 dBi" } },
  ],
  assumptions: ["Far field (d ≫ λ), line of sight, no obstacles, ground reflections, rain or atmospheric absorption.", "Isotropic antennas unless gains are given; matched and co-polarised.", "Real links need a fade margin on top (often 10–20 dB)."],
  solve: (c) => {
    const d = c.n("d"), f = c.n("f"), pt = c.opt("pt"), gt = c.n("gt"), gr = c.n("gr");
    const { q } = c;
    const L = fspl(d, f);
    const lam = wavelength(f);
    c.step("Distance term", `20 · log10(${c.x(d)} m)`, q(20 * Math.log10(d), "dB"));
    c.step("Frequency term", `20 · log10(${c.x(f)} Hz)`, q(20 * Math.log10(f), "dB"));
    c.step("Constant term", `20 · log10(4π / c)`, q(FSPL_CONSTANT_DB, "dB"));
    c.step("Path loss", `FSPL = ${c.x(20 * Math.log10(d))} + ${c.x(20 * Math.log10(f))} + (${c.x(FSPL_CONSTANT_DB)})`, q(L, "dB"));
    const outputs: Output[] = [out("fspl", "Path loss", L, "dB", { primary: true }), out("lambda", "Wavelength λ", lam, "m")];
    if (pt !== undefined) {
      const pr = pt + gt + gr - L;
      c.step("Received power (Friis)", `Pr = ${q(pt, "dBm")} + ${q(gt, "dBi")} + ${q(gr, "dBi")} − ${q(L, "dB")}`, q(pr, "dBm"));
      outputs.push(out("pr", "Received power", pr, "dBm"), out("prw", "Received power (W)", dbmToWatts(pr), "W"));
    }
    if (d < 2 * lam) c.note(`d is under 2λ (${q(2 * lam, "m")}): this is not the far field, so FSPL doesn't apply.`, "warn");
    return { outputs };
  },
});

export const shannon: CalculatorDef = define({
  id: "shannon-capacity",
  title: "Shannon channel capacity",
  group: "comms",
  summary: "The highest error-free bit rate a channel of bandwidth B and signal-to-noise ratio SNR can carry.",
  formula: ["C = B · log2(1 + SNR)", "SNR = 10^(SNR_dB / 10)"],
  inputs: [
    num("b", "Bandwidth", "B", "frequency", "1 MHz"),
    choice("snrMode", "SNR given as", [["db", "dB"], ["linear", "Linear ratio"]], "db"),
    num("snrdb", "Signal-to-noise ratio", "SNR", "gain-db", "30 dB", { allowNegative: true, allowZero: true, when: (c) => c.snrMode !== "linear" }),
    num("snr", "Signal-to-noise ratio", "SNR", "ratio", "1000", { allowZero: true, when: (c) => c.snrMode === "linear" }),
  ],
  examples: [
    { label: "1 MHz at 30 dB", values: { b: "1 MHz", snrMode: "db", snrdb: "30 dB" } },
    { label: "Phone line 3.1 kHz, 30 dB", values: { b: "3.1 kHz", snrMode: "db", snrdb: "30 dB" } },
    { label: "Wi-Fi 20 MHz, 25 dB", values: { b: "20 MHz", snrMode: "db", snrdb: "25 dB" } },
    { label: "Below the noise, −10 dB", values: { b: "1 MHz", snrMode: "db", snrdb: "-10 dB" } },
  ],
  assumptions: ["Additive white Gaussian noise channel; SNR is average signal power over noise power in the bandwidth B.", "A theoretical limit: real modulation and coding get within a few dB of it."],
  solve: (c) => {
    const b = c.n("b");
    const { q } = c;
    let snr: number;
    if (c.choice("snrMode") === "linear") snr = c.n("snr");
    else {
      snr = snrFromDb(c.n("snrdb"));
      c.step("SNR as a ratio", `10^(${c.x(c.n("snrdb"))} / 10)`, c.x(snr));
    }
    const cap = shannonCapacity(b, snr);
    const eff = Math.log2(1 + snr);
    c.step("Spectral efficiency", `log2(1 + ${c.x(snr)})`, q(eff, "bit/s/Hz"));
    c.step("Capacity", `C = ${q(b, "Hz")} × ${c.x(eff)} bit/s/Hz`, q(cap, "bit/s"));
    return {
      outputs: [
        out("c", "Capacity", cap, "bit/s", { primary: true }),
        out("eff", "Spectral efficiency", eff, "bit/s/Hz"),
        out("snr", "SNR (ratio)", snr, ""),
        out("snrdb", "SNR (dB)", snr > 0 ? 10 * Math.log10(snr) : Number.NEGATIVE_INFINITY, "dB", snr > 0 ? {} : { text: "−∞ dB" }),
      ],
    };
  },
});

export const nyquist: CalculatorDef = define({
  id: "nyquist-sampling",
  title: "Nyquist sampling frequency",
  group: "comms",
  summary: "The minimum sample rate for a band-limited signal, and where a tone lands if you sample too slowly.",
  formula: ["fs > 2 · f_max", "f_alias = |f − fs · round(f / fs)|"],
  inputs: [
    num("fmax", "Highest signal frequency", "f_max", "frequency", "20 kHz"),
    num("fs", "Sample rate (optional)", "fs", "frequency", "44.1 kHz", { optional: true, hint: "blank = minimum only" }),
  ],
  examples: [
    { label: "Audio 20 kHz", values: { fmax: "20 kHz", fs: "44.1 kHz" } },
    { label: "Undersampled 30 kHz @ 44.1 kHz", values: { fmax: "30 kHz", fs: "44.1 kHz" } },
    { label: "1 kHz sensor @ 1.5 kHz", values: { fmax: "1 kHz", fs: "1.5 kHz" } },
    { label: "Exactly 2×", values: { fmax: "10 kHz", fs: "20 kHz" } },
  ],
  assumptions: ["The signal is band-limited to f_max (an anti-alias filter removes anything above).", "Real signals need fs strictly greater than 2·f_max; at exactly 2·f_max a tone can be sampled at its zero crossings and vanish.", "Ideal, uniformly spaced samples."],
  solve: (c) => {
    const fmax = c.n("fmax"), fs = c.opt("fs");
    const { q } = c;
    const fn = nyquistRate(fmax);
    c.step("Nyquist rate", `2 · f_max = 2 × ${q(fmax, "Hz")}`, q(fn, "Hz"));
    const outputs: Output[] = [out("fsmin", "Minimum sample rate (exceed)", fn, "Hz", { primary: true })];
    if (fs !== undefined) {
      const alias = aliasFrequency(fmax, fs);
      c.step("Nyquist frequency of fs", `fs / 2 = ${q(fs, "Hz")} / 2`, q(fs / 2, "Hz"));
      c.step("Where f_max appears", `|${q(fmax, "Hz")} − ${q(fs, "Hz")} × ${Math.round(fmax / fs)}|`, q(alias, "Hz"));
      outputs.push(out("fnyq", "Nyquist frequency fs/2", fs / 2, "Hz"), out("alias", "f_max appears at", alias, "Hz"), out("os", "Oversampling fs / 2f_max", fs / fn, "", { text: `${c.x(fs / fn)}×` }));
      if (fs < fn) c.note(`Aliasing: fs is below 2·f_max, so a ${q(fmax, "Hz")} tone shows up at ${q(alias, "Hz")}.`, "warn");
      else if (fs === fn) c.note("fs is exactly 2·f_max: a tone at f_max is on the edge and can vanish. Sample faster.", "warn");
      else if (fs < 2.2 * fmax) c.note("Less than 10 % above the Nyquist rate leaves no room for a practical anti-alias filter.");
    }
    return { outputs };
  },
});

export const COMMS_CALCULATORS: ReadonlyArray<CalculatorDef> = [frequencyWavelength, decibels, dbmWatts, fsplCalc, shannon, nyquist];
