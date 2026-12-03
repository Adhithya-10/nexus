import assert from "node:assert/strict";
import { test } from "node:test";

import { COMPONENTS, getComponent } from "../components/index.ts";
import { COMPONENT_CATEGORIES, COMPONENT_IDS, COMPONENT_NAMES, LESSONS } from "../registry.ts";

test("every registry id has exactly one definition, and vice versa", () => {
  const ids = COMPONENTS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "duplicate definition ids");
  assert.deepEqual([...ids].sort(), [...COMPONENT_IDS].sort());
  for (const id of COMPONENT_IDS) assert.equal(COMPONENTS.filter((c) => c.id === id).length, 1, id);
});

test("names match the registry's display names", () => {
  for (const id of COMPONENT_IDS) assert.equal(getComponent(id)?.name, COMPONENT_NAMES[id], id);
});

test("schema and version are set; category is known", () => {
  const cats = new Set(COMPONENT_CATEGORIES.map((c) => c.id));
  for (const c of COMPONENTS) {
    assert.equal(c.schema, "nexus.component", c.id);
    assert.equal(c.version, 1, c.id);
    assert.ok(cats.has(c.category), `${c.id}: category ${c.category}`);
  }
});

test("content is present: summary, principle, terminals, applications, sources, tags", () => {
  for (const c of COMPONENTS) {
    assert.ok(c.summary.length > 20, c.id);
    assert.ok(c.principle.length >= 2, `${c.id} principle`);
    assert.ok(c.terminals.length >= 2, `${c.id} terminals`);
    assert.ok(c.applications.length >= 1, `${c.id} applications`);
    assert.ok(c.sources.length >= 1, `${c.id} sources`);
    assert.ok(c.tags.length >= 3, `${c.id} tags`);
    for (const s of c.sources) if (s.url) assert.match(s.url, /^https?:\/\//, `${c.id} source url`);
  }
});

test("terminal ids are unique within each part", () => {
  for (const c of COMPONENTS) {
    const ids = c.terminals.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length, `${c.id}: duplicate terminal ids`);
  }
});

test("board, sensor, display and electromechanical parts state their variant", () => {
  for (const c of COMPONENTS) {
    if (c.category === "development-board" || c.category === "sensor" || c.category === "display" || c.category === "electromechanical") {
      assert.ok(c.variant && c.variant.length > 10, `${c.id} needs a variant`);
    }
  }
});

test("parameter lists hold only their own condition, with unique ids per list", () => {
  for (const c of COMPONENTS) {
    for (const p of c.typical) assert.equal(p.condition, "typical", `${c.id}.${p.id}`);
    for (const p of c.recommended) assert.equal(p.condition, "recommended", `${c.id}.${p.id}`);
    for (const p of c.absoluteMax) assert.equal(p.condition, "absolute-max", `${c.id}.${p.id}`);
    for (const list of [c.typical, c.recommended, c.absoluteMax]) {
      const ids = list.map((p) => p.id);
      assert.equal(new Set(ids).size, ids.length, `${c.id}: duplicate parameter id`);
      for (const p of list) {
        for (const v of [p.min, p.typ, p.max]) if (v !== undefined) assert.ok(Number.isFinite(v), `${c.id}.${p.id}`);
        if (p.min !== undefined && p.max !== undefined) assert.ok(p.min <= p.max, `${c.id}.${p.id} min > max`);
        if (p.quantity === "temperature") assert.ok(p.unit, `${c.id}.${p.id} temperature needs a unit`);
        if (p.min === undefined && p.typ === undefined && p.max === undefined) assert.ok(p.note, `${c.id}.${p.id}: a value or a note`);
      }
    }
  }
});

test("parts without published absolute maximum ratings say so in verify", () => {
  for (const c of COMPONENTS) if (c.absoluteMax.length === 0) assert.ok(c.verify?.some((v) => /absolute maximum/i.test(v)), c.id);
});

test("related ids and lesson slugs resolve", () => {
  const lessons = new Set(LESSONS.map((l) => l.slug));
  for (const c of COMPONENTS) {
    for (const r of c.related ?? []) {
      assert.ok(getComponent(r), `${c.id}: related ${r}`);
      assert.notEqual(r, c.id);
    }
    for (const l of c.lessons ?? []) assert.ok(lessons.has(l), `${c.id}: lesson ${l}`);
  }
});

test("spice hooks on primitives name real terminals with the right prefix and node order", () => {
  const expect: Record<string, [string, string[]]> = {
    resistor: ["R", ["1", "2"]],
    capacitor: ["C", ["1", "2"]],
    inductor: ["L", ["1", "2"]],
    diode: ["D", ["anode", "cathode"]],
    led: ["D", ["anode", "cathode"]],
    "zener-diode": ["D", ["anode", "cathode"]],
    "bjt-2n3904": ["Q", ["collector", "base", "emitter"]],
    "mosfet-2n7000": ["M", ["drain", "gate", "source", "source"]],
  };
  for (const [id, [prefix, nodes]] of Object.entries(expect)) {
    const c = getComponent(id)!;
    assert.equal(c.spice?.prefix, prefix, id);
    assert.deepEqual(c.spice?.nodes, nodes, id);
    for (const n of c.spice!.nodes) assert.ok(c.terminals.some((t) => t.id === n), `${id}: spice node ${n}`);
  }
});
