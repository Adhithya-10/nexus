// Design rule check: what the board's geometry and netlist actually violate, each with where, what was measured and
// what the rule requires.
//
// Checked:
//   unrouted        a net whose pads are not all joined by copper (one issue per missing connection, at the ratsnest line)
//   short           copper joining pads of two different nets (or a no-net pad to a net)
//   wrong-net       copper labelled with one net touching only pads of another
//   clearance       trace–trace, trace–pad, pad–pad, via–anything on a shared copper layer, different nets only
//   hole-clearance  copper too close to (or over) a non-plated mounting hole
//   track-width     trace narrower than the minimum
//   via-diameter, drill, annular-ring   via and pad copper/drill sizes ((diameter − drill) / 2 for the ring)
//   edge-clearance  copper closer to the board edge than allowed
//   outside-board   copper or a footprint courtyard (partly) outside the outline
//   missing-footprint   circuit parts that have no footprint on the board
//   invalid-copper  traces/vias that sync marked invalid (kept for review)
//   unknown-net     traces/vias labelled with a net the board does not have
//   dangling        copper islands touching no pad (warning)
//
// NOT checked (see DRC_NOT_CHECKED): copper pours/zones and thermal reliefs (there are none), silkscreen over pads or
// off the board, solder mask slivers and openings, acid traps and acute angles, courtyard overlaps between parts,
// controlled impedance, current capacity / trace temperature rise, creepage and high-voltage spacing, drill-to-drill
// spacing, hole positions relative to the fab's registration tolerance.

import { footprintById } from "./footprints.ts";
import { analyseConnectivity, shareLayer, type Connectivity, type CopperItem } from "./connectivity.ts";
import { boxPolygon, boxesNear, circleShape, edgeGap, pointInPolygon, shapeGap } from "./geometry.ts";
import { outlinePolygon, type PcbDoc, type Vec } from "./model.ts";

export const DRC_NOT_CHECKED: ReadonlyArray<string> = [
  "Copper pours / zones and thermal reliefs (the editor has no pours)",
  "Silkscreen over pads, silkscreen off the board, text legibility",
  "Solder mask openings, slivers and mask-defined pads",
  "Acid traps and acute trace angles",
  "Courtyard overlap between footprints",
  "Controlled impedance and length matching",
  "Current capacity / trace temperature rise",
  "Creepage and high-voltage spacing",
  "Drill-to-drill spacing and hole-to-hole breakout",
  "Manufacturer-specific rules beyond the configured values",
];

export type DrcSeverity = "error" | "warning";
export type DrcCategory = "connectivity" | "clearance" | "manufacturing" | "board" | "assignment";

export type DrcIssue = {
  readonly id: string;
  readonly code: string;
  readonly severity: DrcSeverity;
  readonly category: DrcCategory;
  readonly message: string;
  readonly explanation: string;
  /** Ids of the objects involved: pads as "fpId#pad", traces, vias, holes, footprints, part ids. */
  readonly objects: ReadonlyArray<string>;
  /** Board location in mm. */
  readonly at: Vec;
  /** mm, when the issue is a measurement. */
  readonly measured?: number;
  readonly required?: number;
};

export type DrcResult = {
  readonly issues: ReadonlyArray<DrcIssue>;
  readonly errors: number;
  readonly warnings: number;
  readonly connectivity: Connectivity;
  readonly notChecked: ReadonlyArray<string>;
};

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const fmt = (v: number) => `${r4(v)} mm`;

function label(it: CopperItem): string {
  if (it.kind === "pad") return `${it.ref} pad ${it.pad}`;
  return `${it.kind} ${it.id}`;
}

export function runDrc(doc: PcbDoc): DrcResult {
  const rules = doc.rules;
  const conn = analyseConnectivity(doc);
  const issues: DrcIssue[] = [];
  const add = (x: Omit<DrcIssue, "id">) => issues.push({ ...x, id: `${x.code}:${x.objects.join(",")}` });

  // ---- Connectivity ----
  for (const r of conn.ratsnest) {
    const a = conn.items.find((i) => i.id === r.a)!;
    const b = conn.items.find((i) => i.id === r.b)!;
    add({
      code: "unrouted",
      severity: "error",
      category: "connectivity",
      message: `Net ${r.net}: ${label(a)} is not connected to ${label(b)}`,
      explanation: "The circuit connects these pads but no copper on the board joins them. Route a trace (or a trace, via and trace) between them.",
      objects: [r.a, r.b],
      at: [(r.from[0] + r.to[0]) / 2, (r.from[1] + r.to[1]) / 2],
      measured: r4(r.length),
    });
  }
  for (const s of conn.shorts) {
    add({
      code: "short",
      severity: "error",
      category: "connectivity",
      message: `Short: nets ${s.nets.join(" and ")} are joined by copper`,
      explanation: "Copper on the board touches pads of different nets, so they would be one node on the real board. Move or delete the copper that bridges them.",
      objects: s.items,
      at: s.at,
    });
  }
  for (const w of conn.wrongNets)
    add({
      code: "wrong-net",
      severity: "error",
      category: "connectivity",
      message: `Copper labelled ${w.labels.join(", ")} touches only net ${w.net}`,
      explanation: "This copper is connected to pads of a different net from the one it was drawn for. It joins nothing it was meant to; reroute it or delete it.",
      objects: w.items,
      at: w.at,
    });
  for (const isl of conn.islands) {
    if (isl.hasPads) continue;
    add({
      code: "dangling",
      severity: "warning",
      category: "connectivity",
      message: `Copper connected to no pad (${isl.items.join(", ")})`,
      explanation: "This trace or via touches no pad. It does nothing electrically; finish the route or delete it.",
      objects: isl.items,
      at: conn.items.find((i) => i.id === isl.items[0])!.centre,
    });
  }
  const netNames = new Set(doc.nets.map((n) => n.name));
  for (const t of [...doc.traces, ...doc.vias]) {
    const at: Vec = "a" in t ? t.a : [t.x, t.y];
    if (t.invalid)
      add({
        code: "invalid-copper",
        severity: "warning",
        category: "connectivity",
        message: `${"a" in t ? "Trace" : "Via"} ${t.id} needs review: ${t.invalid}`,
        explanation: "The circuit changed after this copper was drawn. It was kept, not deleted; check it and delete or accept it.",
        objects: [t.id],
        at,
      });
    else if (!netNames.has(t.net))
      add({ code: "unknown-net", severity: "warning", category: "connectivity", message: `${t.id} is labelled with net "${t.net}", which the board does not have`, explanation: "Sync the board with the circuit, or delete this copper.", objects: [t.id], at });
  }

  // ---- Clearance (different nets, shared layer, not already joined) ----
  const netKey = (it: CopperItem) => it.net ?? `(no net: ${it.id})`;
  const items = conn.items;
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (netKey(a) === netKey(b) || !shareLayer(a, b)) continue;
      if (!boxesNear(a.box, b.box, rules.clearance)) continue;
      if (conn.islandOf.get(a.id) === conn.islandOf.get(b.id)) continue; // touching: reported as a short / wrong net
      const g = shapeGap(a.shape, b.shape);
      if (g.gap < rules.clearance - 1e-9)
        add({
          code: "clearance",
          severity: "error",
          category: "clearance",
          message: `${label(a)} (${netKey(a)}) is ${fmt(g.gap)} from ${label(b)} (${netKey(b)}); the minimum is ${fmt(rules.clearance)}`,
          explanation: "Copper of different nets this close may bridge with solder or etch together. Move the trace, use a narrower track or reroute on the other layer.",
          objects: [a.id, b.id],
          at: g.at,
          measured: r4(g.gap),
          required: rules.clearance,
        });
    }
  for (const h of doc.holes) {
    const hs = circleShape([h.x, h.y], h.drill);
    for (const it of items) {
      const g = shapeGap(hs, it.shape);
      if (g.gap < rules.clearance - 1e-9)
        add({
          code: "hole-clearance",
          severity: "error",
          category: "clearance",
          message: `${label(it)} is ${fmt(g.gap)} from mounting hole ${h.id}; the minimum is ${fmt(rules.clearance)}`,
          explanation: "A non-plated hole drilled through or near copper cuts it or exposes it to the screw. Keep copper away from mounting holes.",
          objects: [h.id, it.id],
          at: g.at,
          measured: r4(g.gap),
          required: rules.clearance,
        });
    }
  }

  // ---- Manufacturing sizes ----
  for (const t of doc.traces)
    if (t.width < rules.minTrackWidth - 1e-9)
      add({
        code: "track-width",
        severity: "error",
        category: "manufacturing",
        message: `Trace ${t.id} is ${fmt(t.width)} wide; the minimum is ${fmt(rules.minTrackWidth)}`,
        explanation: "Tracks narrower than the fab's minimum may be over-etched and break.",
        objects: [t.id],
        at: [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2],
        measured: t.width,
        required: rules.minTrackWidth,
      });
  for (const v of doc.vias) {
    const at: Vec = [v.x, v.y];
    if (v.diameter < rules.minViaDiameter - 1e-9)
      add({ code: "via-diameter", severity: "error", category: "manufacturing", message: `Via ${v.id} is ${fmt(v.diameter)} across; the minimum is ${fmt(rules.minViaDiameter)}`, explanation: "Smaller vias than the fab supports cannot be made.", objects: [v.id], at, measured: v.diameter, required: rules.minViaDiameter });
    if (v.drill < rules.minDrill - 1e-9)
      add({ code: "drill", severity: "error", category: "manufacturing", message: `Via ${v.id} drill is ${fmt(v.drill)}; the minimum is ${fmt(rules.minDrill)}`, explanation: "The fab cannot drill holes this small.", objects: [v.id], at, measured: v.drill, required: rules.minDrill });
    const ring = (v.diameter - v.drill) / 2;
    if (ring < rules.minAnnularRing - 1e-9)
      add({
        code: "annular-ring",
        severity: "error",
        category: "manufacturing",
        message: `Via ${v.id} annular ring is ${fmt(ring)} ((${v.diameter} − ${v.drill}) / 2); the minimum is ${fmt(rules.minAnnularRing)}`,
        explanation: "With too little copper around the hole, drill wander can break the via out of its pad.",
        objects: [v.id],
        at,
        measured: r4(ring),
        required: rules.minAnnularRing,
      });
  }
  for (const it of items) {
    if (it.kind !== "pad" || it.drill === undefined) continue;
    const fp = doc.footprints.find((f) => f.id === it.fp)!;
    const pad = footprintById(fp.footprint)!.pads.find((p) => p.number === it.pad)!;
    const ring = (Math.min(pad.w, pad.h) - it.drill) / 2;
    if (it.drill < rules.minDrill - 1e-9)
      add({ code: "drill", severity: "error", category: "manufacturing", message: `${label(it)} drill is ${fmt(it.drill)}; the minimum is ${fmt(rules.minDrill)}`, explanation: "The fab cannot drill holes this small.", objects: [it.id], at: it.centre, measured: it.drill, required: rules.minDrill });
    if (ring < rules.minAnnularRing - 1e-9)
      add({
        code: "annular-ring",
        severity: "error",
        category: "manufacturing",
        message: `${label(it)} annular ring is ${fmt(ring)}; the minimum is ${fmt(rules.minAnnularRing)}`,
        explanation: "With too little copper around the hole, drill wander can break out of the pad.",
        objects: [it.id],
        at: it.centre,
        measured: r4(ring),
        required: rules.minAnnularRing,
      });
  }

  // ---- Board edge ----
  const poly = outlinePolygon(doc.outline);
  for (const it of items) {
    const e = edgeGap(it.shape, poly);
    if (!e.inside || e.gap <= 0)
      add({
        code: "outside-board",
        severity: "error",
        category: "board",
        message: `${label(it)} is ${e.inside ? "across the board edge" : "outside the board"}`,
        explanation: "Copper outside the outline is cut off when the board is routed out.",
        objects: [it.id],
        at: it.centre,
      });
    else if (e.gap < rules.edgeClearance - 1e-9)
      add({
        code: "edge-clearance",
        severity: "error",
        category: "board",
        message: `${label(it)} is ${fmt(e.gap)} from the board edge; the minimum is ${fmt(rules.edgeClearance)}`,
        explanation: "Copper too close to the edge can be exposed or damaged when the board is cut out.",
        objects: [it.id],
        at: e.at,
        measured: r4(e.gap),
        required: rules.edgeClearance,
      });
  }
  for (const fp of doc.footprints) {
    const def = footprintById(fp.footprint);
    if (!def) continue;
    const corners = boxPolygon(fp, def.courtyard);
    if (!corners.every((c) => pointInPolygon(c, poly)))
      add({
        code: "outside-board",
        severity: "error",
        category: "board",
        message: `${fp.ref} (${def.package}) is not entirely on the board`,
        explanation: "Its courtyard (body and pads plus 0.25 mm) extends past the board outline. Move it inside or enlarge the board.",
        objects: [fp.id],
        at: [fp.x, fp.y],
      });
  }
  for (const h of doc.holes)
    if (!pointInPolygon([h.x, h.y], poly))
      add({ code: "outside-board", severity: "error", category: "board", message: `Mounting hole ${h.id} is outside the board`, explanation: "Holes must be inside the outline.", objects: [h.id], at: [h.x, h.y] });

  // ---- Assignment ----
  for (const u of doc.unassigned)
    add({
      code: "missing-footprint",
      severity: "error",
      category: "assignment",
      message: `${u.ref} (${u.kind}) has no footprint`,
      explanation: `${u.reason} Its pins are not on the board, so the PCB does not implement the whole circuit.`,
      objects: [u.partId],
      at: [0, 0],
    });

  const errors = issues.filter((i) => i.severity === "error").length;
  return { issues, errors, warnings: issues.length - errors, connectivity: conn, notChecked: DRC_NOT_CHECKED };
}
