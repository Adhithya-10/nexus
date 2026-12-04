// Proposed changes: build, preview and apply them as pure functions on the circuit document.
//
// A proposal records the value each edit expects to replace (`from`) and, for rewires, the ids of the wires it expects
// to move. applyChange refuses a stale proposal (the circuit changed since it was made) rather than apply it to a
// different circuit. Nothing is mutated: the caller pushes the returned document onto its undo history (history.ts),
// so undo restores the exact previous document.

import { addPart, addWire, setParam } from "../circuit/edit.ts";
import { nextRef, type CircuitDoc, type End, type Link, type ParamValue } from "../circuit/model.ts";
import { paramOf, specOf } from "../circuit/parts.ts";
import { solveDc, type DcResult } from "../sim/dc.ts";
import type { ParamEdit, ProposedChange, Rewire } from "./types.ts";
import { natural, si } from "./util.ts";

const UNIT: Readonly<Record<string, string>> = { resistance: "Ω", power: "W", capacitance: "F", inductance: "H", voltage: "V", current: "A" };

/** A parameter value as a person reads it: 330 → "330 Ω" for a resistance. */
export function describeValue(key: string, v: ParamValue): string {
  return typeof v === "number" && UNIT[key] ? si(v, UNIT[key]) : String(v);
}

const editId = (e: ParamEdit) => `${e.part}.${e.key}=${String(e.to)}`;
const rewireId = (r: Rewire) => (r.op === "insert-series-resistor" ? `${r.part}.${r.pin}+R${r.resistance}` : `${r.part}.swap(${r.pins.join(",")})`);

export function makeChange(title: string, purpose: string, edits: ReadonlyArray<ParamEdit>, rewires: ReadonlyArray<Rewire> = []): ProposedChange {
  const id = `chg:${[...edits.map(editId), ...rewires.map(rewireId)].join(";")}`;
  return { id, title, purpose, edits, ...(rewires.length ? { rewires } : {}) };
}

/** A one-parameter proposal for a part of `doc`, or null when the part or parameter does not exist. */
export function paramChange(doc: CircuitDoc, partId: string, key: string, to: ParamValue, title: string, purpose: string): ProposedChange | null {
  const p = doc.parts.find((x) => x.id === partId);
  if (!p || !specOf(p.kind)?.params.some((s) => s.key === key)) return null;
  const from = paramOf(p, key);
  if (from === undefined) return null;
  return makeChange(title, purpose, [{ part: p.id, ref: p.ref, key, from, to }]);
}

/** Ids of the links touching one pin, sorted. */
export function linksAtPin(doc: CircuitDoc, part: string, pin: string): Link[] {
  const at = (e: End) => e.t === "pin" && e.part === part && e.pin === pin;
  return doc.links.filter((l) => at(l.a) || at(l.b)).sort((a, b) => natural(a.id, b.id));
}

/** Can this pin be rewired by the assistant? (connected, and only by wires, not breadboard seats) */
export const rewirable = (doc: CircuitDoc, part: string, pin: string) => {
  const ls = linksAtPin(doc, part, pin);
  return ls.length > 0 && ls.every((l) => l.kind === "wire");
};

/** A proposal to insert a new series resistor at a pin, or null when the pin cannot be rewired safely. */
export function insertResistorChange(doc: CircuitDoc, partId: string, pin: string, resistance: number, power: number, title: string, purpose: string): ProposedChange | null {
  const p = doc.parts.find((x) => x.id === partId);
  if (!p || !rewirable(doc, partId, pin)) return null;
  const rw: Rewire = { op: "insert-series-resistor", part: p.id, ref: p.ref, pin, newRef: nextRef("R", doc.parts), resistance, power, links: linksAtPin(doc, partId, pin).map((l) => l.id) };
  return makeChange(title, purpose, [], [rw]);
}

export function swapPinsChange(doc: CircuitDoc, partId: string, a: string, b: string, title: string, purpose: string): ProposedChange | null {
  const p = doc.parts.find((x) => x.id === partId);
  if (!p) return null;
  const ls = [...linksAtPin(doc, partId, a), ...linksAtPin(doc, partId, b)];
  if (!ls.length || ls.some((l) => l.kind !== "wire")) return null;
  const rw: Rewire = { op: "swap-pins", part: p.id, ref: p.ref, pins: [a, b], links: ls.map((l) => l.id).sort(natural) };
  return makeChange(title, purpose, [], [rw]);
}

// ---------- Apply ----------

export type ApplyResult = { readonly ok: boolean; readonly doc: CircuitDoc; readonly message: string };

const sameIds = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) => a.length === b.length && [...a].sort(natural).every((x, i) => x === [...b].sort(natural)[i]);

function applyRewire(doc: CircuitDoc, rw: Rewire): ApplyResult {
  const p = doc.parts.find((x) => x.id === rw.part);
  if (!p) return { ok: false, doc, message: `${rw.ref} no longer exists: the proposal is stale.` };
  if (rw.op === "swap-pins") {
    const [a, b] = rw.pins;
    const now = [...linksAtPin(doc, p.id, a), ...linksAtPin(doc, p.id, b)];
    if (!sameIds(now.map((l) => l.id), rw.links)) return { ok: false, doc, message: `The wiring of ${p.ref} changed since the proposal was made: it is stale.` };
    if (now.some((l) => l.kind !== "wire")) return { ok: false, doc, message: `${p.ref} is seated on the breadboard: turn it round by hand.` };
    const swap = (e: End): End => (e.t === "pin" && e.part === p.id && (e.pin === a || e.pin === b) ? { ...e, pin: e.pin === a ? b : a } : e);
    const links = doc.links.map((l) => (now.some((x) => x.id === l.id) ? { ...l, a: swap(l.a), b: swap(l.b) } : l));
    return { ok: true, doc: { ...doc, links }, message: `Swapped the connections of ${p.ref} ${a} and ${b}.` };
  }
  const now = linksAtPin(doc, p.id, rw.pin);
  if (!sameIds(now.map((l) => l.id), rw.links)) return { ok: false, doc, message: `The wiring at ${p.ref} ${rw.pin} changed since the proposal was made: it is stale.` };
  if (now.some((l) => l.kind !== "wire")) return { ok: false, doc, message: `${p.ref} is seated on the breadboard: add the resistor by hand.` };
  if (doc.parts.some((x) => x.ref === rw.newRef)) return { ok: false, doc, message: `${rw.newRef} is already used: the proposal is stale.` };
  const added = addPart(doc, "resistor", { ref: rw.newRef, params: { resistance: rw.resistance, power: rw.power }, sch: { x: p.sch.x, y: p.sch.y - 8, rot: 0 } });
  if (!added.ok || !added.id) return { ok: false, doc, message: added.message ?? "Could not add the resistor." };
  const rid = added.id;
  const move = (e: End): End => (e.t === "pin" && e.part === p.id && e.pin === rw.pin ? { t: "pin", part: rid, pin: "1" } : e);
  let next: CircuitDoc = { ...added.doc, links: added.doc.links.map((l) => (now.some((x) => x.id === l.id) ? { ...l, a: move(l.a), b: move(l.b) } : l)) };
  const w = addWire(next, { t: "pin", part: rid, pin: "2" }, { t: "pin", part: p.id, pin: rw.pin }, { sch: { points: [] } });
  if (!w.ok) return { ok: false, doc, message: w.message ?? "Could not wire the resistor." };
  next = w.doc;
  return { ok: true, doc: next, message: `Inserted ${rw.newRef} (${si(rw.resistance, "Ω")}, ${si(rw.power, "W")}) in series with ${p.ref} ${rw.pin}.` };
}

/**
 * Applies a proposal to `doc` without mutating it. Refuses (ok: false, the same doc returned) when any edit's `from`
 * no longer matches the circuit, a part is gone, or a value is invalid.
 */
export function applyChange(doc: CircuitDoc, change: ProposedChange): ApplyResult {
  let next = doc;
  const done: string[] = [];
  for (const e of change.edits) {
    const p = next.parts.find((x) => x.id === e.part);
    if (!p) return { ok: false, doc, message: `${e.ref} no longer exists: the proposal is stale.` };
    const cur = paramOf(p, e.key);
    if (cur !== e.from)
      return {
        ok: false,
        doc,
        message: `Stale proposal: ${p.ref} ${e.key} is now ${describeValue(e.key, cur ?? "—")}, but the proposal was made for ${describeValue(e.key, e.from)}. Nothing was changed.`,
      };
    const r = setParam(next, p.id, e.key, e.to);
    if (!r.ok) return { ok: false, doc, message: `${p.ref}: ${r.message}` };
    next = r.doc;
    done.push(`${p.ref} ${e.key} ${describeValue(e.key, e.from)} → ${describeValue(e.key, e.to)}`);
  }
  for (const rw of change.rewires ?? []) {
    const r = applyRewire(next, rw);
    if (!r.ok) return { ok: false, doc, message: r.message };
    next = r.doc;
    done.push(r.message);
  }
  return { ok: true, doc: next, message: `Applied "${change.title}": ${done.join("; ")}.` };
}

// ---------- Preview ----------

export type Effect = { readonly label: string; readonly before: string; readonly after: string };

export type Preview = {
  readonly ok: boolean;
  /** The document after the change (the original when it cannot be applied). Never the same object as the input on success. */
  readonly doc: CircuitDoc;
  readonly message: string;
  /** One line per edit: "R1 resistance 330 Ω → 1 kΩ". */
  readonly edits: ReadonlyArray<string>;
  /** DC quantities before and after (named nets, LEDs, edited parts), from two real solves. */
  readonly effects: ReadonlyArray<Effect>;
  readonly before: DcResult;
  readonly after: DcResult | null;
};

function snapshot(doc: CircuitDoc, r: DcResult, partIds: ReadonlySet<string>): Map<string, string> {
  const m = new Map<string, string>();
  if (!r.ok) return m;
  for (const n of r.nodes) if (n.net !== "0" && !/^N\d+$/.test(n.net) && n.v !== null) m.set(`V(${n.net})`, si(n.v, "V"));
  for (const p of r.parts) {
    if (!(p.kind === "led" || partIds.has(p.id) || partIds.has(p.ref))) continue;
    if (p.i !== null) m.set(`I(${p.ref})`, si(p.i, "A"));
    if (p.p !== null && p.kind !== "vsource") m.set(`P(${p.ref})`, si(p.p, "W"));
  }
  return m;
}

export function previewChange(doc: CircuitDoc, change: ProposedChange): Preview {
  const before = solveDc(doc);
  const r = applyChange(doc, change);
  const edits = [
    ...change.edits.map((e) => `${e.ref} ${e.key} ${describeValue(e.key, e.from)} → ${describeValue(e.key, e.to)}`),
    ...(change.rewires ?? []).map((rw) =>
      rw.op === "insert-series-resistor" ? `Insert ${rw.newRef} = ${si(rw.resistance, "Ω")} (${si(rw.power, "W")}) at ${rw.ref} ${rw.pin}` : `Swap ${rw.ref} ${rw.pins[0]} and ${rw.pins[1]}`,
    ),
  ];
  if (!r.ok) return { ok: false, doc, message: r.message, edits, effects: [], before, after: null };
  const after = solveDc(r.doc);
  const ids = new Set<string>([...change.edits.map((e) => e.part), ...(change.rewires ?? []).flatMap((rw) => (rw.op === "insert-series-resistor" ? [rw.part, rw.newRef] : [rw.part]))]);
  const a = snapshot(doc, before, ids);
  const b = snapshot(r.doc, after, ids);
  const labels = [...new Set([...a.keys(), ...b.keys()])].sort(natural);
  const effects = labels.map((label) => ({ label, before: a.get(label) ?? "—", after: b.get(label) ?? "—" })).filter((e) => e.before !== e.after);
  return { ok: true, doc: r.doc, message: r.message, edits, effects, before, after };
}
