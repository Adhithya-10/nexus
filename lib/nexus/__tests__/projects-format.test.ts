// Project format v3: migration from v1 and v2, round trip, validation with reasons, stale results, exports.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { REFERENCE_CIRCUITS, exportProject } from "../build/netlist.ts";
import { buildNetlist } from "../circuit/nets.ts";
import { exportProjectJson, importProjectJson, newProjectV2 } from "../circuit/project.ts";
import { TEMPLATES } from "../circuit/templates.ts";
import { setParam } from "../circuit/edit.ts";
import {
  currentResults,
  exportProjectV3Json,
  firmwareBundle,
  firmwareExports,
  fromV2,
  inferCategory,
  newProjectV3,
  notesMarkdown,
  parseProjectFile,
  pruneStaleResults,
  resultStatus,
  resultsWithStatus,
  simConfigExport,
  toV2,
  validateProjectV3,
  withResult,
  type ProjectV3,
} from "../projects/format.ts";

const T0 = new Date("2026-12-04T09:00:00.000Z");
const divider = () => TEMPLATES.find((t) => t.id === "divider")!.build();

const full = (): ProjectV3 => {
  const p = newProjectV3({ name: "Full", circuit: divider(), category: "embedded", difficulty: "advanced", tags: ["adc", "divider"], notes: "# Notes\n\nMeasure **VOUT**." }, T0);
  return withResult(
    {
      ...p,
      logic: { schema: "nexus.logic", version: 1, gates: [{ id: "g1", type: "nand" }] },
      firmware: { board: "esp32-devkitc-v4", files: [{ path: "src/main.ino", content: "void setup(){}\nvoid loop(){}\n", kind: "source" }, { path: "README.md", content: "Wiring notes", kind: "note" }], activeFile: "src/main.ino" },
      analyses: { dc: { auto: true }, ac: { start: 10, stop: 1e6, points: 50 }, active: "dc" },
      instruments: { scope: { timeDiv: 0.001 }, dmm: { loading: false } },
    },
    "dc",
    { nodes: [{ net: "VOUT", v: 2.877 }] },
    T0,
  );
};

describe("project format v3", () => {
  test("v2 → v3 keeps the circuit exactly and fills neutral library fields", () => {
    const v2 = newProjectV2("Divider", divider(), T0, "prj-v2");
    const r = parseProjectFile(exportProjectJson(v2), T0);
    assert.ok(r.ok, r.ok ? "" : r.errors.join());
    assert.equal(r.from, 2);
    assert.equal(r.project.version, 3);
    assert.deepEqual(r.project.circuit, v2.circuit);
    assert.equal(r.project.id, "prj-v2");
    assert.equal(r.project.createdAt, v2.createdAt);
    assert.equal(r.project.updatedAt, v2.updatedAt);
    assert.deepEqual(r.project.tags, []);
    assert.equal(r.project.favorite, false);
    assert.equal(r.project.notes, "");
    assert.equal(r.project.category, "analog");
    assert.deepEqual(validateProjectV3(r.project), []);
    // And back: the v2 projection is the original file.
    assert.deepEqual(toV2(r.project), v2);
  });

  test("v1 → v3 goes through the v1 migration and keeps connectivity", () => {
    const v1 = REFERENCE_CIRCUITS[0].circuit;
    const text = exportProject({ schema: "nexus.project", version: 1, id: "old", name: "Old", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", circuits: [v1] });
    const viaV2 = importProjectJson(text);
    const r = parseProjectFile(text, T0);
    assert.ok(r.ok && viaV2.ok);
    assert.equal(r.from, 1);
    assert.equal(r.project.version, 3);
    // Same circuit as the existing v1 → v2 migration (part ids are generated, so compare by reference and net).
    const shape = (c: typeof r.project.circuit) => {
      const ref = new Map(c.parts.map((x) => [x.id, x.ref]));
      const nl = buildNetlist(c);
      return {
        parts: c.parts.map((x) => `${x.ref}:${x.kind}:${JSON.stringify(x.params)}`).sort(),
        nets: nl.nets.map((n) => n.pins.map((e) => `${ref.get(e.part)}.${e.pin}`).sort().join("+")).sort(),
      };
    };
    assert.deepEqual(shape(r.project.circuit), shape(viaV2.project.circuit));
    const nl = buildNetlist(r.project.circuit);
    const id = (ref: string) => r.project.circuit.parts.find((p) => p.ref === ref)!.id;
    assert.equal(nl.ofPin.get(`p:${id("R1")}.2`), nl.ofPin.get(`p:${id("D1")}.anode`));
    assert.ok(r.notes.some((n) => /version 1/.test(n)));
  });

  test("a complete v3 project round-trips exactly", () => {
    const p = full();
    assert.deepEqual(validateProjectV3(p), []);
    const r = parseProjectFile(exportProjectV3Json(p));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.equal(r.from, 3);
    assert.deepEqual(r.project, p);
    assert.deepEqual(r.notes, []);
    // Unknown top-level fields are dropped with a note, not kept.
    const extra = parseProjectFile(JSON.stringify({ ...p, cloudSync: true }));
    assert.ok(extra.ok);
    assert.deepEqual(extra.project, p);
    assert.match(extra.notes.join(), /cloudSync/);
  });

  test("the Build editor's importer opens a v3 file as its circuit", () => {
    const p = full();
    const r = importProjectJson(exportProjectV3Json(p));
    assert.ok(r.ok, r.ok ? "" : r.errors.join());
    assert.equal(r.project.version, 2);
    assert.deepEqual(r.project.circuit, p.circuit);
    assert.match(r.notes.join(), /Project Hub/);
  });

  test("invalid and future files are rejected with reasons", () => {
    const reject = (text: string, re: RegExp) => {
      const r = parseProjectFile(text);
      assert.equal(r.ok, false, text.slice(0, 80));
      assert.match((r as { errors: ReadonlyArray<string> }).errors.join("\n"), re);
    };
    reject("{nope", /Not valid JSON/);
    reject("[1]", /not a JSON object/);
    reject(JSON.stringify({ schema: "kicad" }), /Not a NEXUS project/);
    reject(JSON.stringify({ schema: "nexus.project" }), /Missing project version/);
    reject(JSON.stringify({ schema: "nexus.project", version: 4 }), /newer NEXUS \(version 4\).*up to version 3/);
    const bad = JSON.parse(exportProjectV3Json(full()));
    bad.category = "quantum";
    bad.difficulty = 3;
    bad.tags = ["a", "A"];
    bad.favorite = "yes";
    bad.logic = { schema: "nexus.circuit", version: 1 };
    bad.firmware.board = "stm32";
    bad.firmware.files.push({ path: "../etc/passwd", content: "", kind: "source" }, { path: "src/main.ino", content: 1, kind: "binary" });
    bad.firmware.activeFile = "missing.ino";
    bad.analyses.noise = {};
    bad.analyses.active = "fft";
    bad.results.push({ kind: "dc", electricalKey: "", savedAt: "yesterday", data: 1 });
    bad.circuit.parts[0].kind = "flux-capacitor";
    bad.createdAt = "not a date";
    const msg = (parseProjectFile(JSON.stringify(bad)) as { errors: ReadonlyArray<string> }).errors.join("\n");
    for (const re of [/category must be/, /difficulty must be/, /duplicates/, /favorite/, /nexus\.logic/, /firmware\.board/, /"\.\.\/etc\/passwd"/, /content must be text/, /kind must be one of "source"/, /appears twice/, /activeFile/, /analyses\.noise/, /analyses\.active/, /more than one "dc"/, /electricalKey missing/, /savedAt/, /flux-capacitor/, /createdAt/])
      assert.match(msg, re);
  });

  test("opaque blocks must be plain JSON", () => {
    const p = full();
    assert.match(validateProjectV3({ ...p, analyses: { dc: { f: Infinity } } }).join(), /non-finite/);
    assert.match(validateProjectV3({ ...p, instruments: { scope: { at: new Date() } } }).join(), /plain JSON object/);
    assert.match(validateProjectV3({ ...p, instruments: { scope: [] } }).join(), /must be a JSON object/);
  });

  test("saved results are current only while the electrical key matches", () => {
    const p = full();
    assert.equal(resultsWithStatus(p)[0].status, "current");
    assert.equal(currentResults(p).length, 1);
    // A layout-only change (moving a part in the schematic) keeps the key.
    const moved: ProjectV3 = { ...p, circuit: { ...p.circuit, parts: p.circuit.parts.map((x, i) => (i === 0 ? { ...x, sch: { ...x.sch, x: x.sch.x + 4 } } : x)) } };
    assert.equal(resultStatus(moved, moved.results![0]), "current");
    // An electrical change makes it stale.
    const r1 = p.circuit.parts.find((x) => x.kind === "resistor")!;
    const changed: ProjectV3 = { ...p, circuit: setParam(p.circuit, r1.id, "resistance", 2200).doc };
    assert.equal(resultStatus(changed, changed.results![0]), "stale");
    assert.deepEqual(currentResults(changed), []);
    assert.equal(pruneStaleResults(changed).results, undefined);
    // Survives a save/load round trip with its status intact.
    const back = parseProjectFile(exportProjectV3Json(changed));
    assert.ok(back.ok);
    assert.equal(resultsWithStatus(back.project)[0].status, "stale");
  });

  test("exports: notes as Markdown, firmware files and bundle, simulation configuration", () => {
    const p = full();
    const md = notesMarkdown(p);
    assert.equal(md.filename, "full.notes.md");
    assert.equal(md.content, "# Notes\n\nMeasure **VOUT**.\n");
    assert.equal(notesMarkdown({ ...p, notes: "plain" }).content, "# Full\n\nplain\n");
    const files = firmwareExports(p);
    assert.deepEqual(files.map((f) => f.filename), ["src__main.ino", "README.md"]);
    const bundle = JSON.parse(firmwareBundle(p, T0)!.content);
    assert.equal(bundle.schema, "nexus.firmware-bundle");
    assert.equal(bundle.board, "esp32-devkitc-v4");
    assert.deepEqual(bundle.files, p.firmware!.files);
    const cfg = JSON.parse(simConfigExport(p, T0)!.content);
    assert.equal(cfg.schema, "nexus.sim-config");
    assert.deepEqual(cfg.analyses, p.analyses);
    assert.equal(typeof cfg.electricalKey, "string");
    const bare = newProjectV3({ name: "Bare" }, T0);
    assert.equal(firmwareBundle(bare), null);
    assert.equal(simConfigExport(bare), null);
  });

  test("category inference reads the parts", () => {
    assert.equal(inferCategory(divider()), "analog");
    const v2 = newProjectV2("x", divider());
    assert.equal(fromV2(v2).project.category, "analog");
    assert.equal(inferCategory(newProjectV3().circuit), "analog");
  });
});
