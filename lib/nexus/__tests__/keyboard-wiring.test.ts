// Keyboard wiring (Phase 14 M7): the Build inspector's "Connections" form connects a pin of the selected part to
// another part's pin with addWire(pin, pin, { sch: { points: [] } }). These tests run that exact edit on parts
// placed with no wires, as a keyboard user would, and check nets, the DC solution, refusals and undo.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { addPart, addWire } from "../circuit/edit.ts";
import { historyOf, push, undo } from "../circuit/history.ts";
import { emptyDoc, type CircuitDoc } from "../circuit/model.ts";
import { buildNetlist } from "../circuit/nets.ts";
import { solveDc } from "../sim/dc.ts";

function placeDivider() {
  let doc: CircuitDoc = emptyDoc();
  const ids: Record<string, string> = {};
  for (const [ref, kind, params] of [
    ["V1", "vsource", { voltage: 10 }],
    ["R1", "resistor", { resistance: 1000 }],
    ["R2", "resistor", { resistance: 1000 }],
    ["GND1", "ground", {}],
  ] as const) {
    const r = addPart(doc, kind, { ref, params });
    assert.ok(r.ok);
    doc = r.doc;
    ids[ref] = r.id!;
  }
  const pin = (s: string) => {
    const [ref, p] = s.split(".");
    return { t: "pin" as const, part: ids[ref], pin: p };
  };
  /** What pressing "Connect with a wire" does. */
  const connect = (d: CircuitDoc, a: string, b: string) => addWire(d, pin(a), pin(b), { sch: { points: [] } });
  return { doc, ids, connect };
}

describe("keyboard wiring from the inspector", () => {
  test("four connections made one at a time give the 5 V divider", () => {
    const { connect, ...c } = placeDivider();
    let doc = c.doc;
    for (const [a, b] of [
      ["V1.pos", "R1.1"],
      ["R1.2", "R2.1"],
      ["R2.2", "V1.neg"],
      ["V1.neg", "GND1.gnd"],
    ]) {
      const r = connect(doc, a, b);
      assert.ok(r.ok, `${a} → ${b}: ${r.message}`);
      doc = r.doc;
    }
    const nl = buildNetlist(doc);
    assert.equal(nl.uf.find(`p:${c.ids.R1}.2`), nl.uf.find(`p:${c.ids.R2}.1`), "R1.2 and R2.1 share a net");
    assert.notEqual(nl.uf.find(`p:${c.ids.R1}.1`), nl.uf.find(`p:${c.ids.R2}.1`));
    const s = solveDc(doc);
    assert.ok(s.ok);
    const mid = s.nodes.find((n) => n.v !== null && Math.abs(n.v - 5) < 1e-9);
    assert.ok(mid, "a node at 10 × 1k/(1k+1k) = 5 V");
  });

  test("the same connection twice is refused in words", () => {
    const { connect, doc } = placeDivider();
    const first = connect(doc, "V1.pos", "R1.1");
    assert.ok(first.ok);
    const again = connect(first.doc, "R1.1", "V1.pos");
    assert.equal(again.ok, false);
    assert.match(again.message ?? "", /already wired/);
  });

  test("a pin connected to itself is refused", () => {
    const { connect, doc } = placeDivider();
    const r = connect(doc, "R1.1", "R1.1");
    assert.equal(r.ok, false);
    assert.match(r.message ?? "", /two different ends/);
  });

  test("undo removes a keyboard-made wire", () => {
    const { connect, doc } = placeDivider();
    let h = historyOf(doc);
    const r = connect(doc, "V1.pos", "R1.1");
    h = push(h, r.doc);
    assert.equal(h.present.links.length, doc.links.length + 1);
    h = undo(h);
    assert.equal(h.present.links.length, doc.links.length);
  });
});
