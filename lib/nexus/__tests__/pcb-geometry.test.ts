import assert from "node:assert/strict";
import { test } from "node:test";

import { FOOTPRINTS, FOOTPRINT_OPTIONS, footprintById, footprintChoices } from "../pcb/footprints.ts";
import { coreDistance, edgeGap, padShape, pointInPolygon, pointSegment, segmentSegment, segmentShape, shapeGap, circleShape, toBoard, polygonIsSimple } from "../pcb/geometry.ts";
import { emptyPcb, validatePcbDoc, outlinePolygon } from "../pcb/model.ts";
import { getComponent } from "../components/index.ts";
import { specOf } from "../circuit/parts.ts";

const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const pad = (fpId: string, n: string) => footprintById(fpId)!.pads.find((p) => p.number === n)!;

// ---------- Footprint dimensions ----------

test("DIP-8: pad 1 at the origin, 2.54 mm pitch, 7.62 mm rows, pin 8 opposite pin 1, pad 1 square-ish", () => {
  const d = footprintById("DIP-8_W7.62mm")!;
  assert.equal(d.pads.length, 8);
  assert.deepEqual([pad(d.id, "1").x, pad(d.id, "1").y], [0, 0]);
  close(pad(d.id, "2").y - pad(d.id, "1").y, 2.54);
  close(pad(d.id, "4").y, 3 * 2.54);
  close(pad(d.id, "5").x, 7.62);
  close(pad(d.id, "5").y, 3 * 2.54);
  close(pad(d.id, "8").x, 7.62);
  close(pad(d.id, "8").y, 0);
  assert.equal(pad(d.id, "1").shape, "roundrect");
  assert.equal(pad(d.id, "2").shape, "circle");
  for (const p of d.pads) assert.equal(p.drill, 0.8);
  assert.match(d.reference, /JEDEC MS-001/);
});

test("DIP-14 and DIP-16 follow the same counter-clockwise numbering", () => {
  const d14 = footprintById("DIP-14_W7.62mm")!;
  close(pad(d14.id, "7").y, 6 * 2.54);
  close(pad(d14.id, "14").x, 7.62);
  close(pad(d14.id, "14").y, 0);
  const d16 = footprintById("DIP-16_W7.62mm")!;
  close(pad(d16.id, "9").y, 7 * 2.54);
  close(pad(d16.id, "9").x, 7.62);
});

test("TO-92 inline: 1.27 mm pitch, three pads, pad 1 rect", () => {
  const d = footprintById("TO-92_Inline")!;
  assert.deepEqual(
    d.pads.map((p) => p.number),
    ["1", "2", "3"],
  );
  close(pad(d.id, "2").x - pad(d.id, "1").x, 1.27);
  close(pad(d.id, "3").x - pad(d.id, "2").x, 1.27);
  assert.equal(pad(d.id, "1").shape, "rect");
  assert.match(d.reference, /TO-226AA/);
});

test("0805 and 0603 chip land patterns: centre spacing and pad sizes as cited", () => {
  const r = footprintById("R_0805_2012Metric")!;
  close(pad(r.id, "2").x - pad(r.id, "1").x, 1.825);
  assert.deepEqual([pad(r.id, "1").w, pad(r.id, "1").h], [1.025, 1.4]);
  assert.equal(pad(r.id, "1").layers, "F.Cu");
  const c = footprintById("C_0805_2012Metric")!;
  close(pad(c.id, "2").x - pad(c.id, "1").x, 1.9);
  const r6 = footprintById("R_0603_1608Metric")!;
  close(pad(r6.id, "2").x - pad(r6.id, "1").x, 1.65);
  for (const f of [r, c, r6]) assert.match(f.reference, /IPC-7351/);
});

test("Axial resistor pitches, LED pitch and polarity, terminal block pitch", () => {
  close(pad("R_Axial_DIN0207_P10.16mm", "2").x, 10.16);
  close(pad("R_Axial_DIN0207_P7.62mm", "2").x, 7.62);
  close(pad("LED_D5.0mm", "2").x, 2.54);
  assert.equal(pad("LED_D5.0mm", "1").shape, "rect");
  assert.match(footprintById("LED_D5.0mm")!.orientation, /pad 1 \(square\) is the cathode/);
  close(pad("TerminalBlock_MKDS-1,5-2-5.08", "2").x, 5.08);
  close(pad("CP_Radial_D5.0mm_P2.00mm", "2").x, 2.0);
  close(pad("CP_Radial_D6.3mm_P2.50mm", "2").x, 2.5);
  close(pad("PinHeader_1x08_P2.54mm", "8").y, 7 * 2.54);
});

test("Every footprint has a reference, a verified note, numbered unique pads and a courtyard that contains its pads", () => {
  for (const f of FOOTPRINTS) {
    assert.ok(f.reference.length > 20, f.id);
    assert.ok(f.verified.length > 10, f.id);
    assert.equal(new Set(f.pads.map((p) => p.number)).size, f.pads.length, f.id);
    for (const p of f.pads) {
      if (f.mount === "tht") assert.ok(p.drill && p.drill < Math.min(p.w, p.h), `${f.id} pad ${p.number}`);
      assert.ok(p.x - p.w / 2 >= f.courtyard.x0 && p.x + p.w / 2 <= f.courtyard.x1, f.id);
      assert.ok(p.y - p.h / 2 >= f.courtyard.y0 && p.y + p.h / 2 <= f.courtyard.y1, f.id);
    }
  }
});

test("Pin maps: every mapped pin exists on the part and every pad on the footprint; transistor maps follow the component data", () => {
  for (const [kind, ch] of Object.entries(FOOTPRINT_OPTIONS)) {
    if (ch.kind !== "mapped") continue;
    const spec = specOf(kind)!;
    for (const o of ch.options) {
      const d = footprintById(o.footprint)!;
      assert.ok(d, o.footprint);
      assert.deepEqual(Object.keys(o.pinMap).sort(), spec.pins.map((p) => p.id).sort(), `${kind} ${o.footprint}`);
      for (const padN of Object.values(o.pinMap)) assert.ok(d.pads.some((p) => p.number === padN), `${kind} ${padN}`);
      assert.equal(new Set(Object.values(o.pinMap)).size, Object.values(o.pinMap).length);
    }
  }
  const npn = footprintChoices("npn");
  assert.equal(npn.kind, "mapped");
  if (npn.kind === "mapped") assert.deepEqual(npn.options[0].pinMap, { emitter: "1", base: "2", collector: "3" });
  const bjt = getComponent("bjt-2n3904")!;
  assert.equal(String(bjt.terminals.find((t) => t.id === "collector")!.pin), "3");
  const nmos = footprintChoices("nmos");
  if (nmos.kind === "mapped") assert.deepEqual(nmos.options[0].pinMap, { source: "1", gate: "2", drain: "3" });
  const t555 = footprintChoices("ne555");
  if (t555.kind === "mapped") assert.equal(t555.options[0].pinMap["8"], "8");
  const led = footprintChoices("led");
  if (led.kind === "mapped") assert.deepEqual(led.options[0].pinMap, { anode: "2", cathode: "1" });
  assert.equal(footprintChoices("ground").kind, "net-only");
  assert.equal(footprintChoices("pmos").kind, "unmapped");
  assert.equal(footprintChoices("esp32").kind, "unmapped");
  assert.equal(footprintChoices("no-such-kind").kind, "unmapped");
});

// ---------- Geometry ----------

test("point–segment and segment–segment distances match hand values", () => {
  close(pointSegment([0, 1], [-1, 0], [1, 0]).d, 1);
  close(pointSegment([3, 4], [0, 0], [0, 0]).d, 5);
  close(pointSegment([2, 1], [-1, 0], [1, 0]).d, Math.SQRT2);
  close(segmentSegment([0, 0], [2, 0], [1, -1], [1, 1]).d, 0); // crossing
  close(segmentSegment([0, 0], [2, 0], [0, 3], [2, 3]).d, 3); // parallel
});

test("segment–segment: the nearest pair is endpoint to interior when that is closest", () => {
  // a: (0,0)-(1,1); b: (3,0)-(4,0). Closest: (1,1) to (3,0) = √5; (0,0)… projections onto b clamp to (3,0).
  close(segmentSegment([0, 0], [1, 1], [3, 0], [4, 0]).d, Math.sqrt(5));
  // collinear overlap
  close(segmentSegment([0, 0], [2, 0], [1, 0], [3, 0]).d, 0);
  // T: endpoint on interior
  close(segmentSegment([0, 0], [2, 0], [1, 0], [1, 5]).d, 0);
});

test("point in polygon, including boundary and a concave L shape", () => {
  const L: Array<[number, number]> = [
    [0, 0],
    [4, 0],
    [4, 1],
    [1, 1],
    [1, 4],
    [0, 4],
  ];
  assert.ok(pointInPolygon([0.5, 3], L));
  assert.ok(!pointInPolygon([3, 3], L));
  assert.ok(pointInPolygon([4, 0.5], L)); // on the edge
  assert.ok(polygonIsSimple(L));
  assert.ok(!polygonIsSimple([[0, 0], [2, 2], [2, 0], [0, 2]]));
});

test("circle pad to trace gap: centre distance − radius − half width", () => {
  const g = shapeGap(circleShape([0, 0], 1.6), segmentShape([-5, 2], [5, 2], 0.3));
  close(g.gap, 2 - 0.8 - 0.15);
  close(g.at[0], 0);
});

test("rect pad gaps, including a corner (diagonal) and rotation by 90°", () => {
  const fp = { x: 10, y: 10, rot: 0 as const };
  const rect = { number: "1", x: 0, y: 0, shape: "rect" as const, w: 2, h: 1, layers: "F.Cu" as const };
  // Point 3 mm right of the centre: gap to the right edge (x = 11) is 2.
  close(shapeGap(padShape(fp, rect), circleShape([13, 10], 0)).gap, 2);
  // Point diagonal from the corner (11, 10.5) by (3, 4): gap 5.
  close(shapeGap(padShape(fp, rect), circleShape([14, 14.5], 0)).gap, 5);
  // Rotated 90°: the 2 mm side is now vertical, so the right edge is at x = 10.5.
  close(shapeGap(padShape({ ...fp, rot: 90 }, rect), circleShape([13, 10], 0)).gap, 2.5);
  // Overlap is negative.
  assert.ok(shapeGap(padShape(fp, rect), circleShape([10, 10], 0.2)).gap < 0);
});

test("roundrect and oval pads use their corner radius exactly", () => {
  const fp = { x: 0, y: 0, rot: 0 as const };
  const rr = { number: "1", x: 0, y: 0, shape: "roundrect" as const, w: 2, h: 2, rratio: 0.25, layers: "F.Cu" as const };
  // Corner radius 0.5, core square ±0.5; point at (3,3): distance from (0.5,0.5) is 2.5√2, minus 0.5.
  close(shapeGap(padShape(fp, rr), circleShape([3, 3], 0)).gap, 2.5 * Math.SQRT2 - 0.5);
  const ov = { number: "1", x: 0, y: 0, shape: "oval" as const, w: 1.05, h: 1.5, layers: "F.Cu" as const };
  // Vertical capsule: core (0,±0.225), r 0.525. Point straight above at y = −2: gap 2 − 0.225 − 0.525.
  close(shapeGap(padShape(fp, ov), circleShape([0, -2], 0)).gap, 2 - 0.75);
});

test("footprint rotation maps local pad positions clockwise on screen", () => {
  assert.deepEqual(toBoard({ x: 5, y: 5, rot: 90 }, [2.54, 0]), [5, 7.54]);
  assert.deepEqual(toBoard({ x: 5, y: 5, rot: 180 }, [2.54, 0]), [5 - 2.54, 5]);
  assert.deepEqual(toBoard({ x: 5, y: 5, rot: 270 }, [2.54, 0]), [5, 5 - 2.54]);
});

test("polygon–polygon distance and containment", () => {
  const a = { kind: "polygon" as const, pts: [[0, 0], [1, 0], [1, 1], [0, 1]] as Array<[number, number]> };
  const b = { kind: "polygon" as const, pts: [[3, 0], [4, 0], [4, 1], [3, 1]] as Array<[number, number]> };
  close(coreDistance(a, b).d, 2);
  const inner = { kind: "point" as const, p: [0.5, 0.5] as [number, number] };
  close(coreDistance(a, inner).d, 0);
});

test("edge gap: inside, near the edge, and outside", () => {
  const poly = outlinePolygon({ kind: "rect", x: 0, y: 0, w: 10, h: 10 });
  const g = edgeGap(circleShape([1, 5], 1), poly);
  assert.ok(g.inside);
  close(g.gap, 0.5);
  const out = edgeGap(circleShape([12, 5], 1), poly);
  assert.ok(!out.inside);
});

// ---------- Model ----------

test("emptyPcb validates; bad docs are rejected with reasons", () => {
  assert.deepEqual(validatePcbDoc(emptyPcb("t", new Date("2026-01-01T00:00:00Z"))), []);
  assert.ok(validatePcbDoc(null).length > 0);
  const d = emptyPcb();
  assert.ok(validatePcbDoc({ ...d, units: "in" }).some((m) => /units/.test(m)));
  assert.ok(validatePcbDoc({ ...d, outline: { kind: "rect", x: 0, y: 0, w: -1, h: 5 } }).some((m) => /outline/.test(m)));
  assert.ok(validatePcbDoc({ ...d, traces: [{ id: "t", net: "A", layer: "In1.Cu", width: 0.3, a: [0, 0], b: [1, 0] }] }).some((m) => /layer/.test(m)));
  assert.ok(validatePcbDoc({ ...d, vias: [{ id: "v", net: "A", x: 0, y: 0, diameter: 0.4, drill: 0.6 }] }).some((m) => /drill/.test(m)));
  assert.ok(
    validatePcbDoc({ ...d, footprints: [{ id: "f", partId: "p", ref: "R1", value: "", footprint: "NOPE", x: 0, y: 0, rot: 45, side: "top" }] }).some((m) => /library/.test(m)),
  );
  assert.ok(validatePcbDoc({ ...d, nets: [{ name: "A", members: [{ fp: "missing", pad: "1" }] }] }).some((m) => /not on the board/.test(m)));
  assert.ok(validatePcbDoc({ ...d, schema: "nexus.circuit" }).some((m) => /schema/.test(m)));
});
