// The engineering assistant's diagnose(): intentionally broken circuits, each finding checked against the solver's own
// numbers and hand calculations; proposals applied, re-solved and undone.

import assert from "node:assert/strict";
import { test } from "node:test";

import { setParam } from "../circuit/edit.ts";
import { historyOf, push, undo } from "../circuit/history.ts";
import { LED_MAX_CURRENT, numParam } from "../circuit/parts.ts";
import { templateById } from "../circuit/templates.ts";
import { LOGIC_SCHEMA, LOGIC_VERSION, type LogicDoc } from "../digital/model.ts";
import { COMPONENT_IDS, LESSONS } from "../registry.ts";
import { solveDc } from "../sim/dc.ts";
import { applyChange, diagnose, previewChange, type Finding } from "../assist/index.ts";
import { circuit } from "./circuit-helpers.ts";

const byCode = (fs: ReadonlyArray<Finding>, code: string) => fs.filter((f) => f.code === code);
const one = (fs: ReadonlyArray<Finding>, code: string) => {
  const m = byCode(fs, code);
  assert.equal(m.length, 1, `expected one ${code}, got ${fs.map((f) => f.code).join(", ")}`);
  return m[0];
};
const ev = (f: Finding, label: string) => f.evidence.find((e) => e.label === label)?.value;
const ledCurrent = (doc: Parameters<typeof solveDc>[0], ref = "D1") => {
  const r = solveDc(doc);
  assert.ok(r.ok);
  return r.parts.find((p) => p.ref === ref)!.i!;
};

const ledNoResistor = () => circuit().add("V1", "vsource", { voltage: 5 }).add("D1", "led", { colour: "red" }).w("V1.pos", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg");

test("LED straight across 5 V: confirmed over-current error with the solved current as evidence and a resistor proposal", () => {
  const c = ledNoResistor();
  const fs = diagnose({ doc: c.doc });
  const f = one(fs, "AS-LED-OVERCURRENT");
  assert.equal(f.severity, "error");
  assert.equal(f.certainty, "confirmed");
  const I = ledCurrent(c.doc);
  assert.ok(I > LED_MAX_CURRENT, `solver current ${I}`);
  assert.match(ev(f, "D1 current (solved)")!, /mA|A/);
  assert.ok(ev(f, "D1 current (solved)")!.startsWith(String(Number((I * 1e3).toPrecision(4)))));
  assert.equal(ev(f, "Next E24 value up"), "330 Ω");
  assert.ok(f.fix && f.fix.rewires?.[0].op === "insert-series-resistor");
  assert.ok(f.refs.lessons.includes("diodes-leds"));
  // The ERC heuristic W-LEDR is superseded by the computed finding.
  assert.equal(byCode(fs, "W-LEDR").length, 0);
});

test("apply the LED fix → re-solve: current in 5–20 mA; undo through history restores the identical doc and the finding", () => {
  const c = ledNoResistor();
  const before = c.doc;
  const f = one(diagnose({ doc: before }), "AS-LED-OVERCURRENT");
  const r = applyChange(before, f.fix!);
  assert.ok(r.ok, r.message);
  const I = ledCurrent(r.doc);
  assert.ok(I >= 0.005 && I <= 0.02, `I = ${I}`);
  assert.ok(I <= 0.01 + 1e-9, "E24 up keeps the current at or below the 10 mA target");
  const after = diagnose({ doc: r.doc });
  assert.equal(byCode(after, "AS-LED-OVERCURRENT").length, 0);

  let h = historyOf(before);
  h = push(h, r.doc);
  h = undo(h);
  assert.deepEqual(h.present, before);
  assert.deepEqual(diagnose({ doc: h.present }).map((x) => x.id), diagnose({ doc: before }).map((x) => x.id));
  assert.equal(byCode(diagnose({ doc: h.present }), "AS-LED-OVERCURRENT").length, 1);
});

test("LED template with R1 = 47 Ω: fix edits R1 (from 47 Ω) and the re-solved current is in range", () => {
  const doc0 = templateById("led-resistor")!.build();
  const r1 = doc0.parts.find((p) => p.ref === "R1")!;
  const doc = setParam(doc0, r1.id, "resistance", 47).doc;
  const f = one(diagnose({ doc }), "AS-LED-OVERCURRENT");
  assert.equal(f.fix!.edits[0].ref, "R1");
  assert.equal(f.fix!.edits[0].from, 47);
  const to = f.fix!.edits[0].to as number;
  assert.ok(to >= 270 && to <= 330, `proposed ${to}`);
  const p = previewChange(doc, f.fix!);
  assert.ok(p.ok);
  assert.ok(p.effects.some((e) => e.label === "I(D1)"));
  assert.equal(numParam(doc.parts.find((x) => x.ref === "R1")!, "resistance"), 47, "preview does not mutate");
  const I = ledCurrent(p.doc);
  assert.ok(I >= 0.005 && I <= 0.02);
});

test("a stale proposal is refused and the document is returned unchanged", () => {
  const doc0 = templateById("led-resistor")!.build();
  const r1 = doc0.parts.find((p) => p.ref === "R1")!;
  const doc = setParam(doc0, r1.id, "resistance", 47).doc;
  const f = one(diagnose({ doc }), "AS-LED-OVERCURRENT");
  const edited = setParam(doc, r1.id, "resistance", 68).doc;
  const r = applyChange(edited, f.fix!);
  assert.equal(r.ok, false);
  assert.equal(r.doc, edited);
  assert.match(r.message, /[Ss]tale/);
});

test("the LED-resistor template is clean: no LED findings at about 9 mA", () => {
  const fs = diagnose({ doc: templateById("led-resistor")!.build() });
  assert.equal(fs.filter((f) => f.code.startsWith("AS-LED")).length, 0, fs.map((f) => f.code).join(","));
  assert.equal(fs.filter((f) => f.severity === "error").length, 0);
});

test("missing ground: confirmed E-NOGND error naming the source", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 1000 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg");
  const f = one(diagnose({ doc: c.doc }), "E-NOGND");
  assert.equal(f.severity, "error");
  assert.equal(f.certainty, "confirmed");
  assert.match(f.suggestion, /V1/);
});

test("floating resistor terminal: W-OPEN for that resistor", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor").add("R2", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg").w("V1.pos", "R2.1").gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "W-OPEN");
  assert.deepEqual(f.parts, [c.id("R2")]);
  assert.equal(f.certainty, "confirmed");
  assert.match(f.explanation, /Lead 2/);
});

test("shorted supply (a wire across V1): confirmed E-VSHORT", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg").w("V1.pos", "V1.neg").gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "E-VSHORT");
  assert.equal(f.severity, "error");
  assert.equal(f.certainty, "confirmed");
  assert.equal(ev(f, "V1 voltage"), "5 V");
});

test("5 V and 3 V sources in parallel: E-VCONFLICT with both voltages and the 2 V mismatch", () => {
  const c = circuit()
    .add("V1", "vsource", { voltage: 5 })
    .add("V2", "vsource", { voltage: 3 })
    .add("R1", "resistor")
    .w("V1.pos", "V2.pos", "R1.1")
    .w("V1.neg", "V2.neg", "R1.2")
    .gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "E-VCONFLICT");
  assert.equal(ev(f, "V1 voltage"), "5 V");
  assert.equal(ev(f, "V2 voltage"), "3 V");
  assert.equal(ev(f, "KVL mismatch around the loop"), "2 V");
});

test("100 Ω across 9 V with a 0.25 W rating: P = 0.81 W by V·I, I²R and V²/R; fix proposes 2 W and changes no voltage", () => {
  const c = circuit().add("V1", "vsource", { voltage: 9 }).add("R1", "resistor", { resistance: 100, power: 0.25 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "AS-R-POWER");
  assert.equal(f.certainty, "confirmed");
  const ps = f.evidence.filter((e) => e.label === "P");
  assert.deepEqual(ps.map((e) => e.formula), ["V·I", "I²·R", "V²/R"]);
  assert.deepEqual(ps.map((e) => e.value), ["810 mW", "810 mW", "810 mW"]);
  const dc = solveDc(c.doc);
  assert.ok(dc.ok);
  const r = dc.parts.find((p) => p.ref === "R1")!;
  assert.ok(Math.abs(r.p! - 0.81) < 1e-9 && Math.abs(r.i! * r.i! * 100 - 0.81) < 1e-9 && Math.abs((r.v! * r.v!) / 100 - 0.81) < 1e-9);
  assert.deepEqual(f.fix!.edits.map((e) => [e.key, e.from, e.to]), [["power", 0.25, 2]]);
  const applied = applyChange(c.doc, f.fix!);
  assert.ok(applied.ok);
  assert.equal(byCode(diagnose({ doc: applied.doc }), "AS-R-POWER").length, 0);
  const dc2 = solveDc(applied.doc);
  assert.ok(dc2.ok);
  assert.deepEqual(dc2.nodes.map((n) => n.v), dc.nodes.map((n) => n.v));
});

test("reversed LED: potential AS-REVERSED warning with V_AK evidence; the swap fix makes it conduct", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 330 }).add("D1", "led").w("V1.pos", "R1.1").w("R1.2", "D1.cathode").w("D1.anode", "V1.neg").gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "AS-REVERSED");
  assert.equal(f.severity, "warning");
  assert.equal(f.certainty, "potential");
  assert.match(ev(f, "D1 V_AK (solved)")!, /^-/);
  const r = applyChange(c.doc, f.fix!);
  assert.ok(r.ok);
  const I = ledCurrent(r.doc);
  assert.ok(I > 0.008 && I < 0.01, `I = ${I}`);
});

test("a reverse-biased rectifier diode is only an info note (may be intended)", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor").add("D1", "diode").w("V1.pos", "R1.1").w("R1.2", "D1.cathode").w("D1.anode", "V1.neg").gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "AS-REVERSED");
  assert.equal(f.severity, "info");
  assert.equal(f.certainty, "potential");
});

test("555 timer: E-UNSUPPORTED (DC/AC/transient all no) and no duplicate I-DESIGN", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("U1", "ne555").add("R1", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
  const fs = diagnose({ doc: c.doc });
  const f = one(fs, "E-UNSUPPORTED");
  assert.equal(f.certainty, "confirmed");
  assert.match(f.evidence[0].value, /DC: no; AC: no; transient: no/);
  assert.equal(byCode(fs, "I-DESIGN").length, 0);
});

test("invalid parameter: E-PARAM with the bad value as evidence", () => {
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: -5 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
  const f = one(diagnose({ doc: c.doc }), "E-PARAM");
  assert.equal(f.severity, "error");
  assert.equal(ev(f, "R1 Resistance"), "-5");
});

test("a stale ctx.dc (from another circuit) is ignored and the doc is re-solved", () => {
  const bad = ledNoResistor().doc;
  const good = templateById("led-resistor")!.build();
  const fs = diagnose({ doc: good, dc: solveDc(bad) });
  assert.equal(byCode(fs, "AS-LED-OVERCURRENT").length, 0);
});

test("deterministic: same input → deep-equal findings, with or without a supplied DC result", () => {
  const doc = ledNoResistor().doc;
  const a = diagnose({ doc });
  const b = diagnose({ doc: structuredClone(doc) });
  const c = diagnose({ doc, dc: solveDc(doc) });
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
});

test("every reference points at a registry lesson or component that exists", () => {
  const lessons = new Set(LESSONS.map((l) => l.slug));
  const comps = new Set<string>(COMPONENT_IDS);
  for (const doc of [ledNoResistor().doc, templateById("npn-led-switch")!.build()]) {
    for (const f of diagnose({ doc })) {
      for (const l of f.refs.lessons) assert.ok(lessons.has(l), l);
      for (const x of f.refs.components) assert.ok(comps.has(x), x);
    }
  }
});

test("digital context: an undriven gate input and two drivers on one net become findings", () => {
  const digital: LogicDoc = {
    schema: LOGIC_SCHEMA,
    version: LOGIC_VERSION,
    id: "t",
    name: "t",
    elements: [
      { id: "a", kind: "input", ref: "A", pos: { x: 0, y: 0 } },
      { id: "b", kind: "input", ref: "B", pos: { x: 0, y: 0 } },
      { id: "u1", kind: "and", ref: "U1", pos: { x: 0, y: 0 } },
      { id: "y", kind: "output", ref: "Y", pos: { x: 0, y: 0 } },
    ],
    wires: [
      { id: "w1", a: { el: "a", pin: "Y" }, b: { el: "u1", pin: "A" } },
      { id: "w2", a: { el: "u1", pin: "Y" }, b: { el: "y", pin: "A" } },
      { id: "w3", a: { el: "b", pin: "Y" }, b: { el: "a", pin: "Y" } },
    ],
  };
  const fs = diagnose({ doc: templateById("led-resistor")!.build(), digital });
  assert.ok(byCode(fs, "D-FLOATIN").length >= 1, fs.map((f) => f.code).join(","));
  assert.equal(byCode(fs, "D-MULTIDRIVE").length, 1);
  assert.equal(byCode(fs, "D-MULTIDRIVE")[0].certainty, "confirmed");
});

test("Uno D2 wired to ESP32 GPIO21: potential logic-level warning from the component data (5 V vs 3.6 V max)", () => {
  const c = circuit().add("U1", "arduino-uno").add("U2", "esp32").w("U1.D2", "U2.GPIO21");
  const f = one(diagnose({ doc: c.doc }), "AS-LOGIC-LEVEL");
  assert.equal(f.certainty, "potential");
  assert.equal(ev(f, "Arduino Uno R3 I/O logic level (typical)"), "5 V");
  assert.equal(ev(f, "ESP32 VDD33 absolute maximum"), "3.6 V");
  // No claim where the data is missing: ESP32 GPIO to ESP32 GPIO is not flagged.
  const d = circuit().add("U1", "esp32").add("U2", "esp32").w("U1.GPIO4", "U2.GPIO21");
  assert.equal(byCode(diagnose({ doc: d.doc }), "AS-LOGIC-LEVEL").length, 0);
});
