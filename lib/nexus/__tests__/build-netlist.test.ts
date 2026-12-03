import assert from "node:assert/strict";
import { test } from "node:test";

import { bom, erc, exportProject, importProject, newProject, REFERENCE_CIRCUITS } from "../build/netlist.ts";
import { lookup } from "../components/index.ts";
import { decode, encode, PREFS, PROGRESS, RECENT, pushRecent, updateLesson, DEFAULT_PREFS } from "../storage.ts";
import { parseQuantity, formatSI } from "../units.ts";
import { search, searchIndex } from "../registry.ts";

const byId = (id: string) => REFERENCE_CIRCUITS.find((r) => r.circuit.id === id)!.circuit;

test("ERC: the reference blink circuit is clean", () => {
  const f = erc(byId("uno-blink"), lookup).filter((x) => x.severity !== "info");
  assert.deepEqual(f, []);
});

test("ERC: an LED driven without a resistor is flagged", () => {
  const f = erc(byId("uno-led-no-resistor"), lookup);
  assert.ok(f.some((x) => x.code === "W-LED" && x.refs.includes("D1")));
});

test("ERC: 5V tied to GND is a short", () => {
  const f = erc(byId("uno-divider-short"), lookup);
  assert.ok(f.some((x) => x.code === "E-SHORT"));
});

test("BOM groups identical parts and counts them", () => {
  const c = byId("uno-blink");
  const doubled = { ...c, instances: [...c.instances, { ref: "R2", component: "resistor", params: { resistance: 330 } }] };
  const lines = bom(doubled, lookup);
  const r = lines.find((l) => l.component === "resistor")!;
  assert.equal(r.quantity, 2);
  assert.deepEqual(r.refs, ["R1", "R2"]);
});

test("Project export/import round-trips and rejects future versions", () => {
  const p = newProject("p1", "Test", new Date("2026-01-01T00:00:00Z"));
  const back = importProject(exportProject(p));
  assert.ok(back.ok);
  assert.equal(importProject(JSON.stringify({ ...p, version: 99 })).ok, false);
  assert.equal(importProject("{nope").ok, false);
  assert.equal(importProject(JSON.stringify({ schema: "other" })).ok, false);
});

test("Versioned storage: invalid, corrupt and future data fall back safely", () => {
  assert.deepEqual(decode(PREFS, null), DEFAULT_PREFS);
  assert.deepEqual(decode(PREFS, "not json"), DEFAULT_PREFS);
  assert.deepEqual(decode(PREFS, JSON.stringify({ v: 2, data: { showGrid: false } })), DEFAULT_PREFS);
  const partial = decode(PREFS, JSON.stringify({ v: 1, data: { showGrid: false, digits: 9 } }));
  assert.equal(partial.showGrid, false);
  assert.equal(partial.digits, DEFAULT_PREFS.digits);
  assert.deepEqual(decode(PREFS, encode(PREFS, { ...DEFAULT_PREFS, density: "compact" })).density, "compact");
  assert.deepEqual(decode(PROGRESS, JSON.stringify({ v: 1, data: { lessons: { a: { quizBest: 7 } } } })).lessons.a.quizBest, null);
  assert.deepEqual(decode(RECENT, JSON.stringify({ v: 1, data: [{ kind: "page", id: "x", title: "X", href: "https://evil", at: "t" }] })), []);
});

test("Progress merge keeps the best quiz score and unions parts", () => {
  let d = updateLesson({ lessons: {} }, "ohms-law", { visited: true, parts: ["a"], quizBest: 0.8 });
  d = updateLesson(d, "ohms-law", { parts: ["b"], quizBest: 0.4 });
  assert.equal(d.lessons["ohms-law"].quizBest, 0.8);
  assert.deepEqual(d.lessons["ohms-law"].parts, ["a", "b"]);
  const r = pushRecent(pushRecent([], { kind: "page", id: "a", title: "A", href: "/a" }), { kind: "page", id: "a", title: "A", href: "/a" });
  assert.equal(r.length, 1);
});

test("Units: parse prefixes and RKM codes into SI; format with prefixes", () => {
  const v = (s: string, u = "") => {
    const r = parseQuantity(s, u);
    assert.ok(r.ok, s);
    return r.value;
  };
  assert.equal(v("4k7"), 4700);
  assert.equal(v("2.2µF", "F"), 2.2e-6);
  assert.equal(v("100m"), 0.1);
  assert.equal(v("1M"), 1e6);
  assert.equal(v("470R", "Ω"), 470);
  assert.equal(parseQuantity("", "").ok, false);
  assert.equal(parseQuantity("abc", "").ok, false);
  assert.equal(formatSI(0.02553, "A", 4).text, "25.53 mA");
  assert.equal(formatSI(999.97, "Ω", 3).text, "1.00 kΩ");
});

test("Registry search finds lessons, components and calculators", () => {
  const idx = searchIndex();
  assert.ok(search(idx, "ohm").some((h) => h.kind === "calculator"));
  assert.ok(search(idx, "ohm").some((h) => h.kind === "lesson"));
  assert.ok(search(idx, "esp32").some((h) => h.href === "/components/esp32-devkitc-v4"));
  assert.ok(search(idx, "qpsk").some((h) => h.href.startsWith("/simulate")));
});
