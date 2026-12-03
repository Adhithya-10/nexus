// Breadboard connectivity, editing commands, view synchronisation, junctions vs crossings, undo/redo.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { boardHoles, busOf, holeAt, holesOnBus, railX } from "../circuit/board.ts";
import { addPart, addWire, deleteItems, duplicate, isSeated, moveBb, moveSch, removeFromBoard, rotate, schEndPos, schWirePath, setParam, setRef, tapWire } from "../circuit/edit.ts";
import { canRedo, canUndo, historyOf, push, redo, undo } from "../circuit/history.ts";
import { emptyDoc, type CircuitDoc } from "../circuit/model.ts";
import { bbPinPos, buildNetlist, netOf, ratsnest } from "../circuit/nets.ts";
import { holeById } from "../circuit/board.ts";
import { erc } from "../circuit/erc.ts";
import { TEMPLATES } from "../circuit/templates.ts";
import { solveDc } from "../sim/dc.ts";
import { circuit } from "./circuit-helpers.ts";

const posOf = (doc: CircuitDoc) => (e: Parameters<typeof schEndPos>[1]) => {
  if (e.t === "hole") {
    const h = holeById(e.hole);
    return h ? ([h.x, h.y] as [number, number]) : null;
  }
  if (e.t === "pin") {
    const p = doc.parts.find((x) => x.id === e.part);
    return p ? bbPinPos(p, e.pin) : null;
  }
  return null;
};

describe("breadboard topology", () => {
  test("830 points: 630 strip holes + 200 rail holes", () => {
    assert.equal(boardHoles().length, 830);
  });

  test("a–e of one column is one strip; f–j another; the channel separates them; columns are independent", () => {
    for (const r of "bcde") assert.equal(busOf(`${r}12`), busOf("a12"));
    for (const r of "ghij") assert.equal(busOf(`${r}12`), busOf("f12"));
    assert.notEqual(busOf("e12"), busOf("f12"), "nothing crosses the centre channel");
    assert.notEqual(busOf("a12"), busOf("a13"), "neighbouring columns are separate");
    assert.equal(holesOnBus(busOf("c40")!).length, 5);
  });

  test("rails: continuous by default, split at the middle when configured, four independent conductors", () => {
    assert.equal(busOf("tp1"), busOf("tp50"));
    assert.notEqual(busOf("tp1", true), busOf("tp50", true));
    assert.equal(busOf("tp25", true), busOf("tp1", true));
    assert.equal(busOf("tp26", true), busOf("tp50", true));
    assert.notEqual(busOf("tp1"), busOf("tn1"));
    assert.notEqual(busOf("tp1"), busOf("bp1"), "top and bottom + rails are not joined unless you add a jumper");
    assert.equal(holesOnBus(busOf("bn7")!).length, 50);
    assert.equal(railX(5) + 2, railX(6), "a blank pitch between groups of five");
  });

  test("hole lookup by position", () => {
    assert.equal(holeAt(14, 7)?.id, "e14");
    assert.equal(holeAt(14, 8), undefined, "no holes in the channel");
  });
});

describe("placement and seating", () => {
  test("a resistor dropped over free holes is seated and its leads join their strips", () => {
    let d = addPart(emptyDoc(), "resistor", { bb: { x: 10, y: 5, rot: 0 } }).doc;
    const r1 = d.parts[0].id;
    assert.ok(isSeated(d, r1));
    d = addPart(d, "resistor", { bb: { x: 14, y: 4, rot: 0 } }).doc; // b14: same strip as R1's c14
    const r2 = d.parts[1].id;
    const nl = buildNetlist(d);
    assert.equal(netOf(nl, r1, "2"), netOf(nl, r2, "1"), "same strip ⇒ same net, with no wire drawn");
    assert.notEqual(netOf(nl, r1, "1"), netOf(nl, r2, "2"));
  });

  test("a lead off the hole grid or on a used hole leaves the part unseated, with a reason", () => {
    const a = addPart(emptyDoc(), "resistor", { bb: { x: 10, y: 5, rot: 0 } });
    const b = addPart(a.doc, "resistor", { bb: { x: 10, y: 5, rot: 0 } });
    assert.equal(isSeated(b.doc, b.id!), false);
    assert.match(b.message!, /already used/);
    const c = addPart(emptyDoc(), "resistor", { bb: { x: 10, y: 6.5, rot: 0 } });
    assert.equal(isSeated(c.doc, c.id!), false);
    const across = addPart(emptyDoc(), "led", { bb: { x: 20, y: 7, rot: 90 } }); // e20 → (20,8): the channel
    assert.equal(isSeated(across.doc, across.id!), false);
  });

  test("a resistor turned to lie along one strip is flagged as bypassed", () => {
    const c = circuit().add("V1", "vsource").add("R0", "resistor").w("V1.pos", "R0.1").w("R0.2", "V1.neg").gnd("V1.neg");
    const r = addPart(c.doc, "resistor", { ref: "R9", bb: { x: 30, y: 3, rot: 90 } }); // a30 → e30: same strip
    assert.ok(isSeated(r.doc, r.id!));
    const d = addWire(r.doc, { t: "pin", part: c.id("V1"), pin: "pos" }, { t: "hole", hole: "b30" }, { bb: { colour: "#e5484d" } }).doc;
    assert.ok(erc(d).some((x) => x.code === "W-BYPASS" && /same breadboard strip/.test(x.message)));
  });

  test("rotation on the breadboard re-seats; rotation in the schematic does not touch connectivity", () => {
    const a = addPart(emptyDoc(), "resistor", { bb: { x: 10, y: 9, rot: 0 } });
    const before = buildNetlist(a.doc).nets.length;
    const s = rotate(a.doc, a.id!, "sch").doc;
    assert.equal(s.parts[0].sch.rot, 90);
    assert.equal(buildNetlist(s).nets.length, before);
    const b = rotate(a.doc, a.id!, "bb").doc; // f10 → (10,13) = j10: same strip, still seated
    assert.equal(b.parts[0].bb!.rot, 90);
    assert.ok(isSeated(b, a.id!));
    const pins = ["1", "2"].map((p) => bbPinPos(b.parts[0], p));
    assert.deepEqual(pins, [
      [10, 9],
      [10, 13],
    ]);
  });

  test("moving on the breadboard changes nets; moving in the schematic never does", () => {
    const c = TEMPLATES.find((t) => t.id === "divider")!.build();
    const r2 = c.parts.find((p) => p.ref === "R2")!;
    const key = (d: CircuitDoc) => buildNetlist(d).nets.map((n) => n.pins.length).join();
    assert.equal(key(moveSch(c, [r2.id], 10, 10)), key(c));
    const moved = moveBb(c, r2.id, { x: 40, y: 4, rot: 0 }).doc;
    assert.ok(isSeated(moved, r2.id));
    // R2 left column 14, but the schematic wire R1–R2 still joins them: the breadboard now shows a ratsnest line.
    assert.ok(ratsnest(moved, "bb", posOf(moved)).length > 0);
    const r = solveDc(moved);
    assert.ok(r.ok, "the electrical design is unchanged by the move");
  });

  test("removing a part from the board keeps its schematic connections", () => {
    const c = TEMPLATES.find((t) => t.id === "divider")!.build();
    const r2 = c.parts.find((p) => p.ref === "R2")!;
    const off = removeFromBoard(c, r2.id).doc;
    assert.equal(off.parts.find((p) => p.id === r2.id)!.bb, undefined);
    const r = solveDc(off);
    assert.ok(r.ok && Math.abs(r.nodes.find((n) => n.net === "VOUT")!.v! - (9 * 4700) / 14700) < 1e-9);
    assert.ok(erc(off).some((x) => x.code === "I-NOTBB"));
  });

  test("duplicate, delete, re-reference and parameter validation", () => {
    const a = addPart(emptyDoc(), "resistor", { sch: { x: 0, y: 0, rot: 0 } });
    const d = duplicate(a.doc, [a.id!]);
    assert.equal(d.doc.parts.length, 2);
    assert.equal(d.doc.parts[1].ref, "R2");
    assert.equal(setRef(d.doc, d.ids[0], "R1").ok, false, "references stay unique");
    assert.equal(setParam(d.doc, d.ids[0], "resistance", 0).ok, false, "0 Ω resistor is rejected");
    assert.equal(setParam(d.doc, d.ids[0], "resistance", 4700).ok, true);
    const gone = deleteItems(d.doc, { parts: [a.id!] });
    assert.deepEqual(gone.parts.map((p) => p.ref), ["R2"]);
  });

  test("deleting a part removes every link that touched it", () => {
    const c = TEMPLATES[0].build();
    const r1 = c.parts.find((p) => p.ref === "R1")!.id;
    const d = deleteItems(c, { parts: [r1] });
    assert.ok(d.links.every((l) => !((l.a.t === "pin" && l.a.part === r1) || (l.b.t === "pin" && l.b.part === r1))));
  });

  test("wires: one per hole, no self-loops, delete restores the split", () => {
    const c = circuit().add("R1", "resistor").add("R2", "resistor");
    const w = addWire(c.doc, { t: "pin", part: c.id("R1"), pin: "2" }, { t: "hole", hole: "a5" }, { bb: { colour: "#f5c542" } });
    assert.ok(w.ok);
    assert.equal(addWire(w.doc, { t: "pin", part: c.id("R2"), pin: "1" }, { t: "hole", hole: "a5" }, { bb: { colour: "#f5c542" } }).ok, false);
    assert.equal(addWire(w.doc, { t: "hole", hole: "a6" }, { t: "hole", hole: "a6" }).ok, false);
    const joined = addWire(w.doc, { t: "pin", part: c.id("R2"), pin: "1" }, { t: "hole", hole: "c5" }, { bb: { colour: "#f5c542" } }).doc;
    const nj = buildNetlist(joined);
    assert.equal(netOf(nj, c.id("R1"), "2"), netOf(nj, c.id("R2"), "1"), "a5 and c5 share a strip");
    const lid = joined.links[joined.links.length - 1].id;
    const split = buildNetlist(deleteItems(joined, { links: [lid] }));
    assert.notEqual(netOf(split, c.id("R1"), "2"), netOf(split, c.id("R2"), "1"));
  });
});

describe("schematic junctions and crossings", () => {
  // Two wires that cross geometrically: R1.1(−3,0)…R1.2 is horizontal; place a vertical wire through its middle.
  test("crossing wires are NOT connected; a tap creates a junction that IS", () => {
    const c = circuit().add("A", "resistor").add("B", "resistor").add("C", "resistor").add("D", "resistor").add("E", "resistor");
    let d = c.doc;
    const at = (ref: string, x: number, y: number, rot: 0 | 90 = 0) => {
      const id = c.id(ref);
      d = { ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, sch: { x, y, rot } } : p)) };
    };
    at("A", 0, 0); // pins (−3,0) (3,0)
    at("B", 20, 0); // pins (17,0) (23,0)
    at("C", 10, -10, 90); // pins (10,−13) (10,−7)
    at("D", 10, 10, 90); // pins (10,7) (10,13)
    const h = addWire(d, { t: "pin", part: c.id("A"), pin: "2" }, { t: "pin", part: c.id("B"), pin: "1" }, { sch: { points: [] } });
    const v = addWire(h.doc, { t: "pin", part: c.id("C"), pin: "2" }, { t: "pin", part: c.id("D"), pin: "1" }, { sch: { points: [] } });
    d = v.doc;
    const pathH = schWirePath(d, d.links.find((l) => l.id === h.id)!)!;
    const pathV = schWirePath(d, d.links.find((l) => l.id === v.id)!)!;
    assert.deepEqual(pathH, [
      [3, 0],
      [17, 0],
    ]);
    assert.deepEqual(pathV, [
      [10, -7],
      [10, 7],
    ]);
    let nl = buildNetlist(d);
    assert.notEqual(netOf(nl, c.id("A"), "2"), netOf(nl, c.id("C"), "2"), "geometry alone never connects");
    // Tap the horizontal wire at a grid point and run a tee from that junction to E.
    at("E", 6, 10, 90); // pins (6,7) (6,13)
    const t = tapWire(d, h.id!, 6, 0);
    assert.ok(t.ok);
    d = t.doc;
    d = addWire(d, { t: "node", node: t.id! }, { t: "pin", part: c.id("E"), pin: "1" }, { sch: { points: [] } }).doc;
    nl = buildNetlist(d);
    assert.equal(netOf(nl, c.id("A"), "2"), netOf(nl, c.id("E"), "1"), "the junction joins the tee");
    assert.equal(netOf(nl, c.id("A"), "2"), netOf(nl, c.id("B"), "1"), "the tapped wire still joins A and B");
    assert.notEqual(netOf(nl, c.id("A"), "2"), netOf(nl, c.id("C"), "2"), "the vertical wire is still only crossed, not joined");
    // Deleting the tee wire merges the two halves back into one wire and drops the junction.
    const tee = d.links[d.links.length - 1].id;
    const back = deleteItems(d, { links: [tee] });
    assert.equal(back.nodes.length, 0);
    assert.equal(back.links.filter((l) => l.sch).length, 2);
  });
});

describe("breadboard ↔ schematic synchronisation", () => {
  test("every template: the two views show identical nets, no ratsnest, ERC clean", () => {
    for (const t of TEMPLATES) {
      const d = t.build();
      assert.equal(ratsnest(d, "sch", (e) => schEndPos(d, e)).length, 0, `${t.id} schematic ratsnest`);
      assert.equal(ratsnest(d, "bb", posOf(d)).length, 0, `${t.id} breadboard ratsnest`);
      const bad = erc(d).filter((x) => x.severity !== "info");
      assert.deepEqual(bad.map((x) => x.message), [], t.id);
      assert.ok(solveDc(d).ok, t.id);
    }
  });

  test("breadboard-only connectivity equals schematic-only connectivity for the same circuit", () => {
    const full = TEMPLATES.find((t) => t.id === "wheatstone")!.build();
    const schOnly = { ...full, links: full.links.filter((l) => l.sch) };
    const bbOnly = { ...full, links: full.links.filter((l) => !l.sch) };
    const sig = (d: CircuitDoc) =>
      buildNetlist(d)
        .nets.map((n) => n.pins.map((p) => `${d.parts.find((x) => x.id === p.part)!.ref}.${p.pin}`).filter((s) => !s.startsWith("GND") && !s.startsWith("NL")).sort().join(","))
        .filter(Boolean)
        .sort()
        .join(" | ");
    assert.equal(sig(bbOnly), sig(schOnly));
    // With one view's wiring removed, that view shows exactly the missing connections as ratsnest.
    assert.ok(ratsnest(bbOnly, "sch", (e) => schEndPos(bbOnly, e)).length > 0);
    assert.ok(ratsnest(schOnly, "bb", posOf(schOnly)).length > 0);
  });

  test("a value edited in one view is the value in the other (one part record)", () => {
    const d = TEMPLATES.find((t) => t.id === "divider")!.build();
    const r2 = d.parts.find((p) => p.ref === "R2")!;
    const e = setParam(d, r2.id, "resistance", 10000).doc;
    const r = solveDc(e);
    assert.ok(r.ok && Math.abs(r.nodes.find((n) => n.net === "VOUT")!.v! - 4.5) < 1e-9);
  });
});

describe("undo / redo", () => {
  test("snapshots restore exact documents and clear the redo stack on a new edit", () => {
    const d0 = emptyDoc();
    let h = historyOf(d0);
    const d1 = addPart(d0, "resistor").doc;
    h = push(h, d1);
    const d2 = addPart(d1, "led").doc;
    h = push(h, d2);
    h = undo(h);
    assert.equal(h.present, d1);
    assert.ok(canRedo(h));
    h = redo(h);
    assert.equal(h.present, d2);
    h = undo(undo(h));
    assert.equal(h.present, d0);
    assert.equal(canUndo(h), false);
    h = push(h, addPart(d0, "capacitor").doc);
    assert.equal(canRedo(h), false);
  });
});
