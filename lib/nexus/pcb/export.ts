// PCB exports, all generated from the PcbDoc alone.
//
//   exportPcbJson / parsePcbJson   the editable board (schema nexus.pcb v1), validated on read
//   netlistText                    components and nets as the board was synced
//   bomCsv                         ref, value, footprint (one row per placed part)
//   placementCsv                   ref, value, footprint, x, y, rotation, side (mm; y up, see below)
//   pcbSvg                         a drawing of the board (outline, both copper layers, pads, vias, holes, silkscreen)
//   gerberFiles                    EXPERIMENTAL RS-274X: F_Cu, B_Cu, F_Mask, B_Mask, F_SilkS, Edge_Cuts
//   excellonFiles                  EXPERIMENTAL Excellon: plated (pads, vias) and non-plated (mounting holes) drills
//
// Gerber/Excellon are marked experimental. Their geometry is checked in the tests by a separate minimal parser written
// for this project (pcb/parse.ts), which reconstructs flashes, draws and drill hits and compares them with the
// document. That is a self-consistency check, not a check by an independent CAM tool or a fab: view the files in a
// Gerber viewer and run your manufacturer's DRC before ordering. NONE of these exports is manufacturing-ready.
//
// Coordinates: the board is drawn y-down; Gerber, Excellon and the placement file use y-UP, so they write Y = −y
// (the convention KiCad uses too). X is unchanged. Units are millimetres throughout.

import { footprintById, type FootprintPad, type SilkPrim } from "./footprints.ts";
import { cornerRadius, padCentre, toBoard } from "./geometry.ts";
import { outlinePolygon, padKey, padNetMap, validatePcbDoc, type PcbDoc, type PcbFootprint, type Vec } from "./model.ts";

export type PcbExportFile = { readonly filename: string; readonly content: string; readonly mime: string; readonly experimental?: boolean };

export const GERBER_FEATURES = {
  experimental: true,
  format: "Gerber RS-274X with X2 file attributes; %FSLAX46Y46*% (absolute, leading zeros omitted, 4.6 digits), %MOMM*% (millimetres)",
  files: ["F_Cu (Copper,L1,Top)", "B_Cu (Copper,L2,Bot)", "F_Mask (Soldermask,Top)", "B_Mask (Soldermask,Bot)", "F_SilkS (Legend,Top)", "Edge_Cuts (Profile,NP)"],
  supported: [
    "Standard apertures only: C (circle), R (rectangle), O (obround)",
    "Pads flashed with D03 (roundrect pads exactly, as two rectangles plus four corner circles)",
    "Traces as linear draws (G01, D01/D02) with a circular aperture",
    "Vias flashed on both copper layers; vias are tented (no mask opening)",
    "Solder mask openings equal to the pad copper (no expansion: the fab applies its own)",
    "Footprint silkscreen outlines and user silk lines (circles as 48-segment polylines)",
    "Board outline as closed linear draws",
  ],
  notSupported: [
    "Regions (G36/G37), copper pours, arcs (G02/G03), aperture macros",
    "Silkscreen text (reference designators appear in the SVG only)",
    "Solder paste layers, bottom silkscreen, fabrication drawings, job file (.gbrjob)",
    "Any manufacturer validation: the files are checked only by NEXUS's own parser",
  ],
} as const;

export const EXCELLON_FEATURES = {
  experimental: true,
  format: "Excellon (M48 header, METRIC, decimal coordinates with up to 4 decimals = 0.1 µm, FMAT,2, absolute G90, drill mode G05)",
  files: ["PTH: plated pads and vias", "NPTH: non-plated mounting holes"],
  notSupported: ["Slots / routed holes", "Back-drilling", "Tool feeds and speeds"],
} as const;

// ---------- JSON ----------

export const exportPcbJson = (doc: PcbDoc): string => JSON.stringify(doc, null, 2) + "\n";

export type PcbParse = { readonly ok: true; readonly doc: PcbDoc } | { readonly ok: false; readonly errors: ReadonlyArray<string> };

export function parsePcbJson(text: string): PcbParse {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`Not valid JSON: ${(err as Error).message}`] };
  }
  const errors = validatePcbDoc(d);
  return errors.length ? { ok: false, errors } : { ok: true, doc: d as PcbDoc };
}

// ---------- Text exports ----------

const slug = (s: string) => s.trim().replace(/[^\w\-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "board";
const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const csv = (v: string | number) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const mm = (v: number) => String(Math.round(v * 1e4) / 1e4);
const upY = (v: number) => (v === 0 ? 0 : -v);

export function netlistText(doc: PcbDoc): string {
  const refOf = new Map(doc.footprints.map((f) => [f.id, f.ref]));
  const lines = [`# NEXUS PCB netlist: "${doc.meta.name}", units mm, synced from circuit key ${doc.netlistKey || "(never synced)"}`, "# Components: ref, value, footprint"];
  for (const f of [...doc.footprints].sort((a, b) => natural(a.ref, b.ref))) lines.push(`${f.ref}\t${f.value}\t${f.footprint}`);
  lines.push("# Nets: name: ref.pad …");
  for (const n of doc.nets) lines.push(`${n.name}: ${n.members.map((m) => `${refOf.get(m.fp) ?? m.fp}.${m.pad}`).sort(natural).join(" ")}`);
  if (doc.unassigned.length) {
    lines.push("# Parts with no footprint (not on the board)");
    for (const u of doc.unassigned) lines.push(`# ${u.ref} (${u.kind}): ${u.reason}`);
  }
  return lines.join("\n") + "\n";
}

export function bomCsv(doc: PcbDoc): string {
  const rows = [["Ref", "Value", "Footprint", "Package"].join(",")];
  for (const f of [...doc.footprints].sort((a, b) => natural(a.ref, b.ref))) rows.push([f.ref, f.value, f.footprint, footprintById(f.footprint)?.package ?? ""].map(csv).join(","));
  return rows.join("\n") + "\n";
}

/** Footprint origin (pad 1 for through-hole parts, body centre for SMD), y up, rotation counter-clockwise in degrees. */
export function placementCsv(doc: PcbDoc): string {
  const rows = [
    "# NEXUS placement, units mm. PosX/PosY are the footprint origin (pad 1 for through-hole, body centre for SMD) with Y up (Y = -board y). Rot is counter-clockwise in degrees, as seen from the top.",
    ["Ref", "Val", "Package", "PosX", "PosY", "Rot", "Side"].join(","),
  ];
  for (const f of [...doc.footprints].sort((a, b) => natural(a.ref, b.ref)))
    rows.push([f.ref, f.value, f.footprint, mm(f.x), mm(upY(f.y)), String(f.rot), f.side].map(csv).join(","));
  return rows.join("\n") + "\n";
}

// ---------- SVG ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n4 = (v: number) => String(Math.round(v * 1e4) / 1e4);

export const SVG_COLOURS = { board: "#0b3d2e", edge: "#d6d3c4", fcu: "#c83434", bcu: "#3d6fc4", pad: "#c9a227", hole: "#101010", silk: "#f2eda1", via: "#b0b0b0" } as const;

/** A pad's copper size after the footprint's rotation (rotations are 90° steps). */
const rotatedSize = (fp: PcbFootprint, p: FootprintPad): [number, number] => (fp.rot === 90 || fp.rot === 270 ? [p.h, p.w] : [p.w, p.h]);

function silkPrims(fp: PcbFootprint): Array<{ a: Vec; b: Vec }> {
  const def = footprintById(fp.footprint);
  if (!def) return [];
  const out: Array<{ a: Vec; b: Vec }> = [];
  const add = (s: SilkPrim) => {
    if (s.kind === "line") out.push({ a: toBoard(fp, s.a), b: toBoard(fp, s.b) });
    else
      for (let i = 0; i < 48; i++) {
        const t0 = (2 * Math.PI * i) / 48;
        const t1 = (2 * Math.PI * (i + 1)) / 48;
        out.push({ a: toBoard(fp, [s.c[0] + s.r * Math.cos(t0), s.c[1] + s.r * Math.sin(t0)]), b: toBoard(fp, [s.c[0] + s.r * Math.cos(t1), s.c[1] + s.r * Math.sin(t1)]) });
      }
  };
  def.silk.forEach(add);
  return out;
}

export function pcbSvg(doc: PcbDoc, opts: { readonly margin?: number; readonly scale?: number } = {}): string {
  const margin = opts.margin ?? 2;
  const poly = outlinePolygon(doc.outline);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x0 = Math.min(...xs) - margin;
  const y0 = Math.min(...ys) - margin;
  const w = Math.max(...xs) - Math.min(...xs) + 2 * margin;
  const h = Math.max(...ys) - Math.min(...ys) + 2 * margin;
  const scale = opts.scale ?? 10;
  const padNet = padNetMap(doc);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n4(x0)} ${n4(y0)} ${n4(w)} ${n4(h)}" width="${n4(w * scale)}" height="${n4(h * scale)}" data-units="mm">`);
  out.push(`<title>${esc(doc.meta.name)} (NEXUS PCB, units mm)</title>`);
  const pts = poly.map((p) => `${n4(p[0])},${n4(p[1])}`).join(" ");
  out.push(`<polygon id="board" points="${pts}" fill="${SVG_COLOURS.board}"/>`);
  for (const layer of ["B.Cu", "F.Cu"] as const) {
    out.push(`<g id="${layer}" stroke="${layer === "F.Cu" ? SVG_COLOURS.fcu : SVG_COLOURS.bcu}" stroke-linecap="round" fill="none"${layer === "B.Cu" ? ' opacity="0.85"' : ""}>`);
    for (const t of doc.traces.filter((x) => x.layer === layer))
      out.push(`<line data-trace="${esc(t.id)}" data-net="${esc(t.net)}" x1="${n4(t.a[0])}" y1="${n4(t.a[1])}" x2="${n4(t.b[0])}" y2="${n4(t.b[1])}" stroke-width="${n4(t.width)}"${t.invalid ? ' stroke-dasharray="0.6 0.4"' : ""}/>`);
    out.push("</g>");
  }
  out.push(`<g id="pads">`);
  for (const fp of doc.footprints) {
    const def = footprintById(fp.footprint);
    if (!def) continue;
    for (const p of def.pads) {
      const [cx, cy] = padCentre(fp, p);
      const [pw, ph] = rotatedSize(fp, p);
      const fill = p.layers === "through" ? SVG_COLOURS.pad : SVG_COLOURS.fcu;
      const attrs = `data-pad="${esc(fp.ref)}.${esc(p.number)}" data-net="${esc(padNet.get(padKey(fp.id, p.number)) ?? "")}" fill="${fill}"`;
      if (p.shape === "circle") out.push(`<circle ${attrs} cx="${n4(cx)}" cy="${n4(cy)}" r="${n4(pw / 2)}"/>`);
      else {
        const rx = cornerRadius(p);
        out.push(`<rect ${attrs} x="${n4(cx - pw / 2)}" y="${n4(cy - ph / 2)}" width="${n4(pw)}" height="${n4(ph)}"${rx > 0 ? ` rx="${n4(rx)}"` : ""}/>`);
      }
      if (p.drill) out.push(`<circle cx="${n4(cx)}" cy="${n4(cy)}" r="${n4(p.drill / 2)}" fill="${SVG_COLOURS.hole}"/>`);
    }
  }
  out.push("</g>");
  out.push(`<g id="vias">`);
  for (const v of doc.vias) out.push(`<circle data-via="${esc(v.id)}" data-net="${esc(v.net)}" cx="${n4(v.x)}" cy="${n4(v.y)}" r="${n4(v.diameter / 2)}" fill="${SVG_COLOURS.via}"/><circle cx="${n4(v.x)}" cy="${n4(v.y)}" r="${n4(v.drill / 2)}" fill="${SVG_COLOURS.hole}"/>`);
  out.push("</g>");
  out.push(`<g id="holes">`);
  for (const ho of doc.holes) out.push(`<circle data-hole="${esc(ho.id)}" cx="${n4(ho.x)}" cy="${n4(ho.y)}" r="${n4(ho.drill / 2)}" fill="${SVG_COLOURS.hole}" stroke="${SVG_COLOURS.edge}" stroke-width="0.05"/>`);
  out.push("</g>");
  out.push(`<g id="F.SilkS" stroke="${SVG_COLOURS.silk}" stroke-width="0.12" stroke-linecap="round" fill="none">`);
  for (const fp of doc.footprints) for (const s of silkPrims(fp)) out.push(`<line x1="${n4(s.a[0])}" y1="${n4(s.a[1])}" x2="${n4(s.b[0])}" y2="${n4(s.b[1])}"/>`);
  for (const s of doc.silk)
    if (s.kind === "line" && s.layer === "F.SilkS") out.push(`<line x1="${n4(s.a[0])}" y1="${n4(s.a[1])}" x2="${n4(s.b[0])}" y2="${n4(s.b[1])}" stroke-width="${n4(s.width)}"/>`);
  out.push("</g>");
  out.push(`<g id="F.SilkS-text" fill="${SVG_COLOURS.silk}" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle">`);
  for (const fp of doc.footprints) {
    const def = footprintById(fp.footprint);
    if (!def) continue;
    const c = def.courtyard;
    const [tx, ty] = toBoard(fp, [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2]);
    out.push(`<text data-ref="${esc(fp.ref)}" x="${n4(tx)}" y="${n4(ty)}" font-size="1.2">${esc(fp.ref)}</text>`);
  }
  for (const s of doc.silk) if (s.kind === "text" && s.layer === "F.SilkS") out.push(`<text x="${n4(s.x)}" y="${n4(s.y)}" font-size="${n4(s.size)}">${esc(s.text)}</text>`);
  out.push("</g>");
  out.push(`<polygon id="Edge.Cuts" points="${pts}" fill="none" stroke="${SVG_COLOURS.edge}" stroke-width="0.15"/>`);
  out.push("</svg>");
  return out.join("\n") + "\n";
}

// ---------- Gerber ----------

type Aperture = { readonly code: number; readonly def: string; readonly fn?: string };

class GerberWriter {
  private apertures = new Map<string, Aperture>();
  private body: string[] = [];
  private current = -1;
  private next = 10;
  private readonly header: string[];
  constructor(header: string[]) {
    this.header = header;
  }
  aperture(def: string, fn?: string): number {
    const key = `${def}|${fn ?? ""}`;
    let a = this.apertures.get(key);
    if (!a) {
      a = { code: this.next++, def, fn };
      this.apertures.set(key, a);
    }
    return a.code;
  }
  select(code: number) {
    if (code !== this.current) this.body.push(`D${code}*`);
    this.current = code;
  }
  flash(code: number, p: Vec) {
    this.select(code);
    this.body.push(`${xy(p)}D03*`);
  }
  draw(code: number, a: Vec, b: Vec) {
    this.select(code);
    this.body.push(`${xy(a)}D02*`, `${xy(b)}D01*`);
  }
  text(): string {
    const ads: string[] = [];
    for (const a of [...this.apertures.values()].sort((x, y) => x.code - y.code)) {
      if (a.fn) ads.push(`%TA.AperFunction,${a.fn}*%`);
      ads.push(`%ADD${a.code}${a.def}*%`);
      if (a.fn) ads.push("%TD*%");
    }
    return [...this.header, ...ads, ...this.body, "M02*"].join("\n") + "\n";
  }
}

const coord = (v: number) => String(Math.round(v * 1e6));
const xy = (p: Vec) => `X${coord(p[0])}Y${coord(upY(p[1]))}`;
const dim = (v: number) => (Math.round(v * 1e6) / 1e6).toFixed(6);
export const circleAp = (d: number) => `C,${dim(d)}`;
export const rectAp = (w: number, h: number) => `R,${dim(w)}X${dim(h)}`;
export const ovalAp = (w: number, h: number) => `O,${dim(w)}X${dim(h)}`;

/** The flashes that draw one pad exactly with standard apertures (exported so tests and viewers can reuse it). */
export function padFlashes(fp: PcbFootprint, p: FootprintPad, expand = 0): Array<{ def: string; at: Vec }> {
  const c = padCentre(fp, p);
  const [w0, h0] = rotatedSize(fp, p);
  const w = w0 + 2 * expand;
  const h = h0 + 2 * expand;
  if (p.shape === "circle") return [{ def: circleAp(w), at: c }];
  if (p.shape === "oval") return [{ def: w === h ? circleAp(w) : ovalAp(w, h), at: c }];
  if (p.shape === "rect") return [{ def: rectAp(w, h), at: c }];
  const r = cornerRadius(p) + expand;
  const dx = w / 2 - r;
  const dy = h / 2 - r;
  return [
    { def: rectAp(w - 2 * r, h), at: c },
    { def: rectAp(w, h - 2 * r), at: c },
    { def: circleAp(2 * r), at: [c[0] - dx, c[1] - dy] },
    { def: circleAp(2 * r), at: [c[0] + dx, c[1] - dy] },
    { def: circleAp(2 * r), at: [c[0] + dx, c[1] + dy] },
    { def: circleAp(2 * r), at: [c[0] - dx, c[1] + dy] },
  ];
}

function header(fileFunction: string, polarity: "Positive" | "Negative", now: Date): string[] {
  return [
    "%TF.GenerationSoftware,NEXUS,PCB,1*%",
    `%TF.CreationDate,${now.toISOString().replace(/\.\d{3}Z$/, "Z")}*%`,
    "%TF.SameCoordinates,Original*%",
    `%TF.FileFunction,${fileFunction}*%`,
    `%TF.FilePolarity,${polarity}*%`,
    "%FSLAX46Y46*%",
    "G04 NEXUS experimental Gerber export. Not validated for manufacturing. Units mm. Y up (Y = -board y).*",
    "%MOMM*%",
    "%LPD*%",
    "G01*",
  ];
}

export function gerberFiles(doc: PcbDoc, now = new Date()): PcbExportFile[] {
  const base = slug(doc.meta.name);
  const files: PcbExportFile[] = [];
  const copper = (layer: "F.Cu" | "B.Cu") => {
    const w = new GerberWriter(header(layer === "F.Cu" ? "Copper,L1,Top" : "Copper,L2,Bot", "Positive", now));
    for (const t of doc.traces.filter((x) => x.layer === layer)) w.draw(w.aperture(circleAp(t.width), "Conductor"), t.a, t.b);
    for (const fp of doc.footprints) {
      const def = footprintById(fp.footprint);
      if (!def) continue;
      for (const p of def.pads) {
        if (p.layers === "F.Cu" && layer === "B.Cu") continue;
        for (const f of padFlashes(fp, p)) w.flash(w.aperture(f.def, p.layers === "through" ? "ComponentPad" : "SMDPad,CuDef"), f.at);
      }
    }
    for (const v of doc.vias) w.flash(w.aperture(circleAp(v.diameter), "ViaPad"), [v.x, v.y]);
    return w.text();
  };
  const mask = (top: boolean) => {
    const w = new GerberWriter(header(top ? "Soldermask,Top" : "Soldermask,Bot", "Negative", now));
    for (const fp of doc.footprints) {
      const def = footprintById(fp.footprint);
      if (!def) continue;
      for (const p of def.pads) {
        if (p.layers === "F.Cu" && !top) continue;
        for (const f of padFlashes(fp, p)) w.flash(w.aperture(f.def), f.at);
      }
    }
    return w.text();
  };
  const silk = () => {
    const w = new GerberWriter(header("Legend,Top", "Positive", now));
    for (const fp of doc.footprints) for (const s of silkPrims(fp)) w.draw(w.aperture(circleAp(0.12)), s.a, s.b);
    for (const s of doc.silk) if (s.kind === "line" && s.layer === "F.SilkS") w.draw(w.aperture(circleAp(s.width)), s.a, s.b);
    return w.text();
  };
  const edge = () => {
    const w = new GerberWriter(header("Profile,NP", "Positive", now));
    const poly = outlinePolygon(doc.outline);
    const ap = w.aperture(circleAp(0.1), "Profile");
    poly.forEach((p, i) => w.draw(ap, p, poly[(i + 1) % poly.length]));
    return w.text();
  };
  const g = (name: string, content: string) => files.push({ filename: `${base}-${name}.gbr`, content, mime: "application/vnd.gerber", experimental: true });
  g("F_Cu", copper("F.Cu"));
  g("B_Cu", copper("B.Cu"));
  g("F_Mask", mask(true));
  g("B_Mask", mask(false));
  g("F_SilkS", silk());
  g("Edge_Cuts", edge());
  return files;
}

// ---------- Excellon ----------

const dec = (v: number) => {
  const s = (Math.round(v * 1e4) / 1e4).toFixed(4).replace(/0+$/, "").replace(/\.$/, ".0");
  return s === "-0.0" ? "0.0" : s;
};

function excellon(hits: ReadonlyArray<{ drill: number; at: Vec }>, plated: boolean, now: Date): string {
  const sizes = [...new Set(hits.map((h) => Math.round(h.drill * 1e4) / 1e4))].sort((a, b) => a - b);
  const lines = [
    "M48",
    `; NEXUS experimental Excellon drill file, ${plated ? "PLATED (PTH)" : "NON-PLATED (NPTH)"} holes. Not validated for manufacturing.`,
    `; Created ${now.toISOString()}. Units mm, decimal coordinates, Y up (Y = -board y).`,
    // KiCad's declaration for decimal-point coordinates (no zero suppression applies when every coordinate has a point).
    "; FORMAT={-:-/ absolute / metric / decimal}",
    `; #@! TF.FileFunction,${plated ? "Plated,1,2,PTH" : "NonPlated,1,2,NPTH"}`,
    "FMAT,2",
    "METRIC",
    ...sizes.map((s, i) => `T${i + 1}C${s.toFixed(3)}`),
    "%",
    "G90",
    "G05",
  ];
  sizes.forEach((s, i) => {
    lines.push(`T${i + 1}`);
    for (const h of hits) if (Math.round(h.drill * 1e4) / 1e4 === s) lines.push(`X${dec(h.at[0])}Y${dec(upY(h.at[1]))}`);
  });
  lines.push("T0", "M30");
  return lines.join("\n") + "\n";
}

export function drillHits(doc: PcbDoc): { plated: Array<{ drill: number; at: Vec; id: string }>; nonPlated: Array<{ drill: number; at: Vec; id: string }> } {
  const plated: Array<{ drill: number; at: Vec; id: string }> = [];
  for (const fp of doc.footprints) {
    const def = footprintById(fp.footprint);
    if (!def) continue;
    for (const p of def.pads) if (p.drill) plated.push({ drill: p.drill, at: padCentre(fp, p), id: padKey(fp.id, p.number) });
  }
  for (const v of doc.vias) plated.push({ drill: v.drill, at: [v.x, v.y], id: v.id });
  const nonPlated = doc.holes.map((h) => ({ drill: h.drill, at: [h.x, h.y] as Vec, id: h.id }));
  return { plated, nonPlated };
}

export function excellonFiles(doc: PcbDoc, now = new Date()): PcbExportFile[] {
  const base = slug(doc.meta.name);
  const { plated, nonPlated } = drillHits(doc);
  const files: PcbExportFile[] = [{ filename: `${base}-PTH.drl`, content: excellon(plated, true, now), mime: "application/x-excellon", experimental: true }];
  if (nonPlated.length) files.push({ filename: `${base}-NPTH.drl`, content: excellon(nonPlated, false, now), mime: "application/x-excellon", experimental: true });
  return files;
}

/** Every export at once (JSON, text, SVG, experimental fab files). */
export function allPcbExports(doc: PcbDoc, now = new Date()): PcbExportFile[] {
  const base = slug(doc.meta.name);
  return [
    { filename: `${base}.nexus-pcb.json`, content: exportPcbJson(doc), mime: "application/json" },
    { filename: `${base}-netlist.txt`, content: netlistText(doc), mime: "text/plain" },
    { filename: `${base}-bom.csv`, content: bomCsv(doc), mime: "text/csv" },
    { filename: `${base}-placement.csv`, content: placementCsv(doc), mime: "text/csv" },
    { filename: `${base}.svg`, content: pcbSvg(doc), mime: "image/svg+xml" },
    ...gerberFiles(doc, now),
    ...excellonFiles(doc, now),
  ];
}
