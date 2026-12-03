// Connectivity: nets are derived from the document, never stored.
//
// Electrical union-find over:
//   - every link (pin↔pin, pin↔hole, hole↔hole, …↔junction node)
//   - breadboard buses (each hole joins its strip or rail conductor)
//   - net labels with the same name
//   - ground symbols (all are node 0)
// Geometry plays no part: two wires that cross in a drawing are only connected if a link or junction node says so.

import { busOf } from "./board.ts";
import { endKey, rotateOffset, type CircuitDoc, type End, type Part, type PinEnd } from "./model.ts";
import { paramOf, specOf } from "./parts.ts";

export class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      return x;
    }
    let r = x;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    // Path compression.
    while (x !== r) {
      const next = this.parent.get(x)!;
      this.parent.set(x, r);
      x = next;
    }
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
  same(a: string, b: string) {
    return this.find(a) === this.find(b);
  }
}

export const GROUND_KEY = "@gnd";
const labelKey = (name: string) => `@label:${name}`;
const busKey = (bus: string) => `@bus:${bus}`;

/** Adds the implicit buses (breadboard, labels, ground) for one endpoint. */
function addImplicit(uf: UnionFind, doc: CircuitDoc, e: End, parts: ReadonlyMap<string, Part>) {
  const k = endKey(e);
  uf.find(k);
  if (e.t === "hole") {
    const bus = busOf(e.hole, doc.board.splitRails);
    if (bus) uf.union(k, busKey(bus));
  }
}

function addPartImplicit(uf: UnionFind, p: Part) {
  if (p.kind === "ground") uf.union(endKey({ t: "pin", part: p.id, pin: "gnd" }), GROUND_KEY);
  if (p.kind === "label") uf.union(endKey({ t: "pin", part: p.id, pin: "net" }), labelKey(String(paramOf(p, "name"))));
}

export function electricalUF(doc: CircuitDoc): UnionFind {
  const uf = new UnionFind();
  const parts = new Map(doc.parts.map((p) => [p.id, p]));
  for (const p of doc.parts) {
    for (const pin of specOf(p.kind)?.pins ?? []) uf.find(endKey({ t: "pin", part: p.id, pin: pin.id }));
    addPartImplicit(uf, p);
  }
  for (const l of doc.links) {
    addImplicit(uf, doc, l.a, parts);
    addImplicit(uf, doc, l.b, parts);
    uf.union(endKey(l.a), endKey(l.b));
  }
  return uf;
}

export type NetInfo = {
  /** Stable within one document state: the net's root key. */
  readonly key: string;
  /** Display / SPICE name: "0" for ground, a label name, or N1, N2… */
  readonly name: string;
  readonly ground: boolean;
  readonly pins: ReadonlyArray<PinEnd>;
  readonly labels: ReadonlyArray<string>;
};

export type Netlist = {
  readonly nets: ReadonlyArray<NetInfo>;
  /** pin key ("p:<part>.<pin>") → net */
  readonly ofPin: ReadonlyMap<string, NetInfo>;
  readonly uf: UnionFind;
  /** Pins with nothing else on their net (unconnected terminals). */
  readonly unconnected: ReadonlyArray<PinEnd>;
};

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** Derives every net that touches at least one part pin. */
export function buildNetlist(doc: CircuitDoc): Netlist {
  const uf = electricalUF(doc);
  const refOf = new Map(doc.parts.map((p) => [p.id, p.ref]));
  const groups = new Map<string, { pins: PinEnd[]; labels: Set<string> }>();
  const groundRoot = uf.find(GROUND_KEY);
  const hasGround = doc.parts.some((p) => p.kind === "ground");
  for (const p of doc.parts) {
    for (const pin of specOf(p.kind)?.pins ?? []) {
      const e: PinEnd = { t: "pin", part: p.id, pin: pin.id };
      const root = uf.find(endKey(e));
      const g = groups.get(root) ?? { pins: [], labels: new Set<string>() };
      g.pins.push(e);
      if (p.kind === "label") g.labels.add(String(paramOf(p, "name")));
      groups.set(root, g);
    }
  }
  const pinName = (e: PinEnd) => `${refOf.get(e.part) ?? e.part}.${e.pin}`;
  const entries = [...groups.entries()].map(([root, g]) => ({ root, g, first: g.pins.map(pinName).sort(natural)[0] }));
  entries.sort((a, b) => natural(a.first, b.first));
  let n = 0;
  const used = new Set<string>();
  const nets: NetInfo[] = [];
  for (const { root, g } of entries) {
    const ground = hasGround && root === groundRoot;
    const labels = [...g.labels].sort(natural);
    let name: string;
    if (ground) name = "0";
    else if (labels.length) name = labels[0];
    else {
      do name = `N${++n}`;
      while (used.has(name));
    }
    used.add(name);
    nets.push({ key: root, name, ground, pins: g.pins, labels });
  }
  const ofPin = new Map<string, NetInfo>();
  for (const net of nets) for (const e of net.pins) ofPin.set(endKey(e), net);
  // A pin is unconnected when its net holds only that pin and no link touches it (labels and grounds alone count too).
  const touched = new Set<string>();
  for (const l of doc.links) {
    touched.add(endKey(l.a));
    touched.add(endKey(l.b));
  }
  const unconnected: PinEnd[] = [];
  for (const net of nets) {
    if (net.pins.length === 1 && !touched.has(endKey(net.pins[0]))) unconnected.push(net.pins[0]);
  }
  return { nets, ofPin, uf, unconnected };
}

export const netOf = (nl: Netlist, part: string, pin: string) => nl.ofPin.get(`p:${part}.${pin}`);

// ---------- View geometry ----------

export function schPinPos(p: Part, pinId: string): [number, number] | null {
  const pin = specOf(p.kind)?.pins.find((x) => x.id === pinId);
  if (!pin) return null;
  const [dx, dy] = rotateOffset(pin.sch[0], pin.sch[1], p.sch.rot, p.sch.flip);
  return [p.sch.x + dx, p.sch.y + dy];
}

export function bbPinPos(p: Part, pinId: string): [number, number] | null {
  if (!p.bb) return null;
  const pin = specOf(p.kind)?.pins.find((x) => x.id === pinId);
  if (!pin) return null;
  const [dx, dy] = rotateOffset(pin.bb[0], pin.bb[1], p.bb.rot);
  return [p.bb.x + dx, p.bb.y + dy];
}

// ---------- Ratsnest (connections that exist electrically but are not drawn in a view) ----------

export type View = "sch" | "bb";

/**
 * Pairs of endpoints the view should show as dashed "unrouted" lines: connections made in the other view (or through
 * labels / the breadboard) that this view does not draw yet. Minimum spanning tree between drawn clusters of each net.
 */
export function ratsnest(doc: CircuitDoc, view: View, posOf: (e: End) => [number, number] | null): Array<[End, End]> {
  const elec = electricalUF(doc);
  const drawn = new UnionFind();
  const parts = new Map(doc.parts.map((p) => [p.id, p]));
  for (const p of doc.parts) if (view === "sch") addPartImplicit(drawn, p);
  for (const l of doc.links) {
    const viewLink = view === "sch" ? l.sch !== undefined && l.a.t !== "hole" && l.b.t !== "hole" : l.a.t === "hole" || l.b.t === "hole" || l.bb !== undefined;
    if (!viewLink) continue;
    if (view === "bb") {
      addImplicit(drawn, doc, l.a, parts);
      addImplicit(drawn, doc, l.b, parts);
    }
    drawn.union(endKey(l.a), endKey(l.b));
  }
  // Anchors visible in this view.
  const anchors: { e: End; key: string; pos: [number, number] }[] = [];
  for (const p of doc.parts) {
    const spec = specOf(p.kind);
    if (!spec) continue;
    if (view === "bb" && (spec.bb === "none" || !p.bb)) continue;
    for (const pin of spec.pins) {
      const e: End = { t: "pin", part: p.id, pin: pin.id };
      const pos = posOf(e);
      if (pos) anchors.push({ e, key: endKey(e), pos });
    }
  }
  if (view === "sch") for (const n of doc.nodes) anchors.push({ e: { t: "node", node: n.id }, key: `n:${n.id}`, pos: [n.x, n.y] });
  else {
    const seen = new Set<string>();
    for (const l of doc.links)
      for (const e of [l.a, l.b])
        if (e.t === "hole" && !seen.has(e.hole)) {
          seen.add(e.hole);
          const pos = posOf(e);
          if (pos) anchors.push({ e, key: endKey(e), pos });
        }
  }
  const byNet = new Map<string, typeof anchors>();
  for (const a of anchors) {
    const r = elec.find(a.key);
    (byNet.get(r) ?? byNet.set(r, []).get(r)!).push(a);
  }
  const out: Array<[End, End]> = [];
  for (const list of byNet.values()) {
    const clusters = new Map<string, typeof anchors>();
    for (const a of list) {
      const r = drawn.find(a.key);
      (clusters.get(r) ?? clusters.set(r, []).get(r)!).push(a);
    }
    if (clusters.size < 2) continue;
    const cl = [...clusters.values()];
    const inTree = [cl[0]];
    const rest = cl.slice(1);
    while (rest.length) {
      let best = { d: Infinity, i: 0, a: cl[0][0], b: cl[0][0] };
      rest.forEach((c, i) => {
        for (const x of c)
          for (const t of inTree)
            for (const y of t) {
              const d = Math.hypot(x.pos[0] - y.pos[0], x.pos[1] - y.pos[1]);
              if (d < best.d) best = { d, i, a: y, b: x };
            }
      });
      out.push([best.a.e, best.b.e]);
      inTree.push(rest[best.i]);
      rest.splice(best.i, 1);
    }
  }
  return out;
}
