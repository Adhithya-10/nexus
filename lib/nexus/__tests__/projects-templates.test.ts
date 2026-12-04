// Phase 10 M4–M5: engineering templates (built from the engines' data, checked against the solvers) and the
// engineering report / exports.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { setParam } from "../circuit/edit.ts";
import { parseLogic } from "../digital/model.ts";
import { truthTable } from "../digital/sim.ts";
import { bode, findCrossing, findPeak, solveAc, type AcConfig } from "../sim/ac.ts";
import { solveDc } from "../sim/dc.ts";
import { solveTransient, type TranConfig } from "../sim/transient.ts";
import { exportProjectV3Json, parseProjectFile, validateProjectV3, withResult, type ProjectV3 } from "../projects/format.ts";
import { createProject, loadLibrary, addProject } from "../projects/library.ts";
import { firmwareBundle, firmwareExports, hexDataBytes, keyFingerprint, notesMarkdown, projectReport, projectReportHtml, simConfigExport } from "../projects/export.ts";
import { ENGINEERING_TEMPLATES, engineeringTemplateById, projectFromTemplate, templateLinks } from "../projects/templates.ts";

const NOW = new Date("2026-12-04T10:00:00Z");
const DB3 = -10 * Math.log10(2);
const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
const make = (id: string): ProjectV3 => {
  const p = projectFromTemplate(id, NOW);
  assert.ok(p, `template ${id}`);
  return p;
};

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
  };
}

describe("engineering templates", () => {
  test("nine templates with unique ids, covering every required engine", () => {
    const ids = ENGINEERING_TEMPLATES.map((t) => t.id);
    assert.deepEqual(ids, ["led-circuit", "voltage-divider", "wheatstone-bridge", "npn-led-switch", "rc-charging", "rc-lowpass", "series-rlc", "full-adder", "arduino-blink"]);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(projectFromTemplate("nope"), null);
  });

  test("each template is a valid v3 project with category, difficulty, notes (equation, expectations) and survives a file round trip", () => {
    for (const t of ENGINEERING_TEMPLATES) {
      const p = make(t.id);
      assert.deepEqual(validateProjectV3(p), [], t.id);
      assert.equal(p.category, t.category);
      assert.equal(p.difficulty, t.difficulty);
      assert.ok(p.tags.includes("template"));
      assert.match(p.notes, /## Governing equation/);
      assert.match(p.notes, /## What to expect/);
      assert.match(p.notes, /## Things to try/);
      assert.ok(t.summary.length > 20 && t.summary.length < 120, `${t.id} one-line summary`);
      const back = parseProjectFile(exportProjectV3Json(p), NOW);
      assert.ok(back.ok && back.from === 3, t.id);
      if (back.ok) assert.deepEqual(back.project, p);
    }
  });

  test("every call makes a new id; a name can be given", () => {
    const a = projectFromTemplate("voltage-divider", NOW)!;
    const b = projectFromTemplate("voltage-divider", NOW)!;
    assert.notEqual(a.id, b.id);
    assert.equal(projectFromTemplate("voltage-divider", NOW, { name: "  My divider " })!.name, "My divider");
  });

  test("every analog circuit solves DC with no error diagnostics; the digital one has no analog circuit", () => {
    for (const t of ENGINEERING_TEMPLATES) {
      const p = make(t.id);
      if (t.engine === "digital") {
        assert.equal(p.circuit.parts.length, 0);
        continue;
      }
      const r = solveDc(p.circuit);
      assert.ok(r.ok, `${t.id}: ${r.diagnostics.map((d) => d.message).join("; ")}`);
      assert.deepEqual(r.diagnostics.filter((d) => d.severity === "error"), [], t.id);
    }
  });

  test("DC answers: LED ≈ 9.37 mA, divider 2.8776 V, bridge −0.4545 V, NPN switch saturated, D13 LED ≈ 13.9 mA", () => {
    const dc = (id: string) => {
      const r = solveDc(make(id).circuit);
      assert.ok(r.ok);
      return r;
    };
    const led = dc("led-circuit");
    assert.ok(Math.abs(led.parts.find((x) => x.ref === "D1")!.i! - 9.371e-3) < 0.05e-3);
    const div = dc("voltage-divider");
    assert.ok(rel(div.nodes.find((n) => n.net === "VOUT")!.v!, (9 * 4.7) / 14.7) < 1e-6);
    const br = dc("wheatstone-bridge");
    const va = br.nodes.find((n) => n.net === "A")!.v!;
    const vb = br.nodes.find((n) => n.net === "B")!.v!;
    assert.ok(Math.abs(va - vb - (5 - 60 / 11)) < 1e-6);
    const q = dc("npn-led-switch").parts.find((x) => x.ref === "Q1")!;
    assert.equal(q.transistor?.region, "saturation");
    const d13 = dc("arduino-blink").parts.find((x) => x.ref === "D1")!;
    assert.ok(d13.i! > 13e-3 && d13.i! < 15e-3, `D13 LED ${d13.i}`);
    const r1 = make("arduino-blink").circuit.parts.find((x) => x.ref === "R1")!;
    assert.equal(r1.params.resistance, 220);
  });

  test("RC low-pass: the stored AC config runs and f_c ≈ 159.155 Hz", () => {
    const p = make("rc-lowpass");
    assert.equal(p.analyses?.active, "ac");
    const r = solveAc(p.circuit, p.analyses!.ac as unknown as AcConfig);
    assert.ok(r.ok, JSON.stringify(r.diagnostics));
    const b = bode(r, "VOUT")!;
    const fc = findCrossing(b.f, b.magDb, DB3)!;
    assert.ok(rel(fc, 1 / (2 * Math.PI * 1e-3)) < 1e-4, `fc ${fc}`);
    assert.ok(Math.abs(fc - 159.155) < 0.02);
  });

  test("series RLC: the stored AC config peaks at f₀ ≈ 1591.55 Hz with 0 dB", () => {
    const p = make("series-rlc");
    const r = solveAc(p.circuit, p.analyses!.ac as unknown as AcConfig);
    assert.ok(r.ok);
    const b = bode(r, "VOUT")!;
    const pk = findPeak(b.f, b.magDb)!;
    assert.ok(rel(pk.f, 1591.549) < 1e-3, `peak ${pk.f}`);
    assert.ok(Math.abs(pk.magDb) < 0.05);
  });

  test("RC charging: the stored transient config gives Vc(1 ms) ≈ 3.1606 V", () => {
    const p = make("rc-charging");
    assert.equal(p.analyses?.active, "tran");
    const cfg = p.analyses!.tran as unknown as TranConfig;
    const r = solveTransient(p.circuit, cfg);
    assert.ok(r.complete, JSON.stringify(r.diagnostics));
    const i = Math.round(1e-3 / cfg.tStep);
    assert.ok(Math.abs(r.time[i] - 1e-3) < 1e-12);
    assert.ok(rel(r.voltages.VC[i], 3.1606027941) < 1e-4, `Vc ${r.voltages.VC[i]}`);
  });

  test("full adder: the logic document parses and its truth table is a full adder", () => {
    const p = make("full-adder");
    const parsed = parseLogic(p.logic);
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    const d = p.analyses!.digital as { inputs: string[]; outputs: string[] };
    const tt = truthTable(parsed.doc, d.inputs, d.outputs);
    for (const row of tt.rows) {
      const n = row.in.reduce<number>((a, b) => a + b, 0);
      assert.deepEqual(row.out, [n % 2, n >= 2 ? 1 : 0]);
    }
  });

  test("Arduino blink: firmware for the Uno with sketch, assembly and a valid Intel HEX file; executable as the example says", () => {
    const p = make("arduino-blink");
    assert.equal(p.firmware?.board, "arduino-uno-r3");
    const hex = p.firmware!.files.find((f) => f.kind === "hex");
    assert.ok(hex && hex.path === "firmware.hex");
    assert.ok((hexDataBytes(hex.content) ?? 0) > 0);
    assert.ok(p.firmware!.files.some((f) => f.path === "sketch.ino"));
    assert.match(p.notes, /executable/);
  });

  test("links: Build for circuits, Simulate with lab and the engine example id, Embedded for firmware", () => {
    const href = (id: string) => templateLinks(engineeringTemplateById(id)!, "prj-x").map((l) => l.href);
    assert.deepEqual(href("voltage-divider"), ["/build?project=prj-x"]);
    assert.deepEqual(href("rc-lowpass"), ["/build?project=prj-x", "/simulate?lab=ac&example=ac-rc-lowpass"]);
    assert.deepEqual(href("rc-charging"), ["/build?project=prj-x", "/simulate?lab=tran&example=tran-rc-charge"]);
    assert.deepEqual(href("full-adder"), ["/simulate?lab=digital&example=full-adder"]);
    assert.deepEqual(href("arduino-blink"), ["/embedded?example=uno-blink&project=prj-x", "/build?project=prj-x"]);
  });

  test("creating from a template adds a separate library project each time", () => {
    const s = memStore();
    const a = addProject(s, projectFromTemplate("series-rlc", NOW)!, NOW);
    const b = addProject(s, projectFromTemplate("series-rlc", NOW)!, NOW);
    assert.ok(a.ok && b.ok);
    if (a.ok && b.ok) assert.notEqual(a.value.id, b.value.id);
    assert.ok(createProject(s, { name: "blank" }, NOW).ok);
    const lib = loadLibrary(s, NOW);
    assert.equal(lib.active.length, 3);
    const stored = lib.active.find((e) => a.ok && e.project.id === a.value.id)!;
    assert.ok(stored.project.analyses?.ac);
  });
});

describe("exports and engineering report", () => {
  test("report sections and correct divider voltages", () => {
    const p = make("voltage-divider");
    const md = projectReport(p, { now: NOW });
    for (const h of ["Project metadata", "Parts list (bill of materials)", "Part parameters", "Netlist", "DC operating point", "Node voltages", "Analysis configuration", "Saved results", "Simulation assumptions", "Firmware", "Project notes"]) assert.ok(md.includes(h), `section ${h}`);
    assert.match(md, /\| VOUT \| 2\.878 V \|/);
    assert.match(md, /\| N1 \| 9 V \|/);
    assert.match(md, /\| R1 \| Resistor \| 6\.122 V \| 612\.2 µA \|/);
    assert.match(md, /\| R2 \| Resistor \| 2\.878 V \| 612\.2 µA \|/);
    assert.match(md, /Resistance = 10k Ω/);
    assert.match(md, /\| VOUT \| [^|]*R1\.2[^|]*R2\.1|\| VOUT \| [^|]*R2\.1[^|]*R1\.2/);
    assert.match(md, /reltol 1e-6/);
    assert.match(md, /validated against NEXUS's own grammar checker only/);
    assert.match(md, /Diagnostics: none\./);
    assert.doesNotMatch(md, /STALE/);
  });

  test("a saved result is flagged stale once the circuit changes, and its values are not shown", () => {
    const p0 = withResult(make("voltage-divider"), "dc", { vout: 2.8776 }, NOW);
    assert.match(projectReport(p0, { now: NOW }), /\| CURRENT \|/);
    const r2 = p0.circuit.parts.find((x) => x.ref === "R2")!;
    const edit = setParam(p0.circuit, r2.id, "resistance", 10000);
    assert.ok(edit.ok);
    const p1 = { ...p0, circuit: edit.doc };
    const md = projectReport(p1, { now: NOW });
    assert.match(md, /\| STALE \|/);
    assert.match(md, /Warning:\*\* STALE: DC operating point was saved for a different circuit/);
    assert.match(md, /\| VOUT \| 4\.5 V \|/);
    assert.ok(md.includes(keyFingerprint(p0.results![0].electricalKey)));
    const html = projectReportHtml(p1, { now: NOW });
    assert.match(html, /<td class="stale">STALE<\/td>/);
  });

  test("transistor regions, firmware summary and logic summary appear where relevant", () => {
    assert.match(projectReport(make("npn-led-switch"), { now: NOW }), /\| Q1 \| NPN \| saturation \|/);
    const fw = projectReport(make("arduino-blink"), { now: NOW });
    assert.match(fw, /Board: Arduino Uno R3/);
    assert.match(fw, /firmware\.hex: Intel HEX, \d+ bytes of program data/);
    const lg = projectReport(make("full-adder"), { now: NOW });
    assert.match(lg, /Digital logic/);
    assert.match(lg, /Not computed: the project has no analog circuit/);
  });

  test("HTML report is self-contained and escapes project text", () => {
    const p = { ...make("led-circuit"), name: `<script>alert("x")</script>` };
    const html = projectReportHtml(p, { now: NOW });
    assert.ok(html.startsWith("<!doctype html>"));
    assert.ok(!html.includes("<script>"));
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /@media print/);
  });

  test("firmware files, bundle, sim config and notes exports", () => {
    const p = make("arduino-blink");
    const files = firmwareExports(p);
    assert.deepEqual(files.map((f) => f.filename).sort(), ["blink.asm", "firmware.hex", "notes.md", "sketch.ino"]);
    const bundle = JSON.parse(firmwareBundle(p, NOW)!.content);
    assert.equal(bundle.schema, "nexus.firmware-bundle");
    assert.equal(bundle.files.length, 4);
    const cfg = JSON.parse(simConfigExport(make("rc-charging"), NOW)!.content);
    assert.equal(cfg.analyses.tran.tStop, 5e-3);
    assert.match(notesMarkdown(p).content, /^# Arduino LED blink/);
  });
});
