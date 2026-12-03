// Electrical rule check for the canonical document. Runs without simulating.
//
// certainty:
//   "definite"   follows from the model with no assumptions (a missing ground, a source short-circuited by a wire,
//                a lead pair in one breadboard strip, an unconnected terminal).
//   "heuristic"  a likely mistake that can be intended (an LED with no resistor in its nets). Worded with "may".
// The topology checks shared with the solver (voltage loops, contradictory sources, current-source cut-sets, floating
// islands) come from lib/nexus/sim/dc.ts so the editor and the solver can never disagree about them.

import { linkTouchesPart, type CircuitDoc, type End } from "./model.ts";
import { buildNetlist, ratsnest } from "./nets.ts";
import { bbPinPos } from "./nets.ts";
import { isSeated, schEndPos } from "./edit.ts";
import { holeById } from "./board.ts";
import { partParamErrors, specOf } from "./parts.ts";
import { solveDc, type Diagnostic } from "../sim/dc.ts";

export type ErcItem = Diagnostic & { readonly certainty: "definite" | "heuristic" };

const TOPOLOGY = new Set(["E-VSHORT", "E-VCONFLICT", "E-VLOOP", "E-ICUT", "W-FLOAT", "E-SINGULAR"]);

export function erc(doc: CircuitDoc): ErcItem[] {
  const out: ErcItem[] = [];
  const nl = buildNetlist(doc);
  const refOf = new Map(doc.parts.map((p) => [p.id, p.ref]));
  const electrical = doc.parts.filter((p) => specOf(p.kind)?.sim !== "annotation" && p.kind !== "ground");

  // Parameters.
  for (const p of doc.parts) for (const m of partParamErrors(p)) out.push({ severity: "error", code: "E-PARAM", message: m, parts: [p.id], certainty: "definite" });

  // Ground.
  if (electrical.length && !doc.parts.some((p) => p.kind === "ground"))
    out.push({ severity: "error", code: "E-NOGND", message: "No ground reference: add a ground symbol to the negative side of the supply.", parts: [], certainty: "definite" });

  // Unconnected terminals of simulation-supported parts (design-only boards often leave pins free by design).
  for (const e of nl.unconnected) {
    const p = doc.parts.find((x) => x.id === e.part)!;
    const spec = specOf(p.kind)!;
    if (spec.sim !== "supported" || p.kind === "ground") continue;
    const pin = spec.pins.find((x) => x.id === e.pin)!;
    out.push({ severity: "warning", code: "W-OPEN", message: `${p.ref} ${pin.name} is not connected to anything.`, parts: [p.id], certainty: "definite" });
  }
  // Dangling labels / grounds.
  for (const p of doc.parts) {
    if (p.kind !== "label" && p.kind !== "ground") continue;
    const net = nl.ofPin.get(`p:${p.id}.${p.kind === "label" ? "net" : "gnd"}`);
    if (net && net.pins.every((x) => { const k = doc.parts.find((q) => q.id === x.part)?.kind; return k === "label" || k === "ground"; }))
      out.push({ severity: "info", code: "I-LONELY", message: `${p.ref} (${p.kind === "label" ? `label ${String(p.params.name)}` : "ground"}) is not attached to any part.`, parts: [p.id], certainty: "definite" });
  }

  // Two-terminal parts with both terminals on one net are bypassed.
  for (const p of doc.parts) {
    const spec = specOf(p.kind);
    if (!spec || spec.pins.length !== 2 || spec.sim !== "supported" || p.kind === "vsource") continue;
    const a = nl.ofPin.get(`p:${p.id}.${spec.pins[0].id}`);
    const b = nl.ofPin.get(`p:${p.id}.${spec.pins[1].id}`);
    if (a && b && a === b && a.pins.length > 2) {
      const seats = doc.links.filter((l) => l.kind === "seat" && linkTouchesPart(l, p.id)).map((l) => (l.b.t === "hole" ? l.b.hole : l.a.t === "hole" ? l.a.hole : "")).filter(Boolean);
      const sameStrip = seats.length === 2 && holeById(seats[0])?.bus === holeById(seats[1])?.bus;
      out.push({
        severity: "warning",
        code: "W-BYPASS",
        message: sameStrip
          ? `${p.ref}'s two leads are in the same breadboard strip (${seats.join(", ")}), so the strip shorts it out. Turn it to span two strips.`
          : `Both terminals of ${p.ref} are on net ${a.name}: it is shorted out and carries no current.`,
        parts: [p.id],
        certainty: "definite",
      });
    }
  }

  // LEDs with nothing to limit current (heuristic).
  for (const p of doc.parts) {
    if (p.kind !== "led") continue;
    const nets = ["anode", "cathode"].map((pin) => nl.ofPin.get(`p:${p.id}.${pin}`));
    const limited = nets.some((n) => n?.pins.some((x) => {
      const k = doc.parts.find((q) => q.id === x.part)?.kind;
      return x.part !== p.id && (k === "resistor" || k === "pot" || k === "isource");
    }));
    const sourced = nets.some((n) => n?.pins.some((x) => doc.parts.find((q) => q.id === x.part)?.kind === "vsource"));
    if (!limited && sourced)
      out.push({ severity: "warning", code: "W-LEDR", message: `${p.ref} may have no current-limiting resistor: it connects straight to a voltage source. The simulation will show the current the LED model allows.`, parts: [p.id], certainty: "heuristic" });
  }

  // Suspicious: a source terminal tied straight to ground on the + side (fine for negative rails, so information only).
  for (const p of doc.parts) {
    if (p.kind !== "vsource") continue;
    const pos = nl.ofPin.get(`p:${p.id}.pos`);
    const neg = nl.ofPin.get(`p:${p.id}.neg`);
    if (pos?.ground && neg && !neg.ground && Number(p.params.voltage ?? 5) > 0)
      out.push({ severity: "info", code: "I-NEGRAIL", message: `${p.ref}'s + terminal is on ground, so its − side sits at −${String(p.params.voltage)} V. Intended for a negative rail?`, parts: [p.id], certainty: "heuristic" });
  }

  // Nets with two different label names.
  for (const n of nl.nets) if (n.labels.length > 1) out.push({ severity: "warning", code: "W-2NAMES", message: `One net carries labels ${n.labels.join(" and ")}: they are connected.`, parts: [], nets: n.labels, certainty: "definite" });

  // Junctions with a single wire (dangling wire ends).
  for (const node of doc.nodes) {
    const k = doc.links.filter((l) => (l.a.t === "node" && l.a.node === node.id) || (l.b.t === "node" && l.b.node === node.id)).length;
    if (k === 1) out.push({ severity: "warning", code: "W-DANGLE", message: `A schematic wire ends in empty space at (${node.x}, ${node.y}).`, parts: [], certainty: "definite" });
  }

  // Design-only parts.
  const designOnly = doc.parts.filter((p) => specOf(p.kind)?.sim === "design-only");
  if (designOnly.length)
    out.push({ severity: "info", code: "I-DESIGN", message: `${designOnly.map((p) => p.ref).join(", ")} ${designOnly.length === 1 ? "is" : "are"} design-only: wiring, ERC and BOM work, but DC simulation is blocked while ${designOnly.length === 1 ? "it is" : "they are"} placed.`, parts: designOnly.map((p) => p.id), certainty: "definite" });

  // Breadboard placement.
  for (const p of doc.parts) {
    const spec = specOf(p.kind);
    if (!spec || spec.bb === "none" || p.kind === "ground") continue;
    if (!p.bb) out.push({ severity: "info", code: "I-NOTBB", message: `${p.ref} is in the schematic but not on the breadboard. Its connections are kept; drag it onto the board to build it.`, parts: [p.id], certainty: "definite" });
    else if (spec.bb === "board" && !isSeated(doc, p.id)) out.push({ severity: "warning", code: "W-UNSEATED", message: `${p.ref} is on the breadboard canvas but not inserted into holes, so its breadboard position connects nothing.`, parts: [p.id], certainty: "definite" });
  }
  const posBb = (e: End): [number, number] | null => {
    if (e.t === "hole") {
      const h = holeById(e.hole);
      return h ? [h.x, h.y] : null;
    }
    if (e.t === "pin") {
      const p = doc.parts.find((x) => x.id === e.part);
      return p ? bbPinPos(p, e.pin) : null;
    }
    return null;
  };
  const rsSch = ratsnest(doc, "sch", (e) => schEndPos(doc, e)).length;
  const rsBb = ratsnest(doc, "bb", posBb).length;
  if (rsSch) out.push({ severity: "info", code: "I-RATS-SCH", message: `${rsSch} connection${rsSch === 1 ? "" : "s"} made on the breadboard ${rsSch === 1 ? "is" : "are"} not drawn in the schematic yet (dashed lines).`, parts: [], certainty: "definite" });
  if (rsBb) out.push({ severity: "info", code: "I-RATS-BB", message: `${rsBb} schematic connection${rsBb === 1 ? "" : "s"} ${rsBb === 1 ? "is" : "are"} not wired on the breadboard yet (dashed lines).`, parts: [], certainty: "definite" });

  // Topology shared with the solver.
  if (electrical.length && !out.some((d) => d.code === "E-NOGND" || d.code === "E-PARAM")) {
    const r = solveDc(doc);
    for (const d of r.diagnostics) if (TOPOLOGY.has(d.code)) out.push({ ...d, certainty: "definite" });
  }

  const order = { error: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]).map((d) => ({ ...d, parts: d.parts.filter((id) => refOf.has(id)) }));
}
