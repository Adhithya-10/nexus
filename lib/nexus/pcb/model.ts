// NEXUS PCB document (schema "nexus.pcb", version 1): a two-layer printed circuit board laid out from a circuit.
//
// Units: millimetres everywhere (stated in the document as `units: "mm"`), angles in degrees. Board coordinates are
// screen-like: x to the right, y DOWN (the same orientation as the circuit editor). Exports that need a y-up frame
// (Gerber, Excellon, placement) negate y and say so.
//
//   footprints  one per circuit part that has a physical footprint, keyed by the circuit Part id (partId). Placement
//               (x, y = the footprint origin, rot clockwise on screen in 90° steps) belongs to the PCB; the part's
//               identity, value and pin → pad map come from the circuit through sync.ts.
//   nets        the netlist the board was last synced from: each net's name and its member pads ({ fp, pad }). Copper
//               connectivity is NEVER stored: connectivity.ts computes it from geometry, and compares it to these nets.
//   traces      straight copper segments on F.Cu or B.Cu, labelled with the net they are meant to carry. A trace that
//               sync could no longer place in a net keeps its geometry and gets `invalid` (a reason), never deleted.
//   vias        plated through holes joining F.Cu and B.Cu.
//   holes       non-plated mounting holes.
//   unassigned  circuit parts that have no footprint (no verified pin → pad map, or no physical part); DRC reports them.
//   netlistKey  fingerprint of the circuit connectivity the board was synced from (sync.ts); when the circuit's key
//               differs, the board is out of date.
//
// The rules' defaults are typical, configurable values for a low-cost two-layer prototype board. They are deliberately
// conservative compared with what such services commonly advertise (often 0.127–0.15 mm track and space, 0.2–0.3 mm
// minimum drill, 0.1–0.15 mm annular ring) and are NOT any specific manufacturer's capability: check your fab's rules.

import type { Rot } from "../circuit/model.ts";
import { FOOTPRINTS } from "./footprints.ts";

export const PCB_SCHEMA = "nexus.pcb" as const;
export const PCB_VERSION = 1 as const;

export type Vec = readonly [number, number];
export type CopperLayer = "F.Cu" | "B.Cu";
export type SilkLayer = "F.SilkS" | "B.SilkS";
export type PcbLayer = CopperLayer | SilkLayer | "Edge.Cuts";
export const PCB_LAYERS: ReadonlyArray<PcbLayer> = ["F.Cu", "B.Cu", "F.SilkS", "B.SilkS", "Edge.Cuts"];
export const COPPER_LAYERS: ReadonlyArray<CopperLayer> = ["F.Cu", "B.Cu"];
export const ROTATIONS: ReadonlyArray<Rot> = [0, 90, 180, 270];

export type Outline =
  | { readonly kind: "rect"; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  | { readonly kind: "polygon"; readonly points: ReadonlyArray<Vec> };

export type PcbFootprint = {
  /** Stable id of the placed footprint ("fp-" + the part id when created by sync). */
  readonly id: string;
  /** The circuit Part id this footprint realises. */
  readonly partId: string;
  readonly ref: string;
  /** Human value for silkscreen and BOM ("330 Ω", "2N3904"). */
  readonly value: string;
  /** Library footprint id (footprints.ts). */
  readonly footprint: string;
  /** Footprint origin in board mm. */
  readonly x: number;
  readonly y: number;
  /** Clockwise on screen (y down), degrees. */
  readonly rot: Rot;
  readonly side: "top";
  /** Schematic pin id → pad number. Absent only for footprints placed without a part mapping. */
  readonly pinMap?: Readonly<Record<string, string>>;
};

export type PcbTrace = {
  readonly id: string;
  readonly net: string;
  readonly layer: CopperLayer;
  readonly width: number;
  readonly a: Vec;
  readonly b: Vec;
  /** Set by sync when the trace's net disappeared or changed: kept for the user to review, never silently deleted. */
  readonly invalid?: string;
};

export type PcbVia = { readonly id: string; readonly net: string; readonly x: number; readonly y: number; readonly diameter: number; readonly drill: number; readonly invalid?: string };

export type PcbHole = { readonly id: string; readonly x: number; readonly y: number; readonly drill: number };

export type PcbSilk =
  | { readonly id: string; readonly kind: "text"; readonly layer: SilkLayer; readonly text: string; readonly x: number; readonly y: number; readonly size: number }
  | { readonly id: string; readonly kind: "line"; readonly layer: SilkLayer; readonly a: Vec; readonly b: Vec; readonly width: number };

export type PcbNetMember = { readonly fp: string; readonly pad: string };
export type PcbNet = { readonly name: string; readonly members: ReadonlyArray<PcbNetMember> };

export type PcbRules = {
  /** Copper-to-copper spacing between different nets, mm. */
  readonly clearance: number;
  readonly minTrackWidth: number;
  readonly minViaDiameter: number;
  readonly minDrill: number;
  /** (copper diameter − drill) / 2, mm. */
  readonly minAnnularRing: number;
  /** Copper to board edge, mm. */
  readonly edgeClearance: number;
  readonly defaults: { readonly trackWidth: number; readonly viaDiameter: number; readonly viaDrill: number };
};

export const DEFAULT_RULES: PcbRules = {
  clearance: 0.2,
  minTrackWidth: 0.2,
  minViaDiameter: 0.6,
  minDrill: 0.3,
  minAnnularRing: 0.15,
  edgeClearance: 0.5,
  defaults: { trackWidth: 0.3, viaDiameter: 0.8, viaDrill: 0.4 },
};

export type PcbUnassigned = { readonly partId: string; readonly ref: string; readonly kind: string; readonly reason: string };

export type PcbMeta = { readonly name: string; readonly created: string; readonly modified: string };

export type PcbDoc = {
  readonly schema: typeof PCB_SCHEMA;
  readonly version: typeof PCB_VERSION;
  readonly units: "mm";
  readonly meta: PcbMeta;
  readonly outline: Outline;
  readonly layers: ReadonlyArray<PcbLayer>;
  readonly footprints: ReadonlyArray<PcbFootprint>;
  readonly traces: ReadonlyArray<PcbTrace>;
  readonly vias: ReadonlyArray<PcbVia>;
  readonly holes: ReadonlyArray<PcbHole>;
  readonly silk: ReadonlyArray<PcbSilk>;
  readonly rules: PcbRules;
  readonly nets: ReadonlyArray<PcbNet>;
  readonly unassigned: ReadonlyArray<PcbUnassigned>;
  /** Fingerprint of the circuit connectivity last synced ("" before the first sync). */
  readonly netlistKey: string;
};

export function emptyPcb(name = "Untitled board", now = new Date()): PcbDoc {
  const t = now.toISOString();
  return {
    schema: PCB_SCHEMA,
    version: PCB_VERSION,
    units: "mm",
    meta: { name, created: t, modified: t },
    outline: { kind: "rect", x: 0, y: 0, w: 50, h: 30 },
    layers: [...PCB_LAYERS],
    footprints: [],
    traces: [],
    vias: [],
    holes: [],
    silk: [],
    rules: DEFAULT_RULES,
    nets: [],
    unassigned: [],
    netlistKey: "",
  };
}

/** The outline as a closed polygon (no repeated first point). */
export function outlinePolygon(o: Outline): Vec[] {
  if (o.kind === "rect")
    return [
      [o.x, o.y],
      [o.x + o.w, o.y],
      [o.x + o.w, o.y + o.h],
      [o.x, o.y + o.h],
    ];
  return o.points.map((p) => [p[0], p[1]] as Vec);
}

/** pad number → net name, keyed "fpId#pad". */
export function padNetMap(doc: Pick<PcbDoc, "nets">): Map<string, string> {
  const m = new Map<string, string>();
  for (const n of doc.nets) for (const x of n.members) m.set(`${x.fp}#${x.pad}`, n.name);
  return m;
}

export const padKey = (fp: string, pad: string) => `${fp}#${pad}`;

// ---------- Validation ----------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pos = (x: unknown): x is number => num(x) && x > 0;
const str = (x: unknown): x is string => typeof x === "string";
const vec = (x: unknown): x is Vec => Array.isArray(x) && x.length === 2 && num(x[0]) && num(x[1]);
const isDate = (x: unknown) => typeof x === "string" && Number.isFinite(Date.parse(x));

/** Every problem with a PCB document (empty when valid). Never throws. */
export function validatePcbDoc(x: unknown): string[] {
  if (!isObj(x)) return ["The PCB is not a JSON object"];
  const e: string[] = [];
  if (x.schema !== PCB_SCHEMA) e.push(`schema must be "${PCB_SCHEMA}"`);
  if (x.version !== PCB_VERSION) e.push(`version must be ${PCB_VERSION}`);
  if (x.units !== "mm") e.push('units must be "mm"');
  if (!isObj(x.meta) || !str(x.meta.name) || !isDate(x.meta.created) || !isDate(x.meta.modified)) e.push("meta must have a name and ISO created/modified dates");
  // Outline.
  const o = x.outline;
  if (!isObj(o)) e.push("outline missing");
  else if (o.kind === "rect") {
    if (!num(o.x) || !num(o.y) || !pos(o.w) || !pos(o.h)) e.push("outline rect needs finite x, y and positive w, h");
  } else if (o.kind === "polygon") {
    if (!Array.isArray(o.points) || o.points.length < 3 || !o.points.every(vec)) e.push("outline polygon needs at least 3 [x, y] points");
  } else e.push('outline.kind must be "rect" or "polygon"');
  if (!Array.isArray(x.layers) || x.layers.length !== PCB_LAYERS.length || !PCB_LAYERS.every((l) => (x.layers as unknown[]).includes(l))) e.push(`layers must be ${PCB_LAYERS.join(", ")}`);
  const ids = new Set<string>();
  const uniq = (id: unknown, at: string) => {
    if (!str(id) || !id) return void e.push(`${at}.id missing`);
    if (ids.has(id)) e.push(`${at}.id "${id}" is used twice`);
    ids.add(id);
  };
  // Footprints.
  const fpPads = new Map<string, Set<string>>();
  if (!Array.isArray(x.footprints)) e.push("footprints must be a list");
  else
    x.footprints.forEach((f: unknown, i: number) => {
      const at = `footprints[${i}]`;
      if (!isObj(f)) return void e.push(`${at} must be an object`);
      uniq(f.id, at);
      if (!str(f.partId) || !f.partId) e.push(`${at}.partId missing`);
      if (!str(f.ref) || !f.ref) e.push(`${at}.ref missing`);
      if (!str(f.value)) e.push(`${at}.value must be text`);
      const def = str(f.footprint) ? FOOTPRINTS.find((d) => d.id === f.footprint) : undefined;
      if (!def) e.push(`${at}.footprint "${String(f.footprint)}" is not in the library`);
      if (!num(f.x) || !num(f.y)) e.push(`${at} needs finite x, y`);
      if (!ROTATIONS.includes(f.rot as Rot)) e.push(`${at}.rot must be 0, 90, 180 or 270`);
      if (f.side !== "top") e.push(`${at}.side must be "top" (bottom-side placement is not supported)`);
      if (f.pinMap !== undefined) {
        if (!isObj(f.pinMap) || !Object.values(f.pinMap).every(str)) e.push(`${at}.pinMap must map pin ids to pad numbers`);
        else if (def) for (const p of Object.values(f.pinMap) as string[]) if (!def.pads.some((d) => d.number === p)) e.push(`${at}.pinMap names pad "${p}", which ${def.id} does not have`);
      }
      if (str(f.id) && def) fpPads.set(f.id, new Set(def.pads.map((p) => p.number)));
    });
  const layerOk = (l: unknown) => l === "F.Cu" || l === "B.Cu";
  if (!Array.isArray(x.traces)) e.push("traces must be a list");
  else
    x.traces.forEach((t: unknown, i: number) => {
      const at = `traces[${i}]`;
      if (!isObj(t)) return void e.push(`${at} must be an object`);
      uniq(t.id, at);
      if (!str(t.net)) e.push(`${at}.net must be text`);
      if (!layerOk(t.layer)) e.push(`${at}.layer must be F.Cu or B.Cu`);
      if (!pos(t.width)) e.push(`${at}.width must be positive`);
      if (!vec(t.a) || !vec(t.b)) e.push(`${at}.a and .b must be [x, y]`);
      if (t.invalid !== undefined && !str(t.invalid)) e.push(`${at}.invalid must be text`);
    });
  if (!Array.isArray(x.vias)) e.push("vias must be a list");
  else
    x.vias.forEach((v: unknown, i: number) => {
      const at = `vias[${i}]`;
      if (!isObj(v)) return void e.push(`${at} must be an object`);
      uniq(v.id, at);
      if (!str(v.net)) e.push(`${at}.net must be text`);
      if (!num(v.x) || !num(v.y)) e.push(`${at} needs finite x, y`);
      if (!pos(v.diameter) || !pos(v.drill)) e.push(`${at}.diameter and .drill must be positive`);
      else if ((v.drill as number) >= (v.diameter as number)) e.push(`${at}.drill must be smaller than its diameter`);
    });
  if (!Array.isArray(x.holes)) e.push("holes must be a list");
  else
    x.holes.forEach((h: unknown, i: number) => {
      const at = `holes[${i}]`;
      if (!isObj(h)) return void e.push(`${at} must be an object`);
      uniq(h.id, at);
      if (!num(h.x) || !num(h.y) || !pos(h.drill)) e.push(`${at} needs finite x, y and a positive drill`);
    });
  if (!Array.isArray(x.silk)) e.push("silk must be a list");
  else
    x.silk.forEach((s: unknown, i: number) => {
      const at = `silk[${i}]`;
      if (!isObj(s)) return void e.push(`${at} must be an object`);
      uniq(s.id, at);
      if (s.layer !== "F.SilkS" && s.layer !== "B.SilkS") e.push(`${at}.layer must be F.SilkS or B.SilkS`);
      if (s.kind === "text") {
        if (!str(s.text) || !num(s.x) || !num(s.y) || !pos(s.size)) e.push(`${at} text needs text, x, y and a positive size`);
      } else if (s.kind === "line") {
        if (!vec(s.a) || !vec(s.b) || !pos(s.width)) e.push(`${at} line needs a, b and a positive width`);
      } else e.push(`${at}.kind must be "text" or "line"`);
    });
  const r = x.rules;
  if (!isObj(r)) e.push("rules missing");
  else {
    for (const k of ["clearance", "minTrackWidth", "minViaDiameter", "minDrill", "minAnnularRing", "edgeClearance"]) if (!pos(r[k])) e.push(`rules.${k} must be a positive number (mm)`);
    if (!isObj(r.defaults) || !pos(r.defaults.trackWidth) || !pos(r.defaults.viaDiameter) || !pos(r.defaults.viaDrill)) e.push("rules.defaults needs positive trackWidth, viaDiameter and viaDrill");
  }
  if (!Array.isArray(x.nets)) e.push("nets must be a list");
  else {
    const names = new Set<string>();
    const seenPad = new Set<string>();
    x.nets.forEach((n: unknown, i: number) => {
      const at = `nets[${i}]`;
      if (!isObj(n) || !str(n.name) || !n.name) return void e.push(`${at} needs a name`);
      if (names.has(n.name)) e.push(`net "${n.name}" appears twice`);
      names.add(n.name);
      if (!Array.isArray(n.members)) return void e.push(`${at}.members must be a list`);
      n.members.forEach((m: unknown, j: number) => {
        if (!isObj(m) || !str(m.fp) || !str(m.pad)) return void e.push(`${at}.members[${j}] needs fp and pad`);
        const pads = fpPads.get(m.fp);
        if (!pads) e.push(`net "${n.name}" names footprint "${m.fp}", which is not on the board`);
        else if (!pads.has(m.pad)) e.push(`net "${n.name}" names pad ${m.pad} of "${m.fp}", which its footprint does not have`);
        const k = padKey(m.fp, m.pad);
        if (seenPad.has(k)) e.push(`pad ${k} is in more than one net`);
        seenPad.add(k);
      });
    });
  }
  if (!Array.isArray(x.unassigned) || !x.unassigned.every((u) => isObj(u) && str(u.partId) && str(u.ref) && str(u.kind) && str(u.reason))) e.push("unassigned must be a list of { partId, ref, kind, reason }");
  if (!str(x.netlistKey)) e.push("netlistKey must be text");
  return e;
}
