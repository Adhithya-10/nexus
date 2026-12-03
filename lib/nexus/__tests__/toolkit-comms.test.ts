import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  aliasFrequency,
  dbFromPowerRatio,
  dbFromVoltageRatio,
  dbmToWatts,
  frequencyFromWavelength,
  friisReceivedDbm,
  fspl,
  FSPL_CONSTANT_DB,
  nyquistRate,
  powerRatioFromDb,
  shannonCapacity,
  snrFromDb,
  voltageRatioFromDb,
  wattsToDbm,
  wavelength,
} from "../comms.ts";
import { fails, near, ok, def, text, value } from "./toolkit-helpers.ts";

describe("comms.ts library", () => {
  test("wavelength of 2.4 GHz is 12.49 cm; inverse returns f", () => {
    near(wavelength(2.4e9), 0.124914, 1e-6);
    near(frequencyFromWavelength(wavelength(2.4e9)), 2.4e9, 1e-3);
    near(wavelength(2.4e9, 0.66), 0.124914 * 0.66, 1e-6);
    assert.ok(Number.isNaN(wavelength(0)));
    assert.ok(Number.isNaN(wavelength(1e6, 0)));
  });
  test("decibels", () => {
    near(powerRatioFromDb(3), 1.9953, 1e-4);
    near(voltageRatioFromDb(20), 10, 1e-12);
    near(dbFromPowerRatio(2), 3.0103, 1e-4);
    near(dbFromVoltageRatio(10), 20, 1e-12);
    assert.ok(Number.isNaN(dbFromPowerRatio(0)));
    assert.ok(Number.isNaN(dbFromVoltageRatio(-1)));
  });
  test("dBm ↔ W", () => {
    near(dbmToWatts(0), 1e-3, 1e-15);
    near(dbmToWatts(30), 1, 1e-12);
    near(wattsToDbm(1), 30, 1e-12);
    near(wattsToDbm(1e-3), 0, 1e-12);
    assert.ok(Number.isNaN(wattsToDbm(0)));
  });
  test("FSPL: 1 km at 2.4 GHz ≈ 100.05 dB; constant term −147.55 dB", () => {
    near(FSPL_CONSTANT_DB, -147.55, 0.005);
    near(fspl(1000, 2.4e9), 100.05, 0.01);
    // (4πd/λ)² identity
    near(fspl(1000, 2.4e9), 20 * Math.log10((4 * Math.PI * 1000) / wavelength(2.4e9)), 1e-9);
    // doubling distance adds 6.02 dB
    near(fspl(2000, 2.4e9) - fspl(1000, 2.4e9), 6.0206, 1e-4);
    near(friisReceivedDbm(20, 2, 3, 1000, 2.4e9), 25 - fspl(1000, 2.4e9), 1e-12);
    assert.ok(Number.isNaN(fspl(0, 1e9)));
  });
  test("Shannon: 1 MHz at 30 dB ≈ 9.967 Mbit/s", () => {
    near(snrFromDb(30), 1000, 1e-9);
    near(shannonCapacity(1e6, 1000), 9.967e6, 500);
    near(shannonCapacity(1e6, 0), 0, 0);
    assert.ok(Number.isNaN(shannonCapacity(0, 10)));
  });
  test("Nyquist and aliasing", () => {
    assert.equal(nyquistRate(20e3), 40e3);
    assert.equal(aliasFrequency(20e3, 44.1e3), 20e3);
    near(aliasFrequency(30e3, 44.1e3), 14.1e3, 1e-6);
    near(aliasFrequency(1e3, 1.5e3), 500, 1e-9);
    near(aliasFrequency(1.1e3, 1e3), 100, 1e-9);
    assert.ok(Number.isNaN(aliasFrequency(1, 0)));
  });
});

describe("comms calculators", () => {
  test("frequency-wavelength", () => {
    near(value("frequency-wavelength", { mode: "f2l", f: 2.4e9, vf: 1 }, "lambda"), 0.12491, 1e-5);
    near(value("frequency-wavelength", { mode: "f2l", f: 2.4e9, vf: 1 }, "quarter"), 0.031228, 1e-6);
    near(value("frequency-wavelength", { mode: "l2f", lambda: 2, vf: 1 }, "f"), 149.896229e6, 1);
    near(value("frequency-wavelength", { mode: "f2l", f: 100e6, vf: 0.66 }, "lambda"), 1.97863, 1e-5);
    fails("frequency-wavelength", { mode: "f2l", f: 0, vf: 1 }, "f", /infinite/);
    fails("frequency-wavelength", { mode: "f2l", f: 1e9, vf: 1.2 }, "vf", /exceed 1/);
    fails("frequency-wavelength", { mode: "f2l", f: -5, vf: 1 }, "f");
  });
  test("decibels", () => {
    near(value("decibels", { mode: "db", db: 3 }, "pr"), 1.995, 0.001);
    near(value("decibels", { mode: "db", db: 3 }, "vr"), 1.4125, 1e-4);
    near(value("decibels", { mode: "db", db: -20 }, "pr"), 0.01, 1e-12);
    near(value("decibels", { mode: "power", ratio: 2 }, "db"), 3.0103, 1e-4);
    near(value("decibels", { mode: "voltage", ratio: 10 }, "db"), 20, 1e-12);
    fails("decibels", { mode: "power", ratio: 0 }, "ratio", /−∞ dB/);
    fails("decibels", { mode: "voltage", ratio: -2 }, "ratio", /negative/);
  });
  test("dBm ↔ watts", () => {
    near(value("dbm-watts", { mode: "dbm2w", dbm: 0 }, "w"), 1e-3, 1e-15);
    near(value("dbm-watts", { mode: "dbm2w", dbm: 30 }, "w"), 1, 1e-12);
    near(value("dbm-watts", { mode: "w2dbm", w: 0.1 }, "dbm"), 20, 1e-12);
    near(value("dbm-watts", { mode: "w2dbm", w: 1 }, "dbw"), 0, 1e-12);
    fails("dbm-watts", { mode: "w2dbm", w: 0 }, "w", /−∞ dBm/);
    fails("dbm-watts", { mode: "dbm2w", dbm: 5000 }, undefined, /finite|overflow/);
  });
  test("FSPL with and without Friis", () => {
    const si = { d: 1000, f: 2.4e9, pt: 20, gt: 0, gr: 0 };
    near(value("fspl", si, "fspl"), 100.05, 0.01);
    near(value("fspl", si, "pr"), -80.05, 0.01);
    near(value("fspl", { ...si, gt: 3, gr: 3 }, "pr"), -74.05, 0.01);
    const noPt = ok(def("fspl").compute({ d: 1000, f: 2.4e9, pt: undefined, gt: 0, gr: 0 }));
    assert.equal(noPt.outputs.some((o) => o.key === "pr"), false);
    const near1 = ok(def("fspl").compute({ d: 0.1, f: 2.4e9, gt: 0, gr: 0 }));
    assert.ok(near1.notes.some((n) => n.tone === "warn" && /far field/.test(n.text)));
    fails("fspl", { d: 0, f: 2.4e9, gt: 0, gr: 0 }, "d");
  });
  test("Shannon capacity", () => {
    near(value("shannon-capacity", { b: 1e6, snrMode: "db", snrdb: 30 }, "c"), 9.967e6, 500);
    near(value("shannon-capacity", { b: 1e6, snrMode: "linear", snr: 1000 }, "c"), 9.967e6, 500);
    near(value("shannon-capacity", { b: 1e6, snrMode: "linear", snr: 0 }, "c"), 0, 0);
    fails("shannon-capacity", { b: 0, snrMode: "db", snrdb: 30 }, "b");
    fails("shannon-capacity", { b: 1e6, snrMode: "linear", snr: -1 }, "snr");
  });
  test("Nyquist sampling", () => {
    assert.equal(value("nyquist-sampling", { fmax: 20e3 }, "fsmin"), 40e3);
    near(value("nyquist-sampling", { fmax: 30e3, fs: 44.1e3 }, "alias"), 14.1e3, 1e-6);
    const under = ok(def("nyquist-sampling").compute({ fmax: 30e3, fs: 44.1e3 }));
    assert.ok(under.notes.some((n) => n.tone === "warn" && /Aliasing/.test(n.text)));
    const edge = ok(def("nyquist-sampling").compute({ fmax: 10e3, fs: 20e3 }));
    assert.ok(edge.notes.some((n) => /exactly 2·f_max/.test(n.text)));
    assert.equal(text("nyquist-sampling", { fmax: 20e3, fs: 44.1e3 }, "os"), "1.103×");
    fails("nyquist-sampling", { fmax: 0 }, "fmax");
  });
});
