import { test } from "node:test";
import assert from "node:assert/strict";

import { QUIZZES, quizFor } from "../learn/quizzes.ts";
import { LESSONS } from "../registry.ts";
import { capacitorEnergy, rcCharge, rcTau, rlTau } from "../ac.ts";
import { decodeBands } from "../colour-code.ts";
import { ledSeriesResistor, parallelResistance, powerVR, seriesResistance, voltageDivider } from "../circuit.ts";
import { mosfetDrainCurrent } from "../learn/semiconductors.ts";
import { driftVelocity } from "../learn/fundamentals.ts";

const available = LESSONS.filter((l) => l.stage === "available");

test("every available lesson has 3–5 questions", () => {
  assert.equal(available.length, 10);
  for (const l of available) {
    const qs = quizFor(l.slug);
    assert.ok(qs.length >= 3 && qs.length <= 5, `${l.slug} has ${qs.length} questions`);
  }
});

test("quizzes exist only for available lessons", () => {
  for (const slug of Object.keys(QUIZZES)) assert.ok(available.some((l) => l.slug === slug), `${slug} is not an available lesson`);
});

test("answer indexes are valid, choices are distinct, text is present", () => {
  for (const [slug, qs] of Object.entries(QUIZZES)) {
    for (const q of qs) {
      assert.ok(q.choices.length >= 2, `${q.id}: too few choices`);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.choices.length, `${slug}/${q.id}: answer ${q.answer} out of range`);
      assert.equal(new Set(q.choices).size, q.choices.length, `${q.id}: duplicate choices`);
      assert.ok(q.prompt.trim().length > 0 && q.explanation.trim().length > 0, `${q.id}: empty text`);
    }
  }
});

test("question ids are unique across all quizzes", () => {
  const ids = Object.values(QUIZZES).flatMap((qs) => qs.map((q) => q.id));
  assert.equal(new Set(ids).size, ids.length);
});

// The numeric answers in the prompts, re-derived from the library.
const close = (a: number, b: number, rel = 1e-3) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${a} ≉ ${b}`);

test("numeric quiz answers agree with the library", () => {
  close(driftVelocity(1, 1e-6), 7.35e-5, 0.01); // vcr-4 ≈ 0.07 mm/s
  close(12 / 2400, 0.005); // ohm-1
  close(powerVR(12, 2400), 0.06); // ohm-2
  close(seriesResistance([100, 220, 330]), 650); // sp-1
  close(parallelResistance([1000, 1000]), 500); // sp-2
  close(voltageDivider(10, 1000, 4000).vout, 8); // sp-4
  const d = decodeBands(["yellow", "violet", "red", "gold"]); // rcc-1
  assert.ok(d.ok && d.value.ohms === 4700 && d.value.tolerance === 0.05);
  const d2 = decodeBands(["brown", "black", "black", "red", "brown"]); // rcc-2
  assert.ok(d2.ok && d2.value.ohms === 10000 && d2.value.tolerance === 0.01);
  close(rcTau(10e3, 100e-6), 1); // cap-1
  close(rcCharge(1, 1, 1), 0.632, 1e-3); // cap-2
  close(capacitorEnergy(470e-6, 12), 0.03384); // cap-3
  close(rlTau(0.1, 50), 0.002); // ind-1
  close(0.01 * 200, 2); // ind-2
  close(ledSeriesResistor(5, 2, 0.01), 300); // dio-1
  close(0.0258520 * Math.LN10, 0.0595, 0.01); // dio-2: ~60 mV/decade at n = 1
  close(mosfetDrainCurrent(3, 5, { vth: 2, k: 0.2 }).id, 0.1); // tr-4
});
