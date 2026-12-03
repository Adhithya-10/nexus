import { test } from "node:test";
import assert from "node:assert/strict";

import { PART_IDS, continueLesson, learnStats, lessonStatus, neighbours, nextUnfinished, partsReached, shouldAutoComplete } from "../learn/outline.ts";
import { WORKED_EXAMPLES, workedExampleFor } from "../learn/examples.ts";
import { LESSONS } from "../registry.ts";
import { updateLesson } from "../storage.ts";
import type { ProgressDoc } from "../models.ts";

const empty: ProgressDoc = { lessons: {} };

test("status, parts and auto-complete", () => {
  assert.equal(lessonStatus(undefined), "not-started");
  let doc = updateLesson(empty, "ohms-law", { visited: true }, new Date("2026-01-01T00:00:00Z"));
  assert.equal(lessonStatus(doc.lessons["ohms-law"]), "in-progress");
  doc = updateLesson(doc, "ohms-law", { parts: ["concept", "bogus"] });
  assert.equal(partsReached(doc.lessons["ohms-law"]), 1);
  doc = updateLesson(doc, "ohms-law", { parts: [...PART_IDS], quizBest: 0.6 });
  assert.equal(shouldAutoComplete(doc.lessons["ohms-law"]), false);
  doc = updateLesson(doc, "ohms-law", { quizBest: 0.8 });
  assert.equal(shouldAutoComplete(doc.lessons["ohms-law"]), true);
  doc = updateLesson(doc, "ohms-law", { completed: true });
  assert.equal(lessonStatus(doc.lessons["ohms-law"]), "completed");
  assert.equal(shouldAutoComplete(doc.lessons["ohms-law"]), false);
});

test("stats and continue use saved progress only", () => {
  const s0 = learnStats(empty, LESSONS);
  assert.equal(s0.available, 10);
  assert.equal(s0.planned, LESSONS.length - 10);
  assert.equal(s0.quizAverage, null);
  assert.equal(continueLesson(empty, LESSONS), undefined);
  assert.equal(nextUnfinished(empty, LESSONS)?.slug, "voltage-current-resistance");

  let doc = updateLesson(empty, "ohms-law", { visited: true, quizBest: 1 }, new Date("2026-01-01T00:00:00Z"));
  doc = updateLesson(doc, "inductors", { visited: true, quizBest: 0.5 }, new Date("2026-02-01T00:00:00Z"));
  doc = updateLesson(doc, "series-parallel", { visited: true, completed: true }, new Date("2026-03-01T00:00:00Z"));
  const s = learnStats(doc, LESSONS);
  assert.equal(s.visited, 3);
  assert.equal(s.completed, 1);
  assert.equal(s.quizzesTaken, 2);
  assert.equal(s.quizAverage, 0.75);
  assert.equal(continueLesson(doc, LESSONS)?.slug, "inductors"); // most recent incomplete
});

test("neighbours walk the available lessons in order", () => {
  assert.deepEqual(neighbours("voltage-current-resistance", LESSONS).prev, undefined);
  assert.equal(neighbours("voltage-current-resistance", LESSONS).next?.slug, "ohms-law");
  assert.equal(neighbours("logic-gates", LESSONS).next, undefined);
  assert.deepEqual(neighbours("op-amps", LESSONS), {});
});

test("every available lesson has a worked example with finite computed values", () => {
  for (const l of LESSONS.filter((x) => x.stage === "available")) {
    const ex = workedExampleFor(l.slug);
    assert.ok(ex, `${l.slug} has no worked example`);
    assert.ok(ex.steps.length >= 3, `${l.slug}: too few steps`);
    for (const [k, v] of Object.entries(ex.values)) assert.ok(Number.isFinite(v), `${l.slug}.${k} = ${v}`);
    assert.ok(!/NaN|undefined|—/.test(ex.answer), `${l.slug}: answer has a missing value: ${ex.answer}`);
  }
  assert.equal(Object.keys(WORKED_EXAMPLES).length, 10);
});

test("worked example values agree with hand calculations", () => {
  const near = (a: number, b: number, rel = 1e-3) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${a} ≉ ${b}`);
  const v = (slug: string) => workedExampleFor(slug)!.values;
  near(v("ohms-law").i, 9 / 470);
  near(v("series-parallel").rt, 232);
  near(v("kirchhoffs-laws").i3, -1e-3);
  assert.ok(Math.abs(v("kirchhoffs-laws").balance) < 1e-12);
  near(v("resistor-colour-codes").ohms, 220);
  near(v("resistor-colour-codes").encoded, 4700);
  near(v("capacitors-charging").t5, -Math.log(1 - 5 / 9));
  near(v("inductors").iInf, 0.24);
  near(v("diodes-leds").rE12, 220);
  near(v("transistors-mosfets").rb, 1800);
  assert.equal(v("logic-gates").agree, 1);
  assert.equal(v("logic-gates").v33High, 0);
});
