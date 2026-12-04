// Project format, import validation, v1 migration, persistence, BOM CSV and SPICE export.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { REFERENCE_CIRCUITS, exportProject } from "../build/netlist.ts";
import { buildNetlist } from "../circuit/nets.ts";
import {
  AUTOSAVE,
  bomCsv,
  bomRows,
  engNumber,
  exportProjectJson,
  importProjectJson,
  listLibrary,
  newProjectV2,
  readAutosave,
  saveToLibrary,
  writeAutosave,
  LIBRARY,
} from "../circuit/project.ts";
import { TEMPLATES } from "../circuit/templates.ts";
import { solveDc } from "../sim/dc.ts";
import { exportSpice, validateSpice } from "../sim/spice.ts";
import { encode } from "../storage.ts";
import { circuit } from "./circuit-helpers.ts";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

const divider = () => TEMPLATES.find((t) => t.id === "divider")!.build();

describe("project files", () => {
  test("export → import round-trips exactly and preserves connectivity and results", () => {
    const p = newProjectV2("Divider", divider(), new Date("2026-12-04T00:00:00Z"), "prj-test");
    const back = importProjectJson(exportProjectJson(p));
    assert.ok(back.ok);
    assert.deepEqual(back.project, p);
    const a = solveDc(p.circuit);
    const b = solveDc(back.project.circuit);
    assert.ok(a.ok && b.ok);
    assert.deepEqual(a.nodes, b.nodes);
  });

  test("invalid files are rejected with reasons, never half-imported", () => {
    const cases: Array<[string, RegExp]> = [
      ["not json", /Not valid JSON/],
      ["[]", /not a JSON object/],
      [JSON.stringify({ schema: "kicad", version: 2 }), /Not a NEXUS project/],
      [JSON.stringify({ schema: "nexus.project", version: 99 }), /newer NEXUS/],
    ];
    for (const [text, re] of cases) {
      const r = importProjectJson(text);
      assert.equal(r.ok, false);
      assert.match((r as unknown as { errors: string[] }).errors.join(" "), re);
    }
    const p = JSON.parse(exportProjectJson(newProjectV2("x", divider())));
    const broken = structuredClone(p);
    broken.circuit.parts[1].kind = "flux-capacitor";
    broken.circuit.links.push({ id: "zz", kind: "wire", a: { t: "pin", part: "nope", pin: "1" }, b: { t: "hole", hole: "z99" } });
    broken.circuit.parts[2].params.resistance = -1;
    const r = importProjectJson(JSON.stringify(broken));
    assert.equal(r.ok, false);
    const msg = (r as unknown as { errors: string[] }).errors.join("\n");
    assert.match(msg, /flux-capacitor/);
    assert.match(msg, /missing part "nope"/);
    assert.match(msg, /unknown hole "z99"/);
    const dupHole = structuredClone(p);
    const seat = dupHole.circuit.links.find((l: { kind: string }) => l.kind === "seat");
    dupHole.circuit.links.push({ ...seat, id: "dup" });
    assert.match((importProjectJson(JSON.stringify(dupHole)) as unknown as { errors: string[] }).errors.join(), /used twice/);
  });

  test("oversized circuits are refused before any part is validated", () => {
    const p = JSON.parse(exportProjectJson(newProjectV2("x", divider())));
    const huge = structuredClone(p);
    huge.circuit.parts = Array.from({ length: 401 }, (_, i) => ({ ...p.circuit.parts[0], id: `p${i}`, ref: `R${i}` }));
    huge.circuit.links = Array.from({ length: 2001 }, () => ({}));
    const r = importProjectJson(JSON.stringify(huge));
    assert.equal(r.ok, false);
    const msg = (r as unknown as { errors: string[] }).errors.join("\n");
    assert.match(msg, /401 parts; NEXUS opens at most 400/);
    assert.match(msg, /2001 wires; NEXUS opens at most 2000/);
    assert.doesNotMatch(msg, /parts\[/); // stopped before per-part checks
  });

  test("version 1 netlist files migrate to version 2", () => {
    const v1 = REFERENCE_CIRCUITS[0].circuit;
    const text = exportProject({ schema: "nexus.project", version: 1, id: "old", name: "Old", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", circuits: [v1] });
    const r = importProjectJson(text);
    assert.ok(r.ok, r.ok ? "" : r.errors.join());
    assert.equal(r.project.version, 2);
    assert.deepEqual(r.project.circuit.parts.map((p) => p.ref).sort(), ["GND1", "D1", "R1", "U1"].sort());
    // Connectivity survives: R1.2 and D1.anode share a net.
    const nl = buildNetlist(r.project.circuit);
    const id = (ref: string) => r.project.circuit.parts.find((p) => p.ref === ref)!.id;
    assert.equal(nl.ofPin.get(`p:${id("R1")}.2`), nl.ofPin.get(`p:${id("D1")}.anode`));
    assert.ok(r.notes.length > 0);
  });
});

describe("local persistence", () => {
  test("save, list, reopen; corrupt entries are dropped without losing the rest", () => {
    const s = mem();
    const a = saveToLibrary(s, newProjectV2("A", divider(), new Date("2026-12-01T00:00:00Z"), "a"), new Date("2026-12-01T00:00:00Z"));
    saveToLibrary(s, newProjectV2("B", TEMPLATES[0].build(), new Date("2026-12-02T00:00:00Z"), "b"), new Date("2026-12-02T00:00:00Z"));
    assert.deepEqual(listLibrary(s).map((p) => p.name), ["B", "A"]);
    const raw = JSON.parse(s.m.get(LIBRARY.key)!);
    raw.data.projects.c = { schema: "nexus.project", version: 2, id: "c", name: "bad", circuit: { nonsense: true } };
    s.setItem(LIBRARY.key, JSON.stringify(raw));
    assert.deepEqual(listLibrary(s).map((p) => p.id).sort(), ["a", "b"]);
    assert.deepEqual(listLibrary(s).find((p) => p.id === "a")!.circuit, a.circuit);
  });

  test("autosave recovers the last state; garbage falls back to nothing", () => {
    const s = mem();
    assert.equal(readAutosave(s), null);
    const p = newProjectV2("Work", divider());
    writeAutosave(s, { project: p, savedAt: "2026-12-04T10:00:00Z", clean: false });
    assert.deepEqual(readAutosave(s)!.project, p);
    s.setItem(AUTOSAVE.key, "{oops");
    assert.equal(readAutosave(s), null);
    s.setItem(AUTOSAVE.key, encode(AUTOSAVE, { project: { schema: "nope" }, savedAt: "x", clean: true } as never));
    assert.equal(readAutosave(s), null);
  });
});

describe("exports", () => {
  test("BOM groups identical parts and counts jumpers and the board; CSV quotes per RFC 4180", () => {
    const rows = bomRows(TEMPLATES.find((t) => t.id === "wheatstone")!.build());
    const r1k = rows.find((r) => r.part === "Resistor" && r.value.startsWith("1kΩ "))!;
    assert.deepEqual(r1k.refs, ["R1", "R2", "R3"]);
    assert.equal(r1k.qty, 3);
    assert.ok(rows.some((r) => r.part === "Jumper wire" && r.qty === 7));
    assert.ok(rows.some((r) => r.part.startsWith("Solderless breadboard")));
    const csv = bomCsv(TEMPLATES.find((t) => t.id === "wheatstone")!.build());
    const lines = csv.split("\r\n");
    assert.equal(lines[0], "Qty,References,Part,Value,Library id,Simulation");
    assert.ok(lines.some((l) => l.includes('"')), "values containing commas are quoted");
    assert.ok(csv.endsWith("\r\n"));
    assert.equal(engNumber(4700), "4.7k");
    assert.equal(engNumber(1e-6), "1µ");
  });

  test("SPICE export validates for every template and maps nodes and sources correctly", () => {
    for (const t of TEMPLATES) {
      const s = exportSpice(t.build(), t.name);
      const v = validateSpice(s.text);
      assert.ok(v.ok, `${t.id}: ${v.errors.join("; ")}\n${s.text}`);
    }
    const s = exportSpice(divider(), "divider");
    assert.match(s.text, /^R1 N1 VOUT 10000$/m);
    assert.match(s.text, /^R2 VOUT 0 4700$/m);
    assert.match(s.text, /^V1 N1 0 DC 9$/m);
    assert.match(s.text, /\n\.op\n\.end\n$/);
  });

  test("SPICE: current source direction, diode models, switches and design-only parts", () => {
    const c = circuit()
      .add("I1", "isource", { current: 0.002 })
      .add("R1", "resistor")
      .add("D1", "led", { colour: "blue" })
      .add("S1", "switch", { closed: true })
      .add("Q1", "ne555")
      .w("I1.out", "R1.1")
      .w("R1.2", "S1.1")
      .w("S1.2", "D1.anode")
      .w("D1.cathode", "I1.in")
      .gnd("I1.in");
    const s = exportSpice(c.doc, "mix");
    assert.match(s.text, /^I1 0 N\d DC 0\.002$/m, "SPICE current flows n+ → n−, so n− is the NEXUS out terminal");
    assert.match(s.text, /^\.model D_LED_BLUE D\(IS=\S+ N=3 RS=10\)$/m);
    assert.match(s.text, /^V_S1 N\d+ N\d+ DC 0$/m, "a closed switch is a 0 V source whose name starts with V");
    assert.deepEqual(s.skipped, ["Q1"]);
    const v = validateSpice(s.text);
    assert.ok(v.ok, v.errors.join());
  });

  test("the SPICE validator rejects malformed netlists", () => {
    assert.equal(validateSpice("* t\nR1 a 0 1k\n.op\n.end\n").ok, false, "unit suffixes are outside the emitted grammar");
    assert.equal(validateSpice("* t\nD1 a 0 DX\nR1 a 0 1\n.op\n.end\n").ok, false, "undefined model");
    assert.equal(validateSpice("* t\nR1 a b 1\nR2 a b 1\n.op\n.end\n").ok, false, "no ground");
    assert.equal(validateSpice("* t\nR1 a 0 1\n.op\n").ok, false, "missing .end");
    assert.equal(validateSpice("* t\nR1 a 0 1\nR2 a 0 1\n.op\n.end\n").ok, true);
  });
});
