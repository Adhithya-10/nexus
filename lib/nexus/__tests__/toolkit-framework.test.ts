import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { CALCULATOR_GROUPS, CALCULATORS } from "../registry.ts";
import {
  CALCULATOR_DEFS,
  calculatorDef,
  evaluate,
  exampleSI,
  initialState,
  missingCalculators,
  splitValue,
  stateFromExample,
  summarize,
  U,
} from "../toolkit/index.ts";
import { ok } from "./toolkit-helpers.ts";

describe("toolkit framework", () => {
  test("every registry calculator has a definition with matching title and group", () => {
    assert.deepEqual(missingCalculators(), []);
    assert.equal(CALCULATOR_DEFS.length, 27);
    for (const c of CALCULATORS) {
      const d = calculatorDef(c.id)!;
      assert.equal(d.title, c.title, c.id);
      assert.equal(d.group, c.group, c.id);
      assert.ok(CALCULATOR_GROUPS.some((g) => g.id === d.group));
      assert.ok(d.formula.length > 0 && d.assumptions.length > 0 && d.examples.length >= 2, `${c.id} has formula, assumptions and examples`);
    }
  });

  test("defaults and every example preset compute without errors and with steps", () => {
    for (const d of CALCULATOR_DEFS) {
      const { result } = evaluate(d, initialState(d));
      const r = ok(result);
      assert.ok(r.outputs.some((o) => o.primary), `${d.id} has a primary output`);
      assert.ok(r.steps.length > 0, `${d.id} has steps`);
      d.examples.forEach((ex, i) => {
        const res = d.compute(exampleSI(d, i));
        assert.ok(res.ok, `${d.id} example "${ex.label}": ${res.ok ? "" : JSON.stringify(res.errors)}`);
        for (const o of res.ok ? res.outputs : []) assert.ok(o.text !== undefined || Number.isFinite(o.value) || o.allowInfinite, `${d.id}.${o.key} finite`);
      });
    }
  });

  test("splitValue reads typed values with units", () => {
    assert.deepEqual(splitValue("4.7 kΩ", U.resistance), { text: "4.7", unit: "kΩ" });
    assert.deepEqual(splitValue("12 V", U.voltage), { text: "12", unit: "V" });
    assert.deepEqual(splitValue("100 mV", U.voltage), { text: "100", unit: "mV" });
    assert.deepEqual(splitValue("5 m", U.length), { text: "5", unit: "m" });
    assert.deepEqual(splitValue("12.5 cm", U.length), { text: "12.5", unit: "cm" });
    assert.deepEqual(splitValue("2", U.ratio), { text: "2", unit: "×" });
  });

  test("typed text with prefixes and unit selectors parses to SI", () => {
    const d = calculatorDef("ohms-law")!;
    const st = { ...initialState(d), fields: { ...initialState(d).fields, v: { text: "12", unit: "V" }, r: { text: "4k7", unit: "Ω" } } };
    const { si, result } = evaluate(d, st);
    assert.equal(si.r, 4700);
    assert.ok(result.ok);
    const st2 = { ...st, fields: { ...st.fields, r: { text: "0.47", unit: "kΩ" } } };
    assert.equal(evaluate(d, st2).si.r, 470);
  });

  test("a unit typed into the field is not scaled again by the unit selector", () => {
    const d = calculatorDef("ohms-law")!;
    const base = initialState(d);
    const st = { ...base, fields: { ...base.fields, v: { text: "12", unit: "V" }, r: { text: "10 kΩ", unit: "kΩ" } } };
    assert.equal(evaluate(d, st).si.r, 10000, "10 kΩ with kΩ selected is 10 kΩ, not 10 MΩ");
    const st2 = { ...st, fields: { ...st.fields, r: { text: "4k7", unit: "kΩ" } } };
    assert.equal(evaluate(d, st2).si.r, 4700);
    const st3 = { ...st, fields: { ...st.fields, r: { text: "10", unit: "kΩ" } } };
    assert.equal(evaluate(d, st3).si.r, 10000, "a plain number still takes the selector");
  });

  test("parse errors are reported per field and stop the computation", () => {
    const d = calculatorDef("ohms-law")!;
    const st = { ...initialState(d), fields: { ...initialState(d).fields, v: { text: "twelve", unit: "V" } } };
    const { result } = evaluate(d, st);
    assert.equal(result.ok, false);
    if (!result.ok) assert.deepEqual(result.errors, [{ key: "v", message: "Not a number" }]);
    const blank = { ...st, fields: { ...st.fields, v: { text: "", unit: "V" } } };
    const r2 = evaluate(d, blank).result;
    assert.ok(!r2.ok && r2.errors[0].message === "Enter a value");
  });

  test("list rows parse individually", () => {
    const d = calculatorDef("series-resistance")!;
    const st = stateFromExample(d, d.examples[0]);
    assert.deepEqual(evaluate(d, st).si.rs, [100, 220, 330]);
    const bad = { ...st, lists: { rs: [{ text: "100", unit: "Ω" }, { text: "x", unit: "Ω" }] } };
    const r = evaluate(d, bad).result;
    assert.ok(!r.ok && r.errors[0].key === "rs.1");
  });

  test("optional fields: blank means not given", () => {
    const d = calculatorDef("voltage-divider")!;
    const st = initialState(d);
    assert.equal(st.fields.rl.text, "");
    const r = ok(evaluate(d, st).result);
    assert.equal(r.outputs.some((o) => o.key === "vout0"), false);
  });

  test("copy summary includes inputs, results with units and working", () => {
    const d = calculatorDef("ohms-law")!;
    const si = exampleSI(d, 0);
    const s = summarize(d, si, d.compute(si));
    assert.match(s, /Ohm's law/);
    assert.match(s, /V = 12 V/);
    assert.match(s, /R = 470 Ω/);
    assert.match(s, /Current = 25\.53 mA/);
    assert.match(s, /I = V \/ R = 12 V \/ 470 Ω = 25\.53 mA/);
  });
});
