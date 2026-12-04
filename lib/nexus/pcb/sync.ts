// Circuit → PCB synchronisation.
//
// pcbNetlist(circuit) derives what the board must contain: one footprint per circuit part that has a physical
// footprint (with its explicit pin → pad map), and the nets between those pads (from circuit/nets.ts buildNetlist).
// Ground symbols and net labels are net-only (they name nets and place nothing). Parts without a verified mapping are
// reported as unassigned, never guessed.
//
// syncPcb(pcb, circuit) brings a board up to date while keeping everything the user did on it: placement by part id,
// routing, vias, holes, silkscreen. It never deletes copper: traces whose net disappeared, changed, or that ended on a
// removed part's pad are kept and marked `invalid` with a reason, and listed in the report.

import { buildNetlist } from "../circuit/nets.ts";
import type { CircuitDoc, Part } from "../circuit/model.ts";
import { paramOf, specOf, DIODE_MODELS, LED_MODELS } from "../circuit/parts.ts";
import { fmt } from "../units.ts";
import { footprintById, footprintChoices, optionFor } from "./footprints.ts";
import { footprintCourtyard, padShape, segmentShape, circleShape, shapeGap, type BBox } from "./geometry.ts";
import { outlinePolygon, padKey, padNetMap, type PcbDoc, type PcbFootprint, type PcbNet, type PcbTrace, type PcbUnassigned, type PcbVia } from "./model.ts";
import { polygonBox } from "./geometry.ts";

export type PartAssignment = {
  readonly partId: string;
  readonly ref: string;
  readonly kind: string;
  readonly value: string;
  /** null: no footprint (net-only or unmapped). */
  readonly footprint: string | null;
  readonly pinMap: Readonly<Record<string, string>> | null;
  /** Ground symbols and net labels. */
  readonly netOnly: boolean;
  /** Why there is no footprint (unmapped parts). */
  readonly reason?: string;
};

export type NetlistNet = { readonly name: string; readonly ground: boolean; readonly pins: ReadonlyArray<{ readonly partId: string; readonly pin: string }> };

export type PcbNetlist = {
  readonly parts: ReadonlyArray<PartAssignment>;
  /** Every circuit net that touches at least one footprint pad. */
  readonly nets: ReadonlyArray<NetlistNet>;
  /** Fingerprint of the circuit's parts and connectivity (not of footprint choices). */
  readonly key: string;
};

// ---------- Fingerprint ----------

/** Two independent FNV-1a 32-bit hashes, 16 hex digits. Not cryptographic; detects change. */
export function fingerprint(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193 + 2 * i + 1) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

// ---------- Values ----------

export function partValue(p: Part): string {
  const n = (k: string) => Number(paramOf(p, k));
  switch (p.kind) {
    case "resistor":
      return fmt(n("resistance"), "Ω", 3);
    case "capacitor":
      return fmt(n("capacitance"), "F", 3);
    case "inductor":
      return fmt(n("inductance"), "H", 3);
    case "pot":
      return fmt(n("resistance"), "Ω", 3) + " pot";
    case "led":
      return `${LED_MODELS[String(paramOf(p, "colour"))]?.label.split(" ")[0] ?? "LED"} LED`;
    case "diode":
      return DIODE_MODELS[String(paramOf(p, "model"))]?.label.split(" ")[0] ?? "Diode";
    case "npn":
      return "2N3904";
    case "pnp":
      return "2N3906";
    case "nmos":
      return "2N7000";
    case "ne555":
      return "NE555";
    case "74hc00":
      return "74HC00";
    case "vsource":
      return `${fmt(n("voltage"), "V", 3)} input`;
    case "switch":
      return "Switch (off-board)";
    default:
      return specOf(p.kind)?.name ?? p.kind;
  }
}

/** The footprint a part gets when nobody chose one: the first option, or the package that matches its model. */
export function defaultFootprint(p: Part): string | null {
  const ch = footprintChoices(p.kind);
  if (ch.kind !== "mapped") return null;
  if (p.kind === "diode" && String(paramOf(p, "model")) === "1n4007") return "D_DO-41_P10.16mm";
  return ch.options[0].footprint;
}

// ---------- Netlist ----------

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/**
 * What the board must contain for this circuit. `assignments` (part id → footprint id) override the choice; a board
 * passed as `current` keeps the footprints it already uses when they are still allowed.
 */
export function pcbNetlist(circuit: CircuitDoc, assignments: Readonly<Record<string, string>> = {}, current?: PcbDoc): PcbNetlist {
  const curFp = new Map((current?.footprints ?? []).map((f) => [f.partId, f.footprint]));
  const parts: PartAssignment[] = [];
  for (const p of circuit.parts) {
    const ch = footprintChoices(p.kind);
    const base = { partId: p.id, ref: p.ref, kind: p.kind, value: partValue(p) };
    if (ch.kind === "net-only") parts.push({ ...base, footprint: null, pinMap: null, netOnly: true });
    else if (ch.kind === "unmapped") parts.push({ ...base, footprint: null, pinMap: null, netOnly: false, reason: ch.reason });
    else {
      const wanted = [assignments[p.id], curFp.get(p.id), defaultFootprint(p)].find((f) => f !== undefined && f !== null && optionFor(p.kind, f));
      const opt = optionFor(p.kind, wanted!)!;
      parts.push({ ...base, footprint: opt.footprint, pinMap: opt.pinMap, netOnly: false });
    }
  }
  const placed = new Set(parts.filter((p) => p.footprint).map((p) => p.partId));
  const nl = buildNetlist(circuit);
  const nameTaken = new Set(nl.nets.map((n) => n.name));
  const nets: NetlistNet[] = [];
  for (const n of nl.nets) {
    const pins = n.pins.filter((e) => placed.has(e.part)).map((e) => ({ partId: e.part, pin: e.pin }));
    if (!pins.length) continue;
    const name = n.ground ? (nameTaken.has("GND") ? "0" : "GND") : n.name;
    nets.push({ name, ground: n.ground, pins });
  }
  nets.sort((a, b) => natural(a.name, b.name));
  // Fingerprint the circuit itself: every physical part and every net's pins (footprint choices excluded).
  const text = [
    ...[...circuit.parts].sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => `P|${p.id}|${p.ref}|${p.kind}|${partValue(p)}`),
    ...nl.nets
      .map((n) => `N|${n.ground ? "GND" : n.name}|${n.pins.map((e) => `${e.part}.${e.pin}`).sort().join(",")}`)
      .sort(),
  ].join("\n");
  return { parts, nets, key: fingerprint(text) };
}

/** True when the circuit changed since the board was last synced. */
export const pcbNeedsSync = (pcb: PcbDoc, circuit: CircuitDoc) => pcb.netlistKey !== pcbNetlist(circuit).key;

// ---------- Sync ----------

export type SyncChange = { readonly partId: string; readonly ref: string; readonly what: "footprint" | "value" | "ref" | "pins" | "net"; readonly from: string; readonly to: string };

export type SyncReport = {
  readonly added: ReadonlyArray<{ readonly partId: string; readonly ref: string; readonly footprint: string }>;
  readonly removed: ReadonlyArray<{ readonly partId: string; readonly ref: string; readonly footprintId: string }>;
  readonly changed: ReadonlyArray<SyncChange>;
  readonly netsAdded: ReadonlyArray<string>;
  readonly netsRemoved: ReadonlyArray<string>;
  readonly netsRenamed: ReadonlyArray<{ readonly from: string; readonly to: string }>;
  /** Traces and vias kept but marked invalid by this sync. */
  readonly tracesInvalidated: ReadonlyArray<{ readonly id: string; readonly net: string; readonly reason: string }>;
  readonly unassigned: ReadonlyArray<PcbUnassigned>;
  /** Nothing changed (the key matched and every footprint was already right). */
  readonly unchanged: boolean;
};

const GAP = 2;

/** Places new footprints in free rows: inside the outline when there is room, otherwise below everything. */
function placer(doc: PcbDoc) {
  const outline = polygonBox(outlinePolygon(doc.outline));
  const boxes: BBox[] = doc.footprints.map((f) => footprintCourtyard(f, footprintById(f.footprint)!));
  const bottom = boxes.reduce((m, b) => Math.max(m, b.y1), -Infinity);
  let cx = outline.x0 + GAP;
  let rowTop = boxes.length ? bottom + GAP : outline.y0 + GAP;
  let rowH = 0;
  return (footprint: string): { x: number; y: number } => {
    const c = footprintById(footprint)!.courtyard;
    const w = c.x1 - c.x0;
    const h = c.y1 - c.y0;
    if (cx + w > outline.x1 - GAP && cx > outline.x0 + GAP) {
      cx = outline.x0 + GAP;
      rowTop += rowH + GAP;
      rowH = 0;
    }
    const pos = { x: round(cx - c.x0), y: round(rowTop - c.y0) };
    cx += w + GAP;
    rowH = Math.max(rowH, h);
    return pos;
  };
}

const round = (v: number) => Math.round(v * 100) / 100;

/** Pads (as shapes per layer) of the given footprints, for "does this trace end on that pad" checks. */
function padShapesOf(fps: ReadonlyArray<PcbFootprint>) {
  const out: Array<{ fp: PcbFootprint; pad: string; through: boolean; shape: ReturnType<typeof padShape> }> = [];
  for (const fp of fps) {
    const d = footprintById(fp.footprint);
    if (!d) continue;
    for (const p of d.pads) out.push({ fp, pad: p.number, through: p.layers === "through", shape: padShape(fp, p) });
  }
  return out;
}

const touches = (pads: ReturnType<typeof padShapesOf>, t: PcbTrace | PcbVia) => {
  const s = "a" in t ? segmentShape(t.a, t.b, t.width) : circleShape([t.x, t.y], t.diameter);
  return pads.filter((p) => ("a" in t ? p.through || t.layer === "F.Cu" : true) && shapeGap(s, p.shape).gap <= 1e-6);
};

export function syncPcb(pcb: PcbDoc, circuit: CircuitDoc, assignments: Readonly<Record<string, string>> = {}, now = new Date()): { doc: PcbDoc; report: SyncReport } {
  const nl = pcbNetlist(circuit, assignments, pcb);
  const oldByPart = new Map(pcb.footprints.map((f) => [f.partId, f]));
  const usedIds = new Set(pcb.footprints.map((f) => f.id));
  const place = placer(pcb);
  const added: Array<{ partId: string; ref: string; footprint: string }> = [];
  const changed: SyncChange[] = [];
  const footprints: PcbFootprint[] = [];
  const keep = new Set<string>();
  for (const a of nl.parts) {
    if (!a.footprint || !a.pinMap) continue;
    const old = oldByPart.get(a.partId);
    if (old) {
      keep.add(old.id);
      const ch = (what: SyncChange["what"], from: string, to: string) => from !== to && changed.push({ partId: a.partId, ref: a.ref, what, from, to });
      ch("ref", old.ref, a.ref);
      ch("value", old.value, a.value);
      ch("footprint", old.footprint, a.footprint);
      ch("pins", JSON.stringify(old.pinMap ?? {}), JSON.stringify(a.pinMap));
      footprints.push({ ...old, ref: a.ref, value: a.value, footprint: a.footprint, pinMap: { ...a.pinMap } });
    } else {
      let id = `fp-${a.partId}`;
      for (let i = 2; usedIds.has(id); i++) id = `fp-${a.partId}-${i}`;
      usedIds.add(id);
      const at = place(a.footprint);
      footprints.push({ id, partId: a.partId, ref: a.ref, value: a.value, footprint: a.footprint, x: at.x, y: at.y, rot: 0, side: "top", pinMap: { ...a.pinMap } });
      added.push({ partId: a.partId, ref: a.ref, footprint: a.footprint });
    }
  }
  const removedFps = pcb.footprints.filter((f) => !keep.has(f.id));
  const removed = removedFps.map((f) => ({ partId: f.partId, ref: f.ref, footprintId: f.id }));

  // New nets in pad terms.
  const fpOfPart = new Map(footprints.map((f) => [f.partId, f]));
  const newNets: PcbNet[] = nl.nets.map((n) => ({
    name: n.name,
    members: n.pins.map((e) => {
      const fp = fpOfPart.get(e.partId)!;
      return { fp: fp.id, pad: fp.pinMap![e.pin] };
    }),
  }));

  // Match old nets to new ones by shared pads (names like N1, N2 shift when parts are added).
  const oldNets = pcb.nets;
  const pairs: Array<{ o: number; n: number; shared: number }> = [];
  oldNets.forEach((o, oi) => {
    const s = new Set(o.members.map((m) => padKey(m.fp, m.pad)));
    newNets.forEach((n, ni) => {
      const shared = n.members.filter((m) => s.has(padKey(m.fp, m.pad))).length;
      if (shared > 0) pairs.push({ o: oi, n: ni, shared });
    });
  });
  pairs.sort((a, b) => b.shared - a.shared || (oldNets[a.o].name === newNets[a.n].name ? -1 : 0) - (oldNets[b.o].name === newNets[b.n].name ? -1 : 0));
  const oldTo = new Map<number, number>();
  const newFrom = new Map<number, number>();
  for (const p of pairs) {
    if (oldTo.has(p.o) || newFrom.has(p.n)) continue;
    oldTo.set(p.o, p.n);
    newFrom.set(p.n, p.o);
  }
  // Same name, no shared pads (e.g. every pad of the net was replaced): still the same net.
  oldNets.forEach((o, oi) => {
    if (oldTo.has(oi)) return;
    const ni = newNets.findIndex((n, i) => n.name === o.name && !newFrom.has(i));
    if (ni >= 0) {
      oldTo.set(oi, ni);
      newFrom.set(ni, oi);
    }
  });
  const rename = new Map<string, string>();
  const netsRenamed: Array<{ from: string; to: string }> = [];
  const netsRemoved: string[] = [];
  oldNets.forEach((o, oi) => {
    const ni = oldTo.get(oi);
    if (ni === undefined) netsRemoved.push(o.name);
    else {
      rename.set(o.name, newNets[ni].name);
      if (newNets[ni].name !== o.name) netsRenamed.push({ from: o.name, to: newNets[ni].name });
    }
  });
  const netsAdded = newNets.filter((_, i) => !newFrom.has(i)).map((n) => n.name);
  const newNames = new Set(newNets.map((n) => n.name));

  // Net changes per kept part's pad (after renames).
  const oldPadNet = padNetMap(pcb);
  const newPadNet = padNetMap({ nets: newNets });
  for (const fp of footprints) {
    const old = oldByPart.get(fp.partId);
    if (!old || old.footprint !== fp.footprint) continue;
    for (const pad of new Set(Object.values(fp.pinMap ?? {}))) {
      const was = oldPadNet.get(padKey(fp.id, pad));
      const now = newPadNet.get(padKey(fp.id, pad));
      const wasR = was === undefined ? undefined : rename.get(was) ?? `${was} (removed)`;
      if (wasR !== now) changed.push({ partId: fp.partId, ref: fp.ref, what: "net", from: `pad ${pad}: ${was ?? "no net"}`, to: `pad ${pad}: ${now ?? "no net"}` });
    }
  }

  // Copper: rename, then invalidate (keep!) what no longer fits.
  const invalidated: Array<{ id: string; net: string; reason: string }> = [];
  const removedPads = padShapesOf(removedFps);
  const newPads = padShapesOf(footprints);
  const fix = <T extends PcbTrace | PcbVia>(t: T): T => {
    const net = rename.get(t.net) ?? t.net;
    let reason: string | undefined;
    if (!newNames.has(net)) reason = `net "${t.net}" no longer exists in the circuit`;
    if (!reason) {
      const gone = touches(removedPads, t)[0];
      if (gone) reason = `it ended on ${gone.fp.ref} pad ${gone.pad}, which was removed from the circuit`;
    }
    if (!reason) {
      const wrong = touches(newPads, t).find((p) => {
        const pn = newPadNet.get(padKey(p.fp.id, p.pad));
        return pn !== undefined && pn !== net;
      });
      if (wrong) reason = `${wrong.fp.ref} pad ${wrong.pad} is now on net "${newPadNet.get(padKey(wrong.fp.id, wrong.pad))}", not "${net}"`;
    }
    if (reason && reason !== t.invalid) invalidated.push({ id: t.id, net, reason });
    const next = { ...t, net } as T;
    return reason ? { ...next, invalid: reason } : next;
  };
  const traces = pcb.traces.map(fix);
  const vias = pcb.vias.map(fix);

  const unassigned: PcbUnassigned[] = nl.parts.filter((p) => !p.footprint && !p.netOnly).map((p) => ({ partId: p.partId, ref: p.ref, kind: p.kind, reason: p.reason ?? "No footprint." }));
  const unchanged = pcb.netlistKey === nl.key && !added.length && !removed.length && !changed.length && !netsAdded.length && !netsRemoved.length && !netsRenamed.length && !invalidated.length;
  const doc: PcbDoc = unchanged
    ? pcb
    : {
        ...pcb,
        meta: { ...pcb.meta, modified: now.toISOString() },
        footprints,
        traces,
        vias,
        nets: newNets,
        unassigned,
        netlistKey: nl.key,
      };
  return { doc, report: { added, removed, changed, netsAdded, netsRemoved, netsRenamed, tracesInvalidated: invalidated, unassigned, unchanged } };
}
