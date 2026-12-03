import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { def, fails, near, ok, text, value } from "./toolkit-helpers.ts";

describe("Time constants", () => {
  test("RC: 10 kΩ × 100 µF = 1 s", () => {
    near(value("rc-time-constant", { r: 10e3, c: 100e-6 }, "tau"), 1, 1e-12);
    near(value("rc-time-constant", { r: 10e3, c: 100e-6 }, "t50"), Math.LN2, 1e-12);
    near(value("rc-time-constant", { r: 10e3, c: 100e-6 }, "t5"), 5, 1e-12);
    fails("rc-time-constant", { r: 0, c: 1e-6 }, "r");
    fails("rc-time-constant", { r: -1, c: 1e-6 }, "r", /negative/);
  });
  test("RL: 10 mH / 100 Ω = 100 µs; R = 0 explained", () => {
    near(value("rl-time-constant", { l: 10e-3, r: 100 }, "tau"), 100e-6, 1e-15);
    fails("rl-time-constant", { l: 10e-3, r: 0 }, "r", /divides by zero/);
  });
});

describe("Reactance", () => {
  test("Xc at 1 kHz, 1 µF = 159.15 Ω; DC rejected", () => {
    near(value("capacitive-reactance", { f: 1e3, c: 1e-6 }, "xc"), 159.155, 1e-3);
    fails("capacitive-reactance", { f: 0, c: 1e-6 }, "f", /open circuit/);
  });
  test("XL at 1 kHz, 10 mH = 62.83 Ω; DC is 0 Ω", () => {
    near(value("inductive-reactance", { f: 1e3, l: 10e-3 }, "xl"), 62.832, 1e-3);
    assert.equal(value("inductive-reactance", { f: 0, l: 10e-3 }, "xl"), 0);
  });
});

describe("Resonance and impedance", () => {
  test("10 mH, 100 nF resonate at 5.033 kHz; Q and bandwidth", () => {
    const si = { r: 10, l: 10e-3, c: 100e-9 };
    near(value("rlc-resonance", si, "f0"), 5032.9, 0.1);
    near(value("rlc-resonance", si, "w0"), 31622.78, 0.01);
    near(value("rlc-resonance", si, "q"), 31.623, 1e-3);
    near(value("rlc-resonance", si, "bw"), 159.155, 1e-3);
    near(value("rlc-resonance", si, "f2") - value("rlc-resonance", si, "f1"), 159.155, 1e-3);
    near(value("rlc-resonance", si, "f1") * value("rlc-resonance", si, "f2"), 5032.92 ** 2, 50, "geometric mean is f0");
    fails("rlc-resonance", { r: 0, l: 10e-3, c: 100e-9 }, "r", /infinite/);
  });
  test("impedance |Z|, phase signs and behaviour", () => {
    const cap = { f: 1e3, r: 100, l: 10e-3, c: 1e-6 };
    near(value("impedance", cap, "mag"), 138.846, 1e-3);
    near(value("impedance", cap, "phase"), -43.927, 1e-3);
    assert.match(text("impedance", cap, "kind")!, /Capacitive/);
    const ind = { f: 10e3, r: 100, l: 10e-3, c: 0 };
    assert.ok(value("impedance", ind, "phase") > 0);
    assert.match(text("impedance", ind, "kind")!, /Inductive/);
    const res = { f: 5032.921, r: 10, l: 10e-3, c: 100e-9 };
    near(value("impedance", res, "mag"), 10, 1e-3);
    assert.match(text("impedance", res, "kind")!, /Resistive/);
    near(value("impedance", { f: 1e3, r: 0, l: 0, c: 1e-6 }, "phase"), -90, 1e-9);
    fails("impedance", { f: 1e3, r: 0, l: 0, c: 0 }, "r", /short/);
    fails("impedance", { f: 0, r: 10, l: 0, c: 0 }, "f");
  });
});

describe("RC filters", () => {
  test("low-pass 1 kΩ / 159.15 nF: fc ≈ 1 kHz, −3.01 dB and −45° at fc", () => {
    const si = { r: 1e3, c: 159.15e-9, f: 1e3 };
    near(value("rc-low-pass", si, "fc"), 1000, 0.1);
    const fc = value("rc-low-pass", si, "fc");
    near(value("rc-low-pass", { ...si, f: fc }, "db"), -3.0103, 1e-4);
    near(value("rc-low-pass", { ...si, f: fc }, "phase"), -45, 1e-9);
    near(value("rc-low-pass", { ...si, f: fc }, "mag"), Math.SQRT1_2, 1e-12);
    near(value("rc-low-pass", { ...si, f: 10 * fc }, "db"), -20.04, 0.01);
  });
  test("high-pass: +45° at fc and −3.01 dB", () => {
    const fc = value("rc-high-pass", { r: 1e3, c: 159.15e-9, f: 1e3 }, "fc");
    near(value("rc-high-pass", { r: 1e3, c: 159.15e-9, f: fc }, "phase"), 45, 1e-9);
    near(value("rc-high-pass", { r: 1e3, c: 159.15e-9, f: fc }, "db"), -3.0103, 1e-4);
    fails("rc-high-pass", { r: 1e3, c: 1e-6, f: 0 }, "f", /blocks/);
  });
});

describe("Op-amps", () => {
  const rails = { vpos: 15, vneg: -15 };
  test("inverting 100k / 10k = −10 (20 dB), Zin = Rin, clipping", () => {
    assert.equal(value("inverting-amplifier", { rf: 100e3, rin: 10e3, vin: 0.5, ...rails }, "g"), -10);
    near(value("inverting-amplifier", { rf: 100e3, rin: 10e3, vin: 0.5, ...rails }, "db"), 20, 1e-12);
    assert.equal(value("inverting-amplifier", { rf: 100e3, rin: 10e3, vin: 0.5, ...rails }, "vout"), -5);
    assert.equal(value("inverting-amplifier", { rf: 100e3, rin: 10e3, vin: 0.5, ...rails }, "zin"), 10e3);
    const r = ok(def("inverting-amplifier").compute({ rf: 100e3, rin: 10e3, vin: 2, ...rails }));
    assert.equal(r.outputs.find((o) => o.key === "vout")!.value, -15);
    assert.equal(r.outputs.find((o) => o.key === "videal")!.value, -20);
    assert.ok(r.notes.some((n) => n.tone === "warn" && /saturates/.test(n.text)));
    fails("inverting-amplifier", { rf: 100e3, rin: 0, vin: 1, ...rails }, "rin", /undefined/);
    fails("inverting-amplifier", { rf: 100e3, rin: 10e3, vin: 1, vpos: -5, vneg: 5 }, "vpos");
  });
  test("non-inverting 1 + 90k/10k = 10; follower; single supply clips", () => {
    assert.equal(value("non-inverting-amplifier", { rf: 90e3, rg: 10e3, vin: 0.5, ...rails }, "g"), 10);
    assert.equal(value("non-inverting-amplifier", { rf: 0, rg: 10e3, vin: 1, ...rails }, "g"), 1);
    assert.equal(text("non-inverting-amplifier", { rf: 90e3, rg: 10e3, vin: 0.5, ...rails }, "zin"), "∞ (ideal)");
    assert.equal(value("non-inverting-amplifier", { rf: 47e3, rg: 10e3, vin: 1, vpos: 5, vneg: 0 }, "vout"), 5);
    fails("non-inverting-amplifier", { rf: 90e3, rg: 0, vin: 1, ...rails }, "rg");
  });
});
