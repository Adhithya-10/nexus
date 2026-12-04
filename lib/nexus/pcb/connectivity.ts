// Copper connectivity computed from geometry only.
//
// Items: every pad (through-hole pads on F.Cu and B.Cu, SMD pads on F.Cu only), every trace (its own layer) and every
// via (both layers). Two items are joined when they share a copper layer and their copper touches or overlaps
// (gap ≤ 1 nm). A through-hole pad or a via is one item on both layers, so it joins F.Cu to B.Cu. Union-find over
// those contacts gives the copper islands.
//
// The nets the board SHOULD have come from the synced netlist (doc.nets). Against those:
//   - a net is complete when all its pads are in one island; otherwise its islands are joined in the ratsnest by a
//     minimum spanning tree over pad centres (Prim), and each MST edge is one unrouted connection;
//   - a short is an island holding pads of two or more different nets (a pad with no net counts as its own net);
//   - a wrong-net island holds pads of one net but copper labelled with another.
// Trace net labels never create connections; only copper geometry does.

import { UnionFind } from "../circuit/nets.ts";
import { footprintById } from "./footprints.ts";
import { boxesNear, circleShape, dist, padCentre, padShape, segmentShape, shapeBox, shapeGap, type BBox, type Shape } from "./geometry.ts";
import { padKey, padNetMap, type CopperLayer, type PcbDoc, type Vec } from "./model.ts";

export const CONTACT_TOLERANCE = 1e-6;

export type CopperItem = {
  /** Pads: "fpId#pad"; traces and vias: their ids. */
  readonly id: string;
  readonly kind: "pad" | "trace" | "via";
  readonly layers: ReadonlyArray<CopperLayer>;
  readonly shape: Shape;
  readonly box: BBox;
  /** Pads: the net from doc.nets (null when the pad is on no net). Traces and vias: their net label. */
  readonly net: string | null;
  /** Pads: owning footprint id, ref and pad number; centre for the ratsnest. */
  readonly fp?: string;
  readonly ref?: string;
  readonly pad?: string;
  readonly centre: Vec;
  /** Plated drill (through-hole pads and vias). */
  readonly drill?: number;
};

export function copperItems(doc: PcbDoc): CopperItem[] {
  const items: CopperItem[] = [];
  const padNet = padNetMap(doc);
  for (const fp of doc.footprints) {
    const def = footprintById(fp.footprint);
    if (!def) continue;
    for (const p of def.pads) {
      const shape = padShape(fp, p);
      items.push({
        id: padKey(fp.id, p.number),
        kind: "pad",
        layers: p.layers === "through" ? ["F.Cu", "B.Cu"] : ["F.Cu"],
        shape,
        box: shapeBox(shape),
        net: padNet.get(padKey(fp.id, p.number)) ?? null,
        fp: fp.id,
        ref: fp.ref,
        pad: p.number,
        centre: padCentre(fp, p),
        drill: p.drill,
      });
    }
  }
  for (const t of doc.traces) {
    const shape = segmentShape(t.a, t.b, t.width);
    items.push({ id: t.id, kind: "trace", layers: [t.layer], shape, box: shapeBox(shape), net: t.net, centre: [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2] });
  }
  for (const v of doc.vias) {
    const shape = circleShape([v.x, v.y], v.diameter);
    items.push({ id: v.id, kind: "via", layers: ["F.Cu", "B.Cu"], shape, box: shapeBox(shape), net: v.net, centre: [v.x, v.y], drill: v.drill });
  }
  return items;
}

export const shareLayer = (a: CopperItem, b: CopperItem) => a.layers.some((l) => b.layers.includes(l));

export type Island = {
  readonly index: number;
  readonly items: ReadonlyArray<string>;
  /** Nets of the pads in it (pads with no net appear as "(no net: R1.2)"). */
  readonly padNets: ReadonlyArray<string>;
  /** Net labels of its traces and vias. */
  readonly copperNets: ReadonlyArray<string>;
  readonly hasPads: boolean;
};

export type RatsLine = { readonly net: string; readonly a: string; readonly b: string; readonly from: Vec; readonly to: Vec; readonly length: number };

export type NetStatus = {
  readonly name: string;
  /** Pad item ids ("fpId#pad"). */
  readonly pads: ReadonlyArray<string>;
  /** Pads grouped by the copper island that joins them. */
  readonly groups: ReadonlyArray<ReadonlyArray<string>>;
  readonly complete: boolean;
  /** groups − 1. */
  readonly unrouted: number;
};

export type Short = { readonly island: number; readonly nets: ReadonlyArray<string>; readonly items: ReadonlyArray<string>; readonly at: Vec };
export type WrongNet = { readonly island: number; readonly net: string; readonly labels: ReadonlyArray<string>; readonly items: ReadonlyArray<string>; readonly at: Vec };

export type Connectivity = {
  readonly items: ReadonlyArray<CopperItem>;
  readonly islandOf: ReadonlyMap<string, number>;
  readonly islands: ReadonlyArray<Island>;
  readonly nets: ReadonlyArray<NetStatus>;
  readonly ratsnest: ReadonlyArray<RatsLine>;
  readonly shorts: ReadonlyArray<Short>;
  readonly wrongNets: ReadonlyArray<WrongNet>;
  readonly routing: RoutingStatus;
};

export type RoutingStatus = {
  /** Nets with two or more pads (the ones that need routing). */
  readonly nets: number;
  readonly completeNets: number;
  readonly unroutedConnections: number;
  readonly complete: boolean;
};

const noNet = (it: CopperItem) => `(no net: ${it.ref}.${it.pad})`;

/** Do two items' copper touch on a shared layer? */
export function itemsTouch(a: CopperItem, b: CopperItem): boolean {
  if (!shareLayer(a, b) || !boxesNear(a.box, b.box, CONTACT_TOLERANCE)) return false;
  return shapeGap(a.shape, b.shape).gap <= CONTACT_TOLERANCE;
}

export function analyseConnectivity(doc: PcbDoc): Connectivity {
  const items = copperItems(doc);
  const uf = new UnionFind();
  for (const it of items) uf.find(it.id);
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (uf.same(a.id, b.id)) continue;
      if (itemsTouch(a, b)) uf.union(a.id, b.id);
    }
  // Islands.
  const byRoot = new Map<string, CopperItem[]>();
  for (const it of items) {
    const r = uf.find(it.id);
    (byRoot.get(r) ?? byRoot.set(r, []).get(r)!).push(it);
  }
  const islandOf = new Map<string, number>();
  const islands: Island[] = [];
  for (const list of byRoot.values()) {
    const index = islands.length;
    for (const it of list) islandOf.set(it.id, index);
    const pads = list.filter((x) => x.kind === "pad");
    islands.push({
      index,
      items: list.map((x) => x.id),
      padNets: [...new Set(pads.map((p) => p.net ?? noNet(p)))].sort(),
      copperNets: [...new Set(list.filter((x) => x.kind !== "pad").map((x) => x.net!))].sort(),
      hasPads: pads.length > 0,
    });
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  const where = (ids: ReadonlyArray<string>): Vec => {
    // A point where the nets meet: the first non-pad item's centre, else the first pad's centre.
    const it = ids.map((i) => byId.get(i)!).find((x) => x.kind !== "pad") ?? byId.get(ids[0])!;
    return it.centre;
  };
  // Shorts: an island joining pads of different nets.
  const shorts: Short[] = [];
  const wrongNets: WrongNet[] = [];
  for (const isl of islands) {
    if (isl.padNets.length >= 2) {
      // Locate the contact between two different nets: the closest touching pair of items from different pad nets.
      shorts.push({ island: isl.index, nets: isl.padNets, items: isl.items, at: shortPoint(isl, byId) ?? where(isl.items) });
    } else if (isl.padNets.length === 1) {
      const labels = isl.copperNets.filter((n) => n !== isl.padNets[0]);
      if (labels.length) wrongNets.push({ island: isl.index, net: isl.padNets[0], labels, items: isl.items.filter((i) => labels.includes(byId.get(i)!.net ?? "")), at: where(isl.items.filter((i) => byId.get(i)!.kind !== "pad")) });
    }
  }
  // Nets and the ratsnest.
  const nets: NetStatus[] = [];
  const ratsnest: RatsLine[] = [];
  for (const n of doc.nets) {
    const pads = n.members.map((m) => padKey(m.fp, m.pad)).filter((k) => byId.has(k));
    const groupsMap = new Map<number, string[]>();
    for (const p of pads) {
      const k = islandOf.get(p)!;
      (groupsMap.get(k) ?? groupsMap.set(k, []).get(k)!).push(p);
    }
    const groups = [...groupsMap.values()];
    nets.push({ name: n.name, pads, groups, complete: groups.length <= 1, unrouted: Math.max(0, groups.length - 1) });
    if (groups.length < 2) continue;
    // Prim's MST over groups, edge weight = closest pad-centre distance between two groups.
    const inTree = [groups[0]];
    const rest = groups.slice(1);
    while (rest.length) {
      let best = { d: Infinity, i: 0, a: "", b: "" };
      rest.forEach((g, i) => {
        for (const x of g)
          for (const t of inTree)
            for (const y of t) {
              const d = dist(byId.get(x)!.centre, byId.get(y)!.centre);
              if (d < best.d) best = { d, i, a: y, b: x };
            }
      });
      ratsnest.push({ net: n.name, a: best.a, b: best.b, from: byId.get(best.a)!.centre, to: byId.get(best.b)!.centre, length: best.d });
      inTree.push(rest[best.i]);
      rest.splice(best.i, 1);
    }
  }
  const routed = nets.filter((n) => n.pads.length >= 2);
  const routing: RoutingStatus = {
    nets: routed.length,
    completeNets: routed.filter((n) => n.complete).length,
    unroutedConnections: routed.reduce((s, n) => s + n.unrouted, 0),
    complete: routed.every((n) => n.complete),
  };
  return { items, islandOf, islands, nets, ratsnest, shorts, wrongNets, routing };
}

/** Where two different nets meet inside an island: the contact point of the first touching pair whose nets differ. */
function shortPoint(isl: Island, byId: ReadonlyMap<string, CopperItem>): Vec | null {
  const list = isl.items.map((i) => byId.get(i)!);
  const netOf = (x: CopperItem) => (x.kind === "pad" ? x.net ?? noNet(x) : x.net!);
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (netOf(a) === netOf(b) || !itemsTouch(a, b)) continue;
      return shapeGap(a.shape, b.shape).at;
    }
  return null;
}

/** Net at a point on a layer (a pad, trace or via under it), for starting a trace. */
export function netAt(doc: PcbDoc, layer: CopperLayer, p: Vec): string | null {
  const probe = circleShape(p, 0);
  for (const it of copperItems(doc)) {
    if (!it.layers.includes(layer) || !it.net) continue;
    if (shapeGap(it.shape, probe).gap <= CONTACT_TOLERANCE) return it.net;
  }
  return null;
}

/** Just the routing summary (complete nets, unrouted connection count). */
export const routingStatus = (doc: PcbDoc): RoutingStatus => analyseConnectivity(doc).routing;
export const ratsnest = (doc: PcbDoc): ReadonlyArray<RatsLine> => analyseConnectivity(doc).ratsnest;
