import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { suggestedRating } from "../toolkit/index.ts";
import { def, fails, near, ok, text, value } from "./toolkit-helpers.ts";

describe("Ohm's law", () => {
  test("12 V across 470 Ω = 25.53 mA", () => {
    near(value("ohms-law", { mode: "VR", v: 12, r: 470 }, "i"), 0.025532, 1e-6);
    near(value("ohms-law", { mode: "VR", v: 12, r: 470 }, "p"), 0.306383, 1e-6);
  });
  test("solves any of V, I, R, P from any two", () => {
    const cases: Array<[string, Record<string, number>]> = [
      ["VI", { v: 12, i: 0.5 }],
      ["VR", { v: 12, r: 24 }],
      ["IR", { i: 0.5, r: 24 }],
      ["PV", { p: 6, v: 12 }],
      ["PI", { p: 6, i: 0.5 }],
      ["PR", { p: 6, r: 24 }],
    ];
    for (const [mode, si] of cases) {
      const r = ok(def("ohms-law").compute({ mode, ...si }));
      const get = (k: string) => r.outputs.find((o) => o.key === k)!.value;
      near(get("v"), 12, 1e-9, mode);
      near(get("i"), 0.5, 1e-12, mode);
      near(get("r"), 24, 1e-9, mode);
      near(get("p"), 6, 1e-9, mode);
      assert.ok(r.steps.length >= 2, "has worked steps");
    }
  });
  test("steps carry the substituted numbers and real results", () => {
    const r = ok(def("ohms-law").compute({ mode: "VR", v: 12, r: 470 }));
    assert.equal(r.steps[0].expr, "I = V / R = 12 V / 470 Ω");
    assert.equal(r.steps[0].result, "25.53 mA");
  });
  test("R = 0 is a short circuit; I = 0 is an open circuit; negatives rejected", () => {
    fails("ohms-law", { mode: "VR", v: 12, r: 0 }, "r", /short circuit/);
    fails("ohms-law", { mode: "VI", v: 12, i: 0 }, "i", /open circuit/);
    fails("ohms-law", { mode: "VR", v: 12, r: -10 }, "r", /negative/);
    fails("ohms-law", { mode: "VI", v: 12, i: -1 }, "i", /same sign/);
    fails("ohms-law", { mode: "PV", p: 5, v: 0 }, "v", /divides by zero/);
    fails("ohms-law", { mode: "PR", p: 0, r: 10 }, "p");
    fails("ohms-law", { mode: "VR", v: Number.NaN, r: 10 }, "v", /Not a number/);
    fails("ohms-law", { mode: "VR", r: 10 }, "v", /Enter a value/);
    fails("ohms-law", { mode: "VR", v: 1e300, r: 10 }, "v", /range/);
  });
});

describe("Power", () => {
  test("P = 12 V × 2 A = 24 W", () => {
    assert.equal(value("power", { mode: "VI", v: 12, i: 2 }, "p"), 24);
    near(value("power", { mode: "IR", i: 0.02, r: 150 }, "p"), 0.06, 1e-12);
    near(value("power", { mode: "VR", v: 5, r: 1000 }, "p"), 0.025, 1e-12);
  });
  test("V²/R with R = 0 is rejected", () => fails("power", { mode: "VR", v: 5, r: 0 }, "r", /short circuit/));
});

describe("Series and parallel", () => {
  test("series 100 + 220 + 330 = 650 Ω", () => {
    assert.equal(value("series-resistance", { rs: [100, 220, 330] }, "rs"), 650);
    const r = ok(def("series-resistance").compute({ rs: [100, 220, 330] }));
    assert.equal(r.steps[0].expr, "Rs = 100 Ω + 220 Ω + 330 Ω");
    assert.equal(r.steps[0].result, "650 Ω");
  });
  test("parallel 1k‖1k = 500 Ω and 1k‖2k‖2k = 500 Ω", () => {
    near(value("parallel-resistance", { rs: [1000, 1000] }, "rp"), 500, 1e-9);
    near(value("parallel-resistance", { rs: [1000, 2000, 2000] }, "rp"), 500, 1e-9);
    near(value("parallel-resistance", { rs: [10e3, 4.7e3] }, "rp"), 3197.279, 1e-3);
  });
  test("series caps 10 µ + 10 µ = 5 µF; parallel caps sum", () => {
    near(value("series-capacitance", { cs: [10e-6, 10e-6] }, "cs"), 5e-6, 1e-15);
    near(value("parallel-capacitance", { cs: [100e-9, 10e-6, 1e-6] }, "cp"), 11.1e-6, 1e-15);
    near(value("parallel-capacitance", { cs: [22e-12, 22e-12] }, "cp"), 44e-12, 1e-20);
  });
  test("variable-length lists: one item and twelve items", () => {
    assert.equal(value("series-resistance", { rs: [47] }, "rs"), 47);
    near(value("parallel-resistance", { rs: Array(12).fill(1200) }, "rp"), 100, 1e-9);
  });
  test("empty lists, zero and negative entries are rejected", () => {
    fails("series-resistance", { rs: [] }, "rs", /Add at least 1/);
    fails("parallel-resistance", { rs: [] }, "rs");
    fails("parallel-resistance", { rs: [1000, 0] }, "rs.1", /shorts/);
    fails("series-resistance", { rs: [100, -5] }, "rs.1", /negative/);
    fails("series-capacitance", { cs: [1e-6, 0] }, "cs.1", /divides by zero/);
    fails("current-divider", { it: 0.01, rs: [1000] }, "rs", /at least 2/);
  });
});

describe("Dividers", () => {
  test("voltage divider 12 V, 10k / 4.7k → 3.837 V; with 10 kΩ load → 2.907 V", () => {
    near(value("voltage-divider", { vin: 12, r1: 10e3, r2: 4.7e3 }, "vout"), 3.8367, 1e-4);
    near(value("voltage-divider", { vin: 12, r1: 10e3, r2: 4.7e3, rl: 10e3 }, "vout"), 2.9072, 1e-4);
    near(value("voltage-divider", { vin: 12, r1: 10e3, r2: 4.7e3, rl: 10e3 }, "vout0"), 3.8367, 1e-4);
    near(value("voltage-divider", { vin: 12, r1: 10e3, r2: 4.7e3 }, "i"), 12 / 14.7e3, 1e-12);
    const loaded = ok(def("voltage-divider").compute({ vin: 12, r1: 10e3, r2: 4.7e3, rl: 10e3 }));
    assert.ok(loaded.notes.some((n) => n.tone === "warn"));
    fails("voltage-divider", { vin: 12, r1: 10e3, r2: 0 }, "r2");
    fails("voltage-divider", { vin: 12, r1: 10e3, r2: 4.7e3, rl: 0 }, "rl", /shorts/);
  });
  test("current divider 10 mA into 1k ‖ 2k → 6.667 mA and 3.333 mA", () => {
    const si = { it: 0.01, rs: [1000, 2000] };
    near(value("current-divider", si, "i1"), 0.0066667, 1e-7);
    near(value("current-divider", si, "i2"), 0.0033333, 1e-7);
    const r = ok(def("current-divider").compute({ it: 1, rs: [10, 20, 20] }));
    const total = r.outputs.filter((o) => /^i\d/.test(o.key)).reduce((s, o) => s + o.value, 0);
    near(total, 1, 1e-12, "KCL: branch currents sum to It");
  });
});

describe("LED resistor", () => {
  test("5 V, 2 V, 20 mA → 150 Ω (E12 150), 20 mA, 60 mW, 1/8 W", () => {
    const si = { vs: 5, vf: 2, if: 0.02 };
    near(value("led-resistor", si, "rexact"), 150, 1e-9);
    assert.equal(value("led-resistor", si, "r"), 150);
    near(value("led-resistor", si, "i"), 0.02, 1e-12);
    near(value("led-resistor", si, "pr"), 0.06, 1e-12);
    assert.equal(text("led-resistor", si, "rating"), "1/8 W or larger");
  });
  test("rounds up to E12 and reports the real current", () => {
    const si = { vs: 12, vf: 2.2, if: 0.015 };
    near(value("led-resistor", si, "rexact"), 653.33, 0.01);
    assert.equal(value("led-resistor", si, "r"), 680);
    near(value("led-resistor", si, "i"), 9.8 / 680, 1e-12);
    assert.equal(text("led-resistor", si, "rating"), "1/2 W or larger");
  });
  test("ratings keep 2× margin", () => {
    assert.equal(suggestedRating(0.06)?.label, "1/8 W");
    assert.equal(suggestedRating(0.07)?.label, "1/4 W");
    assert.equal(suggestedRating(0.125)?.label, "1/4 W");
    assert.equal(suggestedRating(6), null);
  });
  test("Vs ≤ Vf and If = 0 are rejected", () => {
    fails("led-resistor", { vs: 2, vf: 2, if: 0.02 }, "vs", /forward voltage/);
    fails("led-resistor", { vs: 1.5, vf: 2, if: 0.02 }, "vs");
    fails("led-resistor", { vs: 5, vf: 2, if: 0 }, "if");
  });
});

describe("Colour code", () => {
  test("decode yellow-violet-red-gold = 4.7 kΩ ±5 %", () => {
    const si = { bands: "yellow,violet,red,gold" };
    assert.equal(value("colour-code-decoder", si, "r"), 4700);
    assert.equal(value("colour-code-decoder", si, "tol"), 5);
    near(value("colour-code-decoder", si, "min"), 4465, 1e-9);
    near(value("colour-code-decoder", si, "max"), 4935, 1e-9);
  });
  test("decode brown-black-black-red-brown = 10 kΩ ±1 %; 6-band tempco", () => {
    assert.equal(value("colour-code-decoder", { bands: "brown,black,black,red,brown" }, "r"), 10000);
    assert.equal(value("colour-code-decoder", { bands: "brown,black,black,red,brown" }, "tol"), 1);
    assert.equal(value("colour-code-decoder", { bands: "orange,orange,black,brown,brown,brown" }, "tc"), 100);
  });
  test("decoder rejects invalid bands", () => {
    fails("colour-code-decoder", { bands: "gold,violet,red,gold" }, "bands", /digit/);
    fails("colour-code-decoder", { bands: "yellow,violet,red" }, "bands", /4, 5 or 6/);
    fails("colour-code-decoder", { bands: "yellow,violet,red,black" }, "bands", /tolerance/);
    fails("colour-code-decoder", { bands: "yellow,purple,red,gold" }, "bands", /not a colour/);
  });
  test("encode 4.7 kΩ round-trips; 1 Ω = brown-black-gold; 0.47 Ω uses silver", () => {
    const enc = ok(def("colour-code-encoder").compute({ r: 4700, count: "4", tol: "gold" }));
    assert.deepEqual(enc.bands, ["yellow", "violet", "red", "gold"]);
    assert.equal(value("colour-code-decoder", { bands: enc.bands!.join(",") }, "r"), 4700);
    assert.deepEqual(ok(def("colour-code-encoder").compute({ r: 1, count: "4", tol: "gold" })).bands!.slice(0, 3), ["brown", "black", "gold"]);
    assert.deepEqual(ok(def("colour-code-encoder").compute({ r: 0.47, count: "4", tol: "gold" })).bands!.slice(0, 3), ["yellow", "violet", "silver"]);
    assert.deepEqual(ok(def("colour-code-encoder").compute({ r: 10e3, count: "5", tol: "brown" })).bands, ["brown", "black", "black", "red", "brown"]);
    assert.deepEqual(ok(def("colour-code-encoder").compute({ r: 10e3, count: "6", tol: "brown", tc: "red" })).bands, ["brown", "black", "black", "red", "brown", "red"]);
  });
  test("encoder flags rounding and range", () => {
    const r = ok(def("colour-code-encoder").compute({ r: 4750, count: "4", tol: "gold" }));
    assert.equal(r.outputs.find((o) => o.key === "encoded")!.value, 4800);
    assert.ok(r.notes.some((n) => n.tone === "warn" && /rounded/.test(n.text)));
    assert.equal(ok(def("colour-code-encoder").compute({ r: 4750, count: "5", tol: "gold" })).outputs.find((o) => o.key === "exact")!.text, "Yes");
    fails("colour-code-encoder", { r: 0.01, count: "4", tol: "gold" }, "r", /range/);
    fails("colour-code-encoder", { r: 0, count: "4", tol: "gold" }, "r");
  });
});
