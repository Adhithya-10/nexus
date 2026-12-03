import { test } from "node:test";
import assert from "node:assert/strict";

import { FROM_NAND, GATES, HC74_5V, classifyInput, evaluateGate, outputColumn, truthTable, type Bit, type GateId } from "../learn/logic.ts";

test("truth tables (A is the most significant input: rows 00, 01, 10, 11)", () => {
  const expected: Record<GateId, string> = { and: "0001", or: "0111", nand: "1110", nor: "1000", xor: "0110", xnor: "1001", not: "10" };
  for (const g of GATES) assert.equal(outputColumn(g.id), expected[g.id], g.id);
});

test("truth table rows list inputs in binary counting order", () => {
  assert.deepEqual(truthTable("and").map((r) => r.inputs.join("")), ["00", "01", "10", "11"]);
  assert.deepEqual(truthTable("not").map((r) => r.inputs.join("")), ["0", "1"]);
});

test("De Morgan: NAND = NOT A OR NOT B, NOR = NOT A AND NOT B", () => {
  for (const a of [0, 1] as Bit[])
    for (const b of [0, 1] as Bit[]) {
      assert.equal(evaluateGate("nand", a, b), evaluateGate("or", evaluateGate("not", a), evaluateGate("not", b)));
      assert.equal(evaluateGate("nor", a, b), evaluateGate("and", evaluateGate("not", a), evaluateGate("not", b)));
    }
});

test("every gate built from NAND matches the gate", () => {
  for (const g of GATES)
    for (const a of [0, 1] as Bit[])
      for (const b of [0, 1] as Bit[]) {
        const want = g.inputs === 1 ? evaluateGate(g.id, a) : evaluateGate(g.id, a, b);
        assert.equal(FROM_NAND[g.id].build(a, b), want, `${g.id}(${a},${b})`);
      }
  assert.equal(FROM_NAND.xor.count, 4);
});

test("74HC input thresholds at VCC = 5 V", () => {
  assert.equal(HC74_5V.vihMin, 3.5);
  assert.equal(HC74_5V.vilMax, 1.5);
  assert.equal(classifyInput(0), "low");
  assert.equal(classifyInput(1.5), "low");
  assert.equal(classifyInput(1.51), "undefined");
  assert.equal(classifyInput(2.5), "undefined");
  assert.equal(classifyInput(3.3), "undefined");
  assert.equal(classifyInput(3.5), "high");
  assert.equal(classifyInput(5), "high");
});
