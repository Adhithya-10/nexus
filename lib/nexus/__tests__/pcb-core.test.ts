// PCB studio (Phase 13): footprints, examples, connectivity, DRC (including intentional faults), sync, schema and
// exports re-read by NEXUS's own independent Gerber/Excellon reader (lib/nexus/pcb/parse.ts).

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { addPart, addWire } from "../circuit/edit.ts";
import { pinEnd, type CircuitDoc } from "../circuit/model.ts";
import { templateById } from "../circuit/templates.ts";
import { analyseConnectivity } from "../pcb/connectivity.ts";
import { runDrc } from "../pcb/drc.ts";
import { addTrace, addTracePath, addVia, deleteItems, moveFootprint, route45, setRules } from "../pcb/edit.ts";
import { PCB_EXAMPLES, pcbExampleById } from "../pcb/examples.ts";
import { allPcbExports, bomCsv, excellonFiles, exportPcbJson, gerberFiles, parsePcbJson, pcbSvg, placementCsv, padFlashes, drillHits } from "../pcb/export.ts";
import { FOOTPRINTS, FOOTPRINT_OPTIONS, footprintById, optionFor } from "../pcb/footprints.ts";
import { padCentre } from "../pcb/geometry.ts";
import { emptyPcb, validatePcbDoc, type PcbDoc } from "../pcb/model.ts";
import { parseExcellon, parseGerber } from "../pcb/parse.ts";
import { syncPcb } from "../pcb/sync.ts";

const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;
const led = () => pcbExampleById("pcb-led-resistor")!.build();
const codes = (d: PcbDoc) => runDrc(d).issues.map((i) => i.code);
const fpOf = (d: PcbDoc, ref: string) => d.footprints.find((f) => f.ref === ref)!;
const padAt = (d: PcbDoc, ref: string, pad: string) => {
  const fp = fpOf(d, ref);
  return padCentre(fp, footprintById(fp.footprint)!.pads.find((p) => p.number === pad)!);
};

describe("footprint library", () => {
  test("every footprint has a source reference, a verification note and unique pad numbers", () => {
    assert.ok(FOOTPRINTS.length >= 20);
    for (const f of FOOTPRINTS) {
      assert.ok(f.reference.length > 10, f.id);
      assert.ok(f.verified.length > 10, f.id);
      assert.equal(new Set(f.pads.map((p) => p.number)).size, f.pads.length, f.id);
      for (const p of f.pads) if (p.layers === "through") assert.ok(p.drill! > 0 && p.drill! < Math.min(p.w, p.h), `${f.id} pad ${p.number}`);
    }
  });
  test("DIP-8: 2.54 mm pitch, 7.62 mm rows, pin 1 top-left counting down then back up", () => {
    const d = footprintById("DIP-8_W7.62mm")!;
    const at = (n: string) => d.pads.find((p) => p.number === n)!;
    assert.deepEqual([at("1").x, at("1").y], [0, 0]);
    assert.ok(close(at("4").y, 3 * 2.54) && at("4").x === 0);
    assert.ok(close(at("5").x, 7.62) && close(at("5").y, 3 * 2.54));
    assert.ok(close(at("8").x, 7.62) && close(at("8").y, 0));
    assert.equal(at("1").drill, 0.8);
    assert.equal(footprintById("DIP-14_W7.62mm")!.pads.length, 14);
    assert.equal(footprintById("DIP-16_W7.62mm")!.pads.length, 16);
  });
  test("TO-92 inline pitch 1.27 mm; 0805 resistor pad centres 1.825 mm apart; axial resistor 10.16 mm", () => {
    const t = footprintById("TO-92_Inline")!.pads;
    assert.ok(close(Math.abs(t[1].x - t[0].x), 1.27) && close(Math.abs(t[2].x - t[1].x), 1.27));
    const r = footprintById("R_0805_2012Metric")!.pads;
    assert.ok(close(r[1].x - r[0].x, 1.825));
    assert.ok(r.every((p) => p.layers === "F.Cu" && p.drill === undefined));
    const ax = footprintById("R_Axial_DIN0207_P10.16mm")!.pads;
    assert.ok(close(Math.hypot(ax[1].x - ax[0].x, ax[1].y - ax[0].y), 10.16));
  });
  test("pin → pad maps are explicit: LED cathode = pad 1, 2N3904 E-B-C = 1-2-3, unverified parts stay unmapped", () => {
    assert.deepEqual(optionFor("led", "LED_D5.0mm")!.pinMap, { anode: "2", cathode: "1" });
    assert.deepEqual(optionFor("npn", "TO-92_Inline")!.pinMap, { emitter: "1", base: "2", collector: "3" });
    // Phase 14: pot (Bourns 3386P) and inductor (Vishay IM-1 axial) gained verified KiCad footprints; the rest stay unmapped.
    for (const k of ["pmos", "arduino-uno", "esp32", "isource"]) assert.equal(FOOTPRINT_OPTIONS[k].kind, "unmapped", k);
    assert.deepEqual(optionFor("pot", "Potentiometer_Bourns_3386P_Vertical")!.pinMap, { "1": "1", w: "2", "3": "3" });
    assert.deepEqual(optionFor("inductor", "L_Axial_L5.3mm_D2.2mm_P10.16mm_Horizontal_Vishay_IM-1")!.pinMap, { "1": "1", "2": "2" });
    const pot = footprintById("Potentiometer_Bourns_3386P_Vertical")!;
    assert.deepEqual(pot.pads.map((p) => [p.number, p.x, p.y, p.w, p.drill]), [["1", 0, 0, 1.44, 0.8], ["2", 2.54, -2.54, 1.44, 0.8], ["3", 0, -5.08, 1.44, 0.8]]);
    const ind = footprintById("L_Axial_L5.3mm_D2.2mm_P10.16mm_Horizontal_Vishay_IM-1")!;
    assert.deepEqual(ind.pads.map((p) => [p.number, p.x, p.y, p.w, p.drill]), [["1", 0, 0, 1.6, 0.8], ["2", 10.16, 0, 1.6, 0.8]]);
    assert.equal(FOOTPRINT_OPTIONS.ground.kind, "net-only");
    // Every mapped option's pads exist on its footprint.
    for (const [kind, c] of Object.entries(FOOTPRINT_OPTIONS)) {
      if (c.kind !== "mapped") continue;
      for (const o of c.options) {
        const pads = new Set(footprintById(o.footprint)!.pads.map((p) => p.number));
        for (const pad of Object.values(o.pinMap)) assert.ok(pads.has(pad), `${kind} ${o.footprint} pad ${pad}`);
      }
    }
  });
});

describe("verified PCB examples", () => {
  for (const ex of PCB_EXAMPLES) {
    test(`${ex.name}: built from the "${ex.template}" circuit, fully routed, 0 DRC issues`, () => {
      const { circuit, pcb } = ex.build();
      assert.deepEqual(validatePcbDoc(pcb), []);
      const drc = runDrc(pcb);
      assert.equal(drc.errors, 0, drc.issues.map((i) => i.message).join("; "));
      assert.equal(drc.warnings, 0);
      assert.equal(drc.connectivity.routing.complete, true);
      // Every simulated part (not ground or labels) has a footprint on the board, wired to the circuit's own nets.
      const physical = circuit.parts.filter((p) => p.kind !== "ground" && p.kind !== "label");
      assert.equal(pcb.footprints.length, physical.length);
      assert.deepEqual(pcb.unassigned, []);
      // Re-syncing with the same circuit changes nothing.
      assert.equal(syncPcb(pcb, circuit).report.unchanged, true);
    });
  }
});

describe("connectivity and DRC on intentional faults", () => {
  test("deleting a trace leaves its net unrouted with a ratsnest line", () => {
    const { pcb } = led();
    const r = deleteItems(pcb, [pcb.traces[0].id]);
    assert.ok(r.ok);
    const c = analyseConnectivity(r.doc);
    assert.equal(c.routing.complete, false);
    assert.ok(c.routing.unroutedConnections >= 1);
    assert.ok(c.ratsnest.length >= 1);
    assert.ok(codes(r.doc).includes("unrouted"));
  });
  test("a trace joining two different nets is reported as a short; deleting it clears the error", () => {
    const { pcb } = led();
    const a = padAt(pcb, "R1", "1");
    const b = padAt(pcb, "R1", "2");
    const r = addTracePath(pcb, { layer: "F.Cu", points: [a, [a[0], a[1] + 4], [b[0], a[1] + 4], b] });
    assert.ok(r.ok, r.message);
    const drc = runDrc(r.doc);
    assert.ok(drc.issues.some((i) => i.code === "short" && i.severity === "error"), drc.issues.map((i) => i.code).join());
    const fixed = deleteItems(r.doc, r.ids!);
    assert.equal(runDrc(fixed.doc).errors, 0);
  });
  test("a trace that stops short of a pad joins nothing (geometry decides, not appearance)", () => {
    const { pcb } = led();
    const t = pcb.traces[0];
    const without = deleteItems(pcb, [t.id]).doc;
    // Stop 1.5 mm before the original end point: outside the pad copper.
    const dx = t.b[0] - t.a[0];
    const dy = t.b[1] - t.a[1];
    const L = Math.hypot(dx, dy);
    const end: [number, number] = [t.b[0] - (dx / L) * 1.5, t.b[1] - (dy / L) * 1.5];
    const r = addTracePath(without, { layer: t.layer, net: t.net, width: t.width, points: [t.a, end] });
    assert.ok(r.ok);
    assert.equal(analyseConnectivity(r.doc).routing.complete, false);
  });
  test("clearance: a foreign trace 0.1 mm from a pad with a 0.2 mm rule is an error with the measured gap", () => {
    const { pcb } = led();
    const fp = fpOf(pcb, "R1");
    const pad = footprintById(fp.footprint)!.pads[0];
    const c = padCentre(fp, pad);
    const w = 0.3;
    const y = c[1] - pad.h / 2 - 0.1 - w / 2; // edge-to-edge gap 0.1 mm above pad 1
    const own = pcb.nets.find((n) => n.members.some((m) => m.fp === fp.id && m.pad === pad.number))!.name;
    const foreign = pcb.nets.find((n) => n.name !== own)!.name;
    const r = addTracePath(pcb, { layer: "F.Cu", net: foreign, width: w, points: [[c[0] - 3, y], [c[0] + 3, y]] });
    assert.ok(r.ok, r.message);
    const issue = runDrc(r.doc).issues.find((i) => i.code === "clearance");
    assert.ok(issue, "clearance issue expected");
    assert.ok(close(issue.measured!, 0.1, 1e-6), String(issue.measured));
    assert.equal(issue.required, pcb.rules.clearance);
  });
  test("minimum track width, via diameter, drill and annular ring", () => {
    const { pcb } = led();
    const narrow = setRules(pcb, { minTrackWidth: 0.5 });
    assert.ok(codes(narrow.doc).includes("track-width"));
    const v = addVia(pcb, { x: 30, y: 18, net: pcb.nets[0].name, diameter: 0.5, drill: 0.4 });
    assert.ok(v.ok, v.message);
    const c = codes(v.doc);
    assert.ok(c.includes("annular-ring"), c.join());
    assert.ok(c.includes("via-diameter"), c.join());
  });
  test("copper outside the board and a footprint moved off the edge", () => {
    const { pcb } = led();
    const out = addTracePath(pcb, { layer: "B.Cu", net: pcb.nets[0].name, width: 0.3, points: [[-5, -5], [-1, -5]] });
    assert.ok(codes(out.doc).includes("outside-board"));
    const moved = moveFootprint(pcb, fpOf(pcb, "R1").id, 200, 200);
    assert.ok(codes(moved.doc).includes("outside-board"));
  });
  test("parts with no verified footprint are reported as missing assignments", () => {
    let doc: CircuitDoc = templateById("led-resistor")!.build();
    // A generic P-MOSFET (pinouts differ between real parts) has no verified footprint. (Before Phase 14 this used a pot.)
    const r = addPart(doc, "pmos", { ref: "Q9" });
    doc = r.doc;
    const s = syncPcb(emptyPcb("x"), doc);
    assert.ok(s.report.unassigned.some((u) => u.ref === "Q9"));
    assert.ok(codes(s.doc).includes("missing-footprint"));
  });
  test("route45 makes 45°/orthogonal legs; addTracePath rejects arbitrary angles", () => {
    for (const [a, b] of route45([0, 0], [10, 3])) {
      const dx = Math.abs(b[0] - a[0]);
      const dy = Math.abs(b[1] - a[1]);
      assert.ok(dx < 1e-9 || dy < 1e-9 || close(dx, dy), `${dx},${dy}`);
    }
    const { pcb } = led();
    const net = pcb.nets[0].name;
    assert.equal(addTracePath(pcb, { layer: "F.Cu", net, points: [[1, 1], [4, 2]] }).ok, false);
    const t = addTrace(pcb, { layer: "F.Cu", net, from: [2, 2], to: [8, 4] });
    assert.ok(t.ok);
  });
});

describe("schematic → PCB synchronisation", () => {
  test("adding a resistor is reported as added; placement and routing of the rest are preserved", () => {
    const { circuit, pcb } = led();
    const r = addPart(circuit, "resistor", { ref: "R9", params: { resistance: 4700 } });
    const s = syncPcb(pcb, r.doc);
    assert.deepEqual(s.report.added.map((a) => a.ref), ["R9"]);
    for (const f of pcb.footprints) {
      const g = s.doc.footprints.find((x) => x.id === f.id)!;
      assert.deepEqual([g.x, g.y, g.rot], [f.x, f.y, f.rot]);
    }
    assert.equal(s.doc.traces.length, pcb.traces.length);
  });
  test("removing a part removes its footprint and reports, but never silently deletes, affected copper", () => {
    const { circuit, pcb } = led();
    const rPart = circuit.parts.find((p) => p.ref === "R1")!;
    const doc = { ...circuit, parts: circuit.parts.filter((p) => p.id !== rPart.id), links: circuit.links.filter((l) => !(l.a.t === "pin" && l.a.part === rPart.id) && !(l.b.t === "pin" && l.b.part === rPart.id)) };
    const s = syncPcb(pcb, doc);
    assert.deepEqual(s.report.removed.map((x) => x.ref), ["R1"]);
    assert.equal(s.doc.traces.length + s.doc.vias.length, pcb.traces.length + pcb.vias.length);
    assert.ok(s.report.tracesInvalidated.length >= 1);
    assert.ok(s.doc.traces.some((t) => t.invalid));
  });
  test("a wiring change in the schematic changes the netlist key and is detected", () => {
    const { circuit, pcb } = led();
    const extra = addPart(circuit, "resistor", { ref: "R5" });
    const w = addWire(extra.doc, pinEnd(extra.id!, "1"), pinEnd(circuit.parts.find((p) => p.ref === "R1")!.id, "1"));
    assert.ok(w.ok);
    const s = syncPcb(pcb, w.doc);
    assert.equal(s.report.unchanged, false);
    assert.notEqual(s.doc.netlistKey, pcb.netlistKey);
  });
});

describe("PCB document and exports", () => {
  test("schema validation rejects broken documents; JSON export round-trips exactly", () => {
    const { pcb } = led();
    assert.ok(validatePcbDoc({ ...pcb, units: "in" }).length > 0);
    assert.ok(validatePcbDoc({ ...pcb, version: 99 }).length > 0);
    assert.ok(validatePcbDoc({ ...pcb, traces: [{ ...pcb.traces[0], width: -1 }] }).length > 0);
    assert.ok(validatePcbDoc(null).length > 0);
    const back = parsePcbJson(exportPcbJson(pcb));
    assert.ok(back.ok);
    if (back.ok) assert.deepEqual(back.doc, pcb);
    assert.equal(parsePcbJson("{").ok, false);
  });
  for (const ex of PCB_EXAMPLES) {
    test(`${ex.name}: Gerber copper and Excellon drill re-read by the independent parser match the document`, () => {
      const { pcb } = ex.build();
      const files = gerberFiles(pcb, new Date(0));
      for (const f of files) {
        const g = parseGerber(f.content);
        assert.deepEqual(g.errors, [], f.filename);
        assert.equal(g.units, "mm");
        assert.deepEqual(g.format, { int: 4, dec: 6 });
        assert.ok(f.experimental);
      }
      for (const [layer, fn] of [["F.Cu", "Copper,L1,Top"], ["B.Cu", "Copper,L2,Bot"]] as const) {
        const g = parseGerber(files.find((f) => parseGerber(f.content).fileFunction === fn)!.content);
        const traces = pcb.traces.filter((t) => t.layer === layer);
        assert.equal(g.draws.length, traces.length);
        for (const t of traces) {
          const hit = g.draws.find((d) => close(d.from[0], t.a[0], 1e-6) && close(d.from[1], -t.a[1], 1e-6) && close(d.to[0], t.b[0], 1e-6) && close(d.to[1], -t.b[1], 1e-6));
          assert.ok(hit, `trace ${t.id}`);
          const ap = g.apertures.get(hit.ap)!;
          assert.equal(ap.shape, "C");
          assert.ok(close(ap.params[0], t.width, 1e-6));
        }
        // Every pad on this layer is flashed at its centre (roundrect pads as 6 flashes).
        const expected = pcb.footprints.flatMap((fp) => footprintById(fp.footprint)!.pads.filter((p) => p.layers === "through" || layer === "F.Cu").flatMap((p) => padFlashes(fp, p)));
        assert.equal(g.flashes.length, expected.length + pcb.vias.length);
        for (const e of expected) assert.ok(g.flashes.some((f) => close(f.x, e.at[0], 1e-6) && close(f.y, -e.at[1], 1e-6)));
      }
      const drl = excellonFiles(pcb, new Date(0));
      const holes = drillHits(pcb);
      const all = drl.map((f) => parseExcellon(f.content));
      for (const d of all) assert.deepEqual(d.errors, []);
      const hits = all.flatMap((d) => d.hits);
      assert.equal(hits.length, holes.plated.length + holes.nonPlated.length);
      for (const h of [...holes.plated, ...holes.nonPlated]) assert.ok(hits.some((x) => close(x.x, h.at[0], 1e-4) && close(x.y, -h.at[1], 1e-4) && close(x.diameter, h.drill, 1e-3)), h.id);
    });
  }
  test("the parser rejects malformed Gerber and drill files", () => {
    assert.equal(parseGerber("%MOMM*%\nX1Y1D03*\n").ok, false);
    assert.ok(parseGerber("%FSLAX46Y46*%%MOMM*%D10*X1Y1D03*M02*").errors.some((e) => /D10/.test(e)));
    assert.equal(parseExcellon("M48\nMETRIC\n%\nT1\nX1.0Y1.0\nM30\n").ok, false);
  });
  test("BOM, placement CSV, netlist and SVG come from the document", () => {
    const { pcb } = led();
    const bom = bomCsv(pcb);
    for (const f of pcb.footprints) assert.match(bom, new RegExp(f.ref));
    const place = placementCsv(pcb).trim().split("\n");
    assert.match(place[0], /units mm/i);
    assert.equal(place.length, pcb.footprints.length + 2);
    const svg = pcbSvg(pcb);
    assert.match(svg, /^<svg/);
    for (const f of pcb.footprints) assert.ok(svg.includes(f.ref), f.ref);
    const names = allPcbExports(pcb, new Date(0)).map((f) => f.filename);
    assert.ok(names.some((n) => n.endsWith(".drl")) && names.some((n) => n.endsWith(".svg")) && names.some((n) => n.endsWith(".gbr")));
    for (const f of allPcbExports(pcb, new Date(0))) if (f.filename.endsWith(".gbr") || f.filename.endsWith(".drl")) assert.equal(f.experimental, true);
  });
});

describe("project format v3 with a board", () => {
  test("a project without a board is still valid; a board round-trips; an invalid board is rejected with its path", async () => {
    const { newProjectV3, parseProjectFile, validateProjectV3, canonical } = await import("../projects/format.ts");
    const { circuit, pcb } = led();
    const base = newProjectV3({ name: "LED board", circuit }, new Date("2026-01-01T00:00:00Z"));
    assert.deepEqual(validateProjectV3(base), []);
    const withBoard = canonical({ ...base, pcb, analyses: { advanced: { sweeps: [] } } });
    assert.deepEqual(validateProjectV3(withBoard), []);
    const back = parseProjectFile(JSON.stringify(withBoard));
    assert.ok(back.ok);
    if (back.ok) assert.deepEqual(back.project.pcb, pcb);
    const broken = { ...withBoard, pcb: { ...pcb, units: "mil" } };
    assert.ok(validateProjectV3(broken).some((m) => m.startsWith("pcb: ")));
  });
});
