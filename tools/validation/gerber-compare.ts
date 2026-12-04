// External check of NEXUS's experimental Gerber RS-274X and Excellon output with tracespace's gerber-parser and
// gerber-plotter (MIT; the parsers behind tracespace.io's viewer). They are not project dependencies: install them in a
// scratch folder and pass its node_modules:
//
//   mkdir -p /tmp/gp && cd /tmp/gp && npm init -y && npm install gerber-parser@4 gerber-plotter@4
//   node tools/validation/gerber-compare.ts /tmp/gp/node_modules
//
// For every example board, every file is parsed and plotted by tracespace, and the plotted geometry is compared with the
// board document itself (not with the writer's intermediate data):
//   units and coordinate format; every pad's plotted extent against its footprint pad (size, rotation, position);
//   no stray flashes; every trace segment (ends, width, layer); vias; the board outline; soldermask openings;
//   every plated drill hit and its diameter against the pad or via; non-plated holes; file completeness.
// The result is recorded in docs/VALIDATION.md. Passing this check does NOT make the files manufacturing-ready: a
// fabricator's CAM/DFM review is still required.

import { createRequire } from "node:module";

import { circuit } from "../../lib/nexus/__tests__/circuit-helpers.ts";
import { addVia, moveFootprint, rotateFootprint, setOutline } from "../../lib/nexus/pcb/edit.ts";
import { emptyPcb } from "../../lib/nexus/pcb/model.ts";
import { syncPcb } from "../../lib/nexus/pcb/sync.ts";
import { PCB_EXAMPLES } from "../../lib/nexus/pcb/examples.ts";
import { drillHits, excellonFiles, gerberFiles } from "../../lib/nexus/pcb/export.ts";
import { footprintById } from "../../lib/nexus/pcb/footprints.ts";
import { padCentre } from "../../lib/nexus/pcb/geometry.ts";
import { outlinePolygon, type PcbDoc } from "../../lib/nexus/pcb/model.ts";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node tools/validation/gerber-compare.ts <node_modules with gerber-parser and gerber-plotter>");
  process.exit(2);
}
const req = createRequire(`${dir.replace(/\/$/, "")}/_.js`);
const gerberParser = req("gerber-parser");
const gerberPlotter = req("gerber-plotter");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = any;
async function plot(text: string): Promise<{ objs: Obj[]; warnings: string[] }> {
  const objs: Obj[] = [];
  const warnings: string[] = [];
  const parser = gerberParser();
  const plotter = gerberPlotter({ optimizePaths: false });
  parser.on("warning", (w: Obj) => warnings.push(`parser: ${w.message}`));
  plotter.on("warning", (w: Obj) => warnings.push(`plotter: ${w.message}`));
  parser.pipe(plotter);
  plotter.on("data", (o: Obj) => objs.push(o));
  await new Promise<void>((resolve, reject) => {
    plotter.on("end", () => resolve());
    plotter.on("error", reject);
    parser.on("error", reject);
    parser.end(text);
  });
  return { objs, warnings };
}

const TOL = 1.5e-6; // mm: one unit of the 4.6 format plus rounding
type Box = [number, number, number, number];
const shapeBox = (shape: Obj[], x: number, y: number): Box => {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of shape) {
    const [hw, hh] = s.type === "circle" ? [s.r, s.r] : [s.width / 2, s.height / 2];
    b[0] = Math.min(b[0], x + s.cx - hw);
    b[1] = Math.min(b[1], y + s.cy - hh);
    b[2] = Math.max(b[2], x + s.cx + hw);
    b[3] = Math.max(b[3], y + s.cy + hh);
  }
  return b;
};
const union = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const boxErr = (a: Box, b: Box) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

type Check = { board: string; file: string; check: string; ok: boolean; detail: string };
const checks: Check[] = [];
const add = (board: string, file: string, check: string, ok: boolean, detail: string) => checks.push({ board, file, check, ok, detail });

/** Every pad of the board on one side, with its expected extent in Gerber coordinates (Y up). */
function expectedPads(doc: PcbDoc, side: "F" | "B") {
  const out: Array<{ key: string; box: Box; centre: [number, number]; drill?: number }> = [];
  for (const fp of doc.footprints) {
    const def = footprintById(fp.footprint);
    if (!def) continue;
    for (const p of def.pads) {
      if (p.layers === "F.Cu" && side === "B") continue;
      const [w, h] = fp.rot === 90 || fp.rot === 270 ? [p.h, p.w] : [p.w, p.h];
      const c = padCentre(fp, p);
      const cy = -c[1];
      out.push({ key: `${fp.ref}.${p.number}`, centre: [c[0], cy], box: [c[0] - w / 2, cy - h / 2, c[0] + w / 2, cy + h / 2], drill: p.drill });
    }
  }
  return out;
}

async function checkBoard(id: string, doc: PcbDoc) {
  const files = [...gerberFiles(doc), ...excellonFiles(doc)];
  const names = files.map((f) => f.filename.replace(/^.*-/, ""));
  const want = ["F_Cu.gbr", "B_Cu.gbr", "F_Mask.gbr", "B_Mask.gbr", "F_SilkS.gbr", "Edge_Cuts.gbr", "PTH.drl", ...(doc.holes.length ? ["NPTH.drl"] : [])];
  add(id, "(set)", "file completeness", want.every((w) => names.includes(w)) && names.length === want.length, names.join(", "));

  for (const f of files) {
    const kind = f.filename.replace(/^.*-/, "");
    const { objs, warnings } = await plot(f.content);
    const size = objs.find((o) => o.type === "size");
    // Notices that are not defects, counted but not failed:
    //  - X2 attributes (%TF, %TA, %TD): valid Gerber X2; gerber-parser 4 predates X2 and skips them, as X1 readers may.
    //  - T0 ("unload tool") before M30: standard Excellon, also written by KiCad.
    //  - "zero suppression missing" on a drill file whose every coordinate has a decimal point (KiCad's decimal format
    //    declares none either); suppression only applies to coordinates without a point.
    const benign = [
      { label: "X2 attributes skipped", re: /block "%?T[FAD]/ },
      { label: "T0 unload-tool", re: /tool 0 is not defined/ },
      { label: "no zero suppression (decimal coordinates)", re: /zero suppression missing/ },
    ];
    const decimalOnly = !kind.endsWith(".drl") || f.content.split("\n").filter((l) => /^X/.test(l)).every((l) => /^X-?\d+\.\d+Y-?\d+\.\d+$/.test(l));
    const real = warnings.filter((w) => !benign.some((b) => b.re.test(w) && (b.label.startsWith("no zero") ? decimalOnly : true)));
    const notes = benign.map((b) => [b.label, warnings.filter((w) => b.re.test(w)).length] as const).filter(([, n]) => n > 0).map(([l, n]) => `${l} ×${n}`);
    add(id, kind, "parses with no unexpected warnings", real.length === 0, real.length ? real.join("; ") : notes.length ? `informational: ${notes.join(", ")}` : "none");
    add(id, kind, "units", size?.units === "mm", String(size?.units));
    const tools = new Map<string, Obj[]>();
    for (const o of objs) if (o.type === "shape") tools.set(o.tool, o.shape);
    const pads = objs.filter((o) => o.type === "pad");
    const lines = objs.filter((o) => o.type === "stroke").flatMap((o) => o.path.map((s: Obj) => ({ ...s, width: o.width })));

    if (kind === "F_Cu.gbr" || kind === "B_Cu.gbr" || kind === "F_Mask.gbr" || kind === "B_Mask.gbr") {
      const side = kind.startsWith("F") ? "F" : "B";
      const exp = expectedPads(doc, side);
      const vias = kind.endsWith("Cu.gbr") ? doc.vias : [];
      // Assign every plotted flash to the pad or via whose centre it is nearest; union the shapes per pad.
      const got = new Map<string, Box>();
      let stray = 0;
      for (const p of pads) {
        const b = shapeBox(tools.get(p.tool) ?? [], p.x, p.y);
        const cx = (b[0] + b[2]) / 2;
        const cy = (b[1] + b[3]) / 2;
        const hit = exp.find((e) => cx >= e.box[0] - TOL && cx <= e.box[2] + TOL && cy >= e.box[1] - TOL && cy <= e.box[3] + TOL);
        const via = vias.find((v) => Math.hypot(v.x - p.x, -v.y - p.y) < TOL);
        if (hit) got.set(hit.key, got.has(hit.key) ? union(got.get(hit.key)!, b) : b);
        else if (via) got.set(via.id, b);
        else stray++;
      }
      let worst = 0;
      const missing: string[] = [];
      for (const e of exp) {
        const b = got.get(e.key);
        if (!b) missing.push(e.key);
        else worst = Math.max(worst, boxErr(b, e.box));
      }
      for (const v of vias) {
        const b = got.get(v.id);
        const r = v.diameter / 2;
        if (!b) missing.push(v.id);
        else worst = Math.max(worst, boxErr(b, [v.x - r, -v.y - r, v.x + r, -v.y + r]));
      }
      add(id, kind, `pads (${exp.length}${vias.length ? ` + ${vias.length} vias` : ""}) at footprint size and position`, missing.length === 0 && stray === 0 && worst <= TOL, `largest extent error ${worst.toExponential(1)} mm; missing ${missing.join(" ") || "none"}; stray flashes ${stray}`);
    }
    if (kind === "F_Cu.gbr" || kind === "B_Cu.gbr") {
      const layer = kind === "F_Cu.gbr" ? "F.Cu" : "B.Cu";
      const traces = doc.traces.filter((t) => t.layer === layer);
      let worst = 0;
      const unmatched: string[] = [];
      for (const t of traces) {
        const m = lines.find((l: Obj) => Math.abs(l.width - t.width) <= TOL && Math.hypot(l.start[0] - t.a[0], l.start[1] + t.a[1]) <= TOL && Math.hypot(l.end[0] - t.b[0], l.end[1] + t.b[1]) <= TOL);
        if (!m) unmatched.push(t.id);
        else worst = Math.max(worst, Math.hypot(m.start[0] - t.a[0], m.start[1] + t.a[1]), Math.hypot(m.end[0] - t.b[0], m.end[1] + t.b[1]));
      }
      add(id, kind, `traces (${traces.length}) at their ends and widths`, unmatched.length === 0 && lines.length === traces.length, `largest end error ${worst.toExponential(1)} mm; unmatched ${unmatched.length}; plotted segments ${lines.length}`);
    }
    if (kind === "Edge_Cuts.gbr") {
      const poly = outlinePolygon(doc.outline);
      const ok = poly.every((p, i) => {
        const q = poly[(i + 1) % poly.length];
        return lines.some((l: Obj) => Math.hypot(l.start[0] - p[0], l.start[1] + p[1]) <= TOL && Math.hypot(l.end[0] - q[0], l.end[1] + q[1]) <= TOL);
      });
      const xs = poly.map((p) => p[0]);
      const ys = poly.map((p) => -p[1]);
      const half = lines[0]?.width / 2 || 0;
      const want: Box = [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half];
      const err = size ? boxErr(size.box, want) : Infinity;
      add(id, kind, "outline closed and equal to the board", ok && lines.length === poly.length && err <= TOL, `${lines.length} edges; extent error ${err.toExponential(1)} mm; board ${(Math.max(...xs) - Math.min(...xs)).toFixed(3)} × ${(Math.max(...ys) - Math.min(...ys)).toFixed(3)} mm`);
    }
    if (kind === "PTH.drl" || kind === "NPTH.drl") {
      const { plated, nonPlated } = drillHits(doc);
      const wantHits = kind === "PTH.drl" ? plated : nonPlated;
      // Check against the board, independently of drillHits: every pad drill and via (PTH) or hole (NPTH).
      const source =
        kind === "PTH.drl"
          ? [...doc.footprints.flatMap((fp) => (footprintById(fp.footprint)?.pads ?? []).filter((p) => p.drill).map((p) => ({ at: padCentre(fp, p), d: p.drill! }))), ...doc.vias.map((v) => ({ at: [v.x, v.y] as const, d: v.drill }))]
          : doc.holes.map((h) => ({ at: [h.x, h.y] as const, d: h.drill }));
      let worst = 0;
      let missing = 0;
      for (const s of source) {
        const h = pads.find((p) => Math.hypot(p.x - s.at[0], p.y + s.at[1]) <= 1e-4);
        const r = h ? tools.get(h.tool)?.[0]?.r : undefined;
        if (!h || r == null) missing++;
        else worst = Math.max(worst, Math.abs(2 * r - s.d), Math.hypot(h.x - s.at[0], h.y + s.at[1]));
      }
      // Excellon here is written with 4 decimals (0.1 µm); positions and diameters must agree to that.
      add(id, kind, `drill hits (${source.length}) at pad centres with pad drill sizes`, missing === 0 && pads.length === source.length && wantHits.length === source.length && worst <= 1e-4, `largest error ${worst.toExponential(1)} mm; missing ${missing}; plotted ${pads.length}`);
    }
    if (kind === "F_SilkS.gbr") add(id, kind, "silkscreen strokes", lines.length > 0, `${lines.length} segments`);
  }
}

for (const ex of PCB_EXAMPLES) await checkBoard(ex.id, ex.build().pcb);
{
  // None of the examples uses a via: add two (default size, and 1.0/0.5 mm) to the divider board to cover them.
  let doc = PCB_EXAMPLES.find((e) => e.id === "pcb-divider")!.build().pcb;
  for (const v of [{ x: 20, y: 5 }, { x: 30, y: 5, diameter: 1.0, drill: 0.5 }]) {
    const r = addVia(doc, { ...v, net: doc.nets[0]?.name });
    if (!r.ok) throw new Error(`via: ${r.message}`);
    doc = r.doc;
  }
  await checkBoard("pcb-divider + 2 vias", doc);
}
{
  // Phase 14 footprints: a Bourns 3386P trimmer (rotated 90°) and a Vishay IM-1 axial inductor, unrouted.
  const c = circuit().add("V1", "vsource", { voltage: 5 }).add("RV1", "pot").add("L1", "inductor")
    .w("V1.pos", "RV1.1").w("RV1.w", "L1.1").w("L1.2", "RV1.3", "V1.neg").gnd("V1.neg");
  let doc = syncPcb(emptyPcb("pot and inductor"), c.doc).doc;
  const step = (r: { ok: boolean; doc: PcbDoc; message?: string }) => {
    if (!r.ok) throw new Error(r.message);
    doc = r.doc;
  };
  step(setOutline(doc, { kind: "rect", x: 0, y: 0, w: 50, h: 30 }));
  const id = (ref: string) => doc.footprints.find((f) => f.ref === ref)!.id;
  step(moveFootprint(doc, id("V1"), 6, 15));
  step(moveFootprint(doc, id("RV1"), 22, 20));
  step(rotateFootprint(doc, id("RV1"), 90));
  step(moveFootprint(doc, id("L1"), 32, 10));
  await checkBoard("pot (3386P, 90°) + inductor (IM-1)", doc);
}

const failed = checks.filter((c) => !c.ok);
console.log(`gerber-parser ${req("gerber-parser/package.json").version}, gerber-plotter ${req("gerber-plotter/package.json").version}`);
console.log("| Board | File | Check | Result | Detail |\n|---|---|---|---|---|");
for (const c of checks) console.log(`| ${c.board} | ${c.file} | ${c.check} | ${c.ok ? "pass" : "**FAIL**"} | ${c.detail} |`);
console.log(`\n${checks.length - failed.length}/${checks.length} checks pass`);
process.exit(failed.length ? 1 : 0);
