// diagnose(ctx): the circuit's findings, each backed by computation on this circuit.
//
// Sources, in order:
//   1. ERC (lib/nexus/circuit/erc.ts): topology and parameter rules (no ground, open terminals, bypassed parts, shorted
//      or contradictory sources, invalid parameters, design-only parts). Passed through with their codes, plus evidence.
//   2. The DC solver (lib/nexus/sim/dc.ts): refusals (E-UNSUPPORTED, E-NOCONV, E-SINGULAR, E-GATEFLOAT, W-FLOAT…) and
//      rating warnings on transistors and diodes, with the operating point as evidence.
//   3. The assistant's own checks on the SOLVED result ("AS-" codes): LED current against the model's 30 mA maximum and
//      the typical 5–20 mA indicator range, with a series-resistor proposal from the E24 series; resistor power against
//      its rating (P = V·I checked against I²R and V²/R); reversed LEDs and diodes; solver convergence aids.
//   4. Digital-logic validation (lib/nexus/digital/netlist.ts) when the context carries a LogicDoc.
//   5. Logic-level pairing between design-only boards, only where the component library has the data (Arduino Uno R3
//      I/O at 5 V, ESP32 VDD33 absolute maximum 3.6 V).
// Layout-only ERC notes (I-NOTBB, I-RATS-SCH, I-RATS-BB: a part or wire present in one view only) are left to the
// editor; they are not engineering findings.

import { erc, type ErcItem } from "../circuit/erc.ts";
import type { CircuitDoc, Part } from "../circuit/model.ts";
import { buildNetlist, type Netlist } from "../circuit/nets.ts";
import { bjtModelOf, diodeModelOf, LED_FIT_CURRENT, mosModelOf, numParam, paramOf, specOf } from "../circuit/parts.ts";
import { getComponent } from "../components/index.ts";
import { validateLogic } from "../digital/netlist.ts";
import type { ComponentId } from "../models.ts";
import { AC_SUPPORTED_KINDS } from "../sim/ac.ts";
import { DEFAULTS, type DcResult, type Diagnostic, type PartResult } from "../sim/dc.ts";
import { TRAN_SUPPORTED } from "../sim/transient.ts";
import { nearestStandard } from "../eseries.ts";
import { insertResistorChange, makeChange, paramChange, swapPinsChange } from "./change.ts";
import type { AssistContext, Certainty, Evidence, Finding, ProposedChange, Refs, Severity } from "./types.ts";
import { componentsOf, dcOf, natural, ratingFor, refs, seriesDiodeCurrent, SEVERITY_ORDER, si, vfAt } from "./util.ts";

/** Typical indicator-LED operating range used for "too dim" / "above typical" notes, A. */
export const LED_TARGET_RANGE = { min: 0.005, max: LED_FIT_CURRENT } as const;
/** The current the LED-resistor proposals aim for, A. */
export const LED_TARGET_CURRENT = 0.01;

const LAYOUT_ONLY = new Set(["I-NOTBB", "I-RATS-SCH", "I-RATS-BB"]);

type Ctx = {
  readonly doc: CircuitDoc;
  readonly nl: Netlist;
  readonly byId: ReadonlyMap<string, Part>;
  readonly dc: DcResult;
};

const refOf = (c: Ctx, id: string) => c.byId.get(id)?.ref ?? id;
const refsOf = (c: Ctx, ids: ReadonlyArray<string>) => ids.map((id) => refOf(c, id)).join(", ");

function finding(f: Omit<Finding, "id" | "parts" | "nets" | "refs"> & { parts?: ReadonlyArray<string>; nets?: ReadonlyArray<string>; refs?: Refs }): Finding {
  const parts = [...new Set(f.parts ?? [])].sort(natural);
  const nets = [...new Set(f.nets ?? [])].sort(natural);
  const id = `${f.code}:${parts.length ? parts.join(",") : nets.join(",")}`;
  return { ...f, id, parts, nets, refs: f.refs ?? refs() };
}

// ---------- Pass-through of ERC and solver diagnostics, with evidence ----------

const CODE_REFS: Readonly<Record<string, readonly [string[], string[]]>> = {
  "E-NOGND": [["voltage-current-resistance", "kirchhoffs-laws"], []],
  "W-OPEN": [["series-parallel"], []],
  "W-FLOAT": [["kirchhoffs-laws", "capacitors-charging"], []],
  "E-VSHORT": [["kirchhoffs-laws"], []],
  "E-VCONFLICT": [["kirchhoffs-laws"], []],
  "E-VLOOP": [["kirchhoffs-laws"], []],
  "E-ICUT": [["kirchhoffs-laws"], []],
  "W-BYPASS": [["series-parallel"], []],
  "E-PARAM": [[], []],
  "W-LEDR": [["diodes-leds", "ohms-law"], ["led", "resistor"]],
  "E-GATEFLOAT": [["transistors-mosfets"], ["mosfet-2n7000"]],
  "W-QIMAX": [["transistors-mosfets"], []],
  "W-QVMAX": [["transistors-mosfets"], []],
  "W-QVEBO": [["transistors-mosfets"], []],
  "W-QVGS": [["transistors-mosfets"], []],
  "W-QPOWER": [["transistors-mosfets", "ohms-law"], []],
  "W-DMAX": [["diodes-leds"], ["diode"]],
};

function passThrough(c: Ctx, d: Diagnostic, certainty: Certainty): Finding | null {
  const parts = d.parts.filter((id) => c.byId.has(id));
  const nets = [...(d.nets ?? [])];
  const [lessons, comps] = CODE_REFS[d.code] ?? [[], []];
  const r = refs(lessons, [...comps, ...componentsOf(parts.map((id) => c.byId.get(id)))]);
  const base = { code: d.code, severity: d.severity as Severity, certainty, parts, nets, refs: r };
  const msg = d.message;
  const sources = c.doc.parts.filter((p) => p.kind === "vsource");
  switch (d.code) {
    case "E-NOGND": {
      const electrical = c.doc.parts.filter((p) => specOf(p.kind)?.sim !== "annotation" && p.kind !== "ground");
      return finding({
        ...base,
        title: "No ground reference",
        explanation:
          "Every node voltage is measured from ground (node 0). With no ground symbol the nodal equations have no reference, so the DC, AC and transient solvers refuse to run.",
        evidence: [
          { label: "Ground symbols", value: "0" },
          { label: "Electrical parts", value: String(electrical.length) },
        ],
        suggestion: sources.length ? `Place a ground symbol on ${sources[0].ref}'s − terminal.` : "Place a ground symbol on the negative side of the supply.",
      });
    }
    case "E-VSHORT": {
      const p = c.byId.get(parts[0]);
      return finding({
        ...base,
        title: `${p?.ref ?? "A source"} is short-circuited`,
        explanation: `${msg} An ideal source has no internal resistance, so KVL across it (V = ${p ? si(numParam(p, "voltage"), "V") : "E"} and V = 0 on one net) has no solution; a real supply would deliver its maximum current into the short.`,
        evidence: [
          ...(p ? [{ label: `${p.ref} voltage`, value: si(numParam(p, "voltage"), "V") }] : []),
          { label: "Net on both terminals", value: nets.join(", ") || "one net" },
        ],
        suggestion: `Remove the wire that joins ${p?.ref ?? "the source"}'s + and − terminals.`,
      });
    }
    case "E-VCONFLICT": {
      const srcs = parts.map((id) => c.byId.get(id)!).filter((p) => p.kind === "vsource");
      const volts = srcs.map((p) => ({ label: `${p.ref} voltage`, value: si(numParam(p, "voltage"), "V") }));
      const diff = srcs.length === 2 ? Math.abs(numParam(srcs[0], "voltage") - numParam(srcs[1], "voltage")) : null;
      return finding({
        ...base,
        title: `Conflicting ideal voltages: ${refsOf(c, parts)}`,
        explanation: `${msg}`,
        evidence: [
          ...volts,
          ...(diff !== null ? [{ label: "KVL mismatch around the loop", value: si(diff, "V"), formula: `|${srcs[0].ref} − ${srcs[1].ref}|` }] : []),
        ],
        suggestion: "Use one source per rail, or put a resistance between the two sources if they are meant to be different rails.",
      });
    }
    case "W-OPEN": {
      const p = c.byId.get(parts[0]);
      const spec = p && specOf(p.kind);
      const open = p && spec ? c.nl.unconnected.filter((e) => e.part === p.id).map((e) => spec.pins.find((x) => x.id === e.pin)?.name ?? e.pin) : [];
      return finding({
        ...base,
        title: `${p?.ref ?? "A part"} has an unconnected terminal`,
        explanation: `${open.length > 1 ? `${open.join(" and ")} of ${p?.ref} are` : `${p?.ref} ${open[0] ?? ""} is`} not connected to anything, so no current can flow through ${p?.ref ?? "it"}.`,
        evidence: open.map((n) => ({ label: `${p?.ref} ${n}`, value: "no connection" })),
        suggestion: `Wire the open terminal of ${p?.ref ?? "the part"} into the circuit, or delete the part if it is not needed.`,
      });
    }
    case "W-FLOAT":
      return finding({
        ...base,
        title: `Floating ${nets.length === 1 ? "net" : "nets"}: ${nets.join(", ")}`,
        explanation: "These nets have no DC path to ground (only capacitors, open switches or nothing), so their DC voltage is undefined and the solver shows “—” for them.",
        evidence: [{ label: "Nets with no DC path to ground", value: nets.join(", ") || "—" }],
        suggestion: "Give each floating net a DC path: a resistor to ground or to a supply (for example a 100 kΩ bleed resistor), or close the switch that isolates it.",
      });
    case "E-PARAM": {
      const p = c.byId.get(parts[0]);
      const spec = p && specOf(p.kind);
      const bad = p && spec ? spec.params.filter((s) => msg.includes(s.label)).map((s) => ({ label: `${p.ref} ${s.label}`, value: String(paramOf(p, s.key)) })) : [];
      return finding({ ...base, title: `Invalid parameter on ${p?.ref ?? "a part"}`, explanation: msg, evidence: bad.length ? bad : [{ label: "Rule", value: msg }], suggestion: "Enter a valid value in the properties panel." });
    }
    case "E-UNSUPPORTED": {
      const list = parts.map((id) => c.byId.get(id)!);
      return finding({
        ...base,
        title: `No simulation model: ${refsOf(c, parts)}`,
        explanation: `${msg} NEXUS does not substitute an approximate model.`,
        evidence: list.map((p) => ({
          label: `${p.ref} (${specOf(p.kind)?.name ?? p.kind})`,
          value: `DC: no; AC: ${AC_SUPPORTED_KINDS.has(p.kind) ? "yes" : "no"}; transient: ${TRAN_SUPPORTED.has(p.kind) ? "yes" : "no"}`,
        })),
        suggestion: "Remove the design-only parts (or move them to another sheet) to simulate the rest; wiring, ERC and BOM still work with them placed.",
      });
    }
    case "E-NOCONV": {
      const devs = parts.length;
      return finding({
        ...base,
        title: "The DC solver did not converge",
        explanation: `${msg} No unconverged values are shown.`,
        evidence: [
          { label: "Nonlinear devices", value: String(devs) },
          { label: "Newton iteration cap per attempt", value: String(DEFAULTS.maxIter) },
          { label: "Attempts", value: "Newton; gmin stepping 1e-2 → 1e-12 S; source stepping 10 % → 100 %" },
        ],
        suggestion: "Look for a diode, LED or transistor junction straight across a voltage source, and add a series resistor.",
      });
    }
    case "E-SINGULAR":
      return finding({ ...base, title: "No unique DC solution (singular matrix)", explanation: msg, evidence: [{ label: "Solver", value: "pivot vanished during LU factorisation" }], suggestion: "Check for parts connected only to each other, or ideal elements in contradiction." });
    case "E-GATEFLOAT":
      return finding({ ...base, title: `${refsOf(c, parts)} gate is floating`, explanation: msg, evidence: [{ label: "Gate net", value: nets.join(", ") }, { label: "DC gate current", value: "0 A (insulated gate)" }], suggestion: "Add a pull-down (for example 100 kΩ to ground) or drive the gate from a defined voltage." });
    case "W-BYPASS":
      return finding({ ...base, title: `${refsOf(c, parts)} is shorted out`, explanation: msg, evidence: [{ label: "Voltage across it", value: "0 V (both terminals on one net)" }], suggestion: "Move one terminal to a different net (or a different breadboard strip)." });
    case "W-LEDR":
      return finding({
        ...base,
        title: `${refsOf(c, parts)} may have no current-limiting resistor`,
        explanation: `${msg} The DC result is not available, so the current could not be computed.`,
        evidence: [{ label: "Resistor on the LED's nets", value: "none found" }],
        suggestion: "Add a series resistor: R = (V_supply − V_F) / I_F, e.g. (5 V − 2 V) / 10 mA = 300 Ω.",
      });
    case "W-QIMAX":
    case "W-QVMAX":
    case "W-QVEBO":
    case "W-QVGS":
    case "W-QPOWER": {
      const r = c.dc.ok ? c.dc.parts.find((x) => x.id === parts[0]) : undefined;
      const t = r?.transistor;
      const ev: Evidence[] = [];
      if (t?.type === "bjt") ev.push({ label: "I_C", value: si(t.ic, "A") }, { label: "V_CE", value: si(t.vce, "V") }, { label: "V_BE", value: si(t.vbe, "V") });
      if (t?.type === "mosfet") ev.push({ label: "I_D", value: si(t.id, "A") }, { label: "V_DS", value: si(t.vds, "V") }, { label: "V_GS", value: si(t.vgs, "V") });
      if (r?.p != null) ev.push({ label: "Dissipation", value: si(r.p, "W"), formula: "Σ V_pin · I_pin" });
      const p = c.byId.get(parts[0]);
      const rt = p ? (bjtModelOf(p) ?? mosModelOf(p))?.ratings : undefined;
      if (rt?.pMax !== undefined) ev.push({ label: "Rated dissipation (25 °C)", value: si(rt.pMax, "W") });
      if (rt?.iMax !== undefined) ev.push({ label: "Rated continuous current", value: si(rt.iMax, "A") });
      return finding({ ...base, title: `${refsOf(c, parts)} exceeds a rating of its model`, explanation: msg, evidence: ev, suggestion: "Reduce the load current or voltage, or choose a transistor with higher ratings." });
    }
    case "W-DMAX": {
      const r = c.dc.ok ? c.dc.parts.find((x) => x.id === parts[0]) : undefined;
      const p = c.byId.get(parts[0]);
      const m = p ? diodeModelOf(p) : undefined;
      return finding({
        ...base,
        title: `${refsOf(c, parts)} current above its maximum`,
        explanation: msg,
        evidence: [...(r?.i != null ? [{ label: "Solved forward current", value: si(r.i, "A") }] : []), ...(m ? [{ label: `${m.label} maximum`, value: si(m.iMax, "A") }] : [])],
        suggestion: "Add or increase a series resistor so the current stays below the rating.",
      });
    }
    default:
      return finding({ ...base, title: msg, explanation: msg, evidence: [{ label: "Rule", value: d.code }], suggestion: "" });
  }
}

// ---------- LEDs and diodes on the solved result ----------

/** A resistor alone in series with one of the LED's pins (the net holds just the two pins), if any. */
function seriesResistor(c: Ctx, led: Part): { r: Part; ledPin: string } | null {
  for (const pin of ["anode", "cathode"]) {
    const net = c.nl.ofPin.get(`p:${led.id}.${pin}`);
    if (!net || net.ground) continue;
    const others = net.pins.filter((e) => !(e.part === led.id && e.pin === pin)).map((e) => c.byId.get(e.part)!).filter((p) => p.kind !== "label");
    if (others.length === 1 && others[0].kind === "resistor") return { r: others[0], ledPin: pin };
  }
  return null;
}

type LedFix = { change: ProposedChange | null; evidence: Evidence[]; text: string };

/** The resistor that brings the LED to LED_TARGET_CURRENT if the voltage across the LED + resistor chain stays put. */
function ledFix(c: Ctx, led: Part, res: PartResult): LedFix | null {
  const m = diodeModelOf(led);
  if (!m || res.v === null || res.i === null) return null;
  const s = seriesResistor(c, led);
  const rNow = s ? numParam(s.r, "resistance") : 0;
  const vChain = res.v + (s ? res.i * rNow : 0);
  const vfT = vfAt(m, LED_TARGET_CURRENT);
  const exact = (vChain - vfT) / LED_TARGET_CURRENT;
  if (!(exact > 0)) return null;
  const rStd = nearestStandard(exact, "E24", "up");
  if (rStd === null) return null;
  const iPred = seriesDiodeCurrent(m, rStd, vChain);
  const pR = iPred * iPred * rStd;
  const rating = Math.max(0.25, ratingFor(pR) ?? 0.25);
  const evidence: Evidence[] = [
    { label: s ? `Voltage across ${led.ref} + ${s.r.ref}` : `Voltage across ${led.ref}`, value: si(vChain, "V"), formula: s ? "V_LED + I·R" : undefined },
    { label: `${led.ref} V_F at ${si(LED_TARGET_CURRENT, "A")} (LED model)`, value: si(vfT, "V"), formula: "n·V_T·ln(I/I_S + 1) + I·R_S" },
    { label: "Exact resistor for the target", value: si(exact, "Ω"), formula: "(V_chain − V_F) / I_target" },
    { label: "Next E24 value up", value: si(rStd, "Ω") },
    { label: "Predicted current with it (LED model)", value: si(iPred, "A"), formula: "V_F(I) + I·R = V_chain" },
    { label: "Resistor dissipation", value: si(pR, "W"), formula: "I²·R" },
  ];
  const purpose = `Bring ${led.ref} to about ${si(LED_TARGET_CURRENT, "A")} (predicted ${si(iPred, "A")}), inside the typical 5–20 mA range.`;
  let change: ProposedChange | null = null;
  if (s) {
    const edits = [{ part: s.r.id, ref: s.r.ref, key: "resistance", from: paramOf(s.r, "resistance")!, to: rStd }];
    const curRating = numParam(s.r, "power");
    if (2 * pR > curRating) edits.push({ part: s.r.id, ref: s.r.ref, key: "power", from: paramOf(s.r, "power")!, to: rating });
    change = makeChange(`Set ${s.r.ref} to ${si(rStd, "Ω")}`, purpose, edits);
  } else {
    change =
      insertResistorChange(c.doc, led.id, "anode", rStd, rating, `Add ${si(rStd, "Ω")} in series with ${led.ref}`, purpose) ??
      insertResistorChange(c.doc, led.id, "cathode", rStd, rating, `Add ${si(rStd, "Ω")} in series with ${led.ref}`, purpose);
  }
  const text = s ? `Change ${s.r.ref} to ${si(rStd, "Ω")} (E24, next value up from ${si(exact, "Ω")}).` : `Add a ${si(rStd, "Ω")} resistor (E24, next value up from ${si(exact, "Ω")}) in series with ${led.ref}.`;
  return { change, evidence, text };
}

function ledFindings(c: Ctx): Finding[] {
  if (!c.dc.ok) return [];
  const out: Finding[] = [];
  for (const res of c.dc.parts) {
    if (res.kind !== "led" && res.kind !== "diode") continue;
    const p = c.byId.get(res.id)!;
    const m = diodeModelOf(p);
    if (!m || res.i === null || res.v === null) continue;
    const I = res.i;
    const V = res.v;
    const r = refs(["diodes-leds", "ohms-law"], [...componentsOf([p]), "resistor"]);
    const solved: Evidence[] = [
      { label: `${p.ref} V_AK (solved)`, value: si(V, "V") },
      { label: `${p.ref} current (solved)`, value: si(I, "A") },
    ];
    if (V < -0.1 && Math.abs(I) <= 1e-6) {
      const isLed = p.kind === "led";
      const fix = swapPinsChange(c.doc, p.id, "anode", "cathode", `Turn ${p.ref} round`, `Forward-bias ${p.ref} so current flows from anode to cathode.`);
      out.push(
        finding({
          code: "AS-REVERSED",
          severity: isLed ? "warning" : "info",
          certainty: "potential",
          title: `${p.ref} is reverse-biased`,
          parts: [p.id],
          nets: res.terminals.map((t) => t.net),
          explanation: isLed
            ? `The solved anode is ${si(-V, "V")} below the cathode, so ${p.ref} blocks and carries only ${si(I, "A")}: it will not light. An LED is usually meant to be forward-biased; check its orientation (long lead = anode, towards +).${V < -5 ? " Typical LEDs are rated for only 5 V reverse; breakdown is not modelled." : ""}`
            : `The solved anode is ${si(-V, "V")} below the cathode, so ${p.ref} blocks. This may be intended (blocking, flyback or protection diodes sit reverse-biased in normal operation).`,
          evidence: [...solved, { label: "Reverse voltage", value: si(-V, "V"), formula: "V_K − V_A" }],
          suggestion: isLed ? `Turn ${p.ref} round (swap anode and cathode) if it should light.` : `If ${p.ref} should conduct, swap its anode and cathode.`,
          ...(fix ? { fix } : {}),
          refs: r,
        }),
      );
      continue;
    }
    if (p.kind !== "led") continue;
    const fix = ledFix(c, p, res);
    const s = seriesResistor(c, p);
    const limitEv: Evidence[] = s
      ? [
          { label: `${s.r.ref} resistance`, value: si(numParam(s.r, "resistance"), "Ω") },
          { label: `${s.r.ref} voltage`, value: si(I * numParam(s.r, "resistance"), "V"), formula: "I·R" },
        ]
      : [{ label: "Series resistor", value: "none (the LED's nets hold no resistor alone in series)" }];
    if (I > m.iMax) {
      out.push(
        finding({
          code: "AS-LED-OVERCURRENT",
          severity: "error",
          certainty: "confirmed",
          title: `${p.ref} current ${si(I, "A")} exceeds the ${si(m.iMax, "A")} maximum`,
          parts: [p.id, ...(s ? [s.r.id] : [])],
          nets: res.terminals.map((t) => t.net),
          explanation: s
            ? `The DC solution puts ${si(I, "A")} through ${p.ref}, above the ${si(m.iMax, "A")} continuous maximum used for this LED model (typical 5 mm indicator LED): ${s.r.ref} is too small to limit it. A real LED would overheat and fail.`
            : `${p.ref} has no series resistor, so only the LED's own series resistance (${si(m.rs, "Ω")} in the model) and the source limit the current. The DC solution gives ${si(I, "A")}, above the ${si(m.iMax, "A")} continuous maximum: a real LED would be destroyed.`,
          evidence: [...solved, ...limitEv, { label: "LED maximum (model)", value: si(m.iMax, "A") }, { label: "LED dissipation", value: si(V * I, "W"), formula: "V_AK·I" }, ...(fix?.evidence ?? [])],
          suggestion: fix?.text ?? "Add a series resistor: R = (V_supply − V_F) / I_F.",
          ...(fix?.change ? { fix: fix.change } : {}),
          refs: r,
        }),
      );
    } else if (I > LED_TARGET_RANGE.max * (1 + 1e-6)) {
      out.push(
        finding({
          code: "AS-LED-HIGH",
          severity: "warning",
          certainty: "potential",
          title: `${p.ref} runs at ${si(I, "A")}, above the typical 20 mA`,
          parts: [p.id, ...(s ? [s.r.id] : [])],
          nets: res.terminals.map((t) => t.net),
          explanation: `${si(I, "A")} is below the ${si(m.iMax, "A")} maximum of the model but above the 20 mA typical operating point, which shortens LED life and wastes power.`,
          evidence: [...solved, ...limitEv, { label: "Typical range", value: "5–20 mA" }, ...(fix?.evidence ?? [])],
          suggestion: fix?.text ?? "Increase the series resistance.",
          ...(fix?.change ? { fix: fix.change } : {}),
          refs: r,
        }),
      );
    } else if (Math.abs(I) <= 1e-6) {
      const open = c.doc.parts.filter((x) => x.kind === "switch" && paramOf(x, "closed") !== true);
      out.push(
        finding({
          code: "AS-LED-DARK",
          severity: "info",
          certainty: "potential",
          title: `${p.ref} carries no current`,
          parts: [p.id, ...open.map((x) => x.id)],
          nets: res.terminals.map((t) => t.net),
          explanation: `The DC solution gives ${si(I, "A")} through ${p.ref} with ${si(V, "V")} across it (the ${m.label} model needs about ${si(vfAt(m, 0.001), "V")} for 1 mA), so it is dark.${open.length ? ` ${open.map((x) => x.ref).join(", ")} ${open.length === 1 ? "is" : "are"} open.` : ""} This may be intended.`,
          evidence: [...solved, { label: "V_F for 1 mA (LED model)", value: si(vfAt(m, 0.001), "V") }, ...open.map((x) => ({ label: `${x.ref}`, value: "open" }))],
          suggestion: open.length ? `Close ${open.map((x) => x.ref).join(", ")} if the LED should light.` : "Check that the LED's chain reaches the supply with enough voltage.",
          refs: r,
        }),
      );
    } else if (I < LED_TARGET_RANGE.min) {
      out.push(
        finding({
          code: "AS-LED-DIM",
          severity: "info",
          certainty: "potential",
          title: `${p.ref} runs at ${si(I, "A")}, below the typical 5–20 mA`,
          parts: [p.id, ...(s ? [s.r.id] : [])],
          nets: res.terminals.map((t) => t.net),
          explanation: `${p.ref} conducts, but at ${si(I, "A")} it will be dim. This may be intended (low-power indicators often run at 1–2 mA).`,
          evidence: [...solved, ...limitEv, { label: "Typical range", value: "5–20 mA" }, ...(fix?.evidence ?? [])],
          suggestion: fix?.text ?? "Reduce the series resistance for more brightness.",
          ...(fix?.change ? { fix: fix.change } : {}),
          refs: r,
        }),
      );
    }
  }
  return out;
}

// ---------- Resistor power ----------

function resistorFindings(c: Ctx): Finding[] {
  if (!c.dc.ok) return [];
  const out: Finding[] = [];
  for (const res of c.dc.parts) {
    if (res.kind !== "resistor" || res.p === null || res.v === null || res.i === null) continue;
    const p = c.byId.get(res.id)!;
    const R = numParam(p, "resistance");
    const rating = numParam(p, "power");
    const P = res.p;
    const evidence: Evidence[] = [
      { label: `V across ${p.ref} (solved)`, value: si(res.v, "V") },
      { label: `I through ${p.ref} (solved)`, value: si(res.i, "A") },
      { label: "P", value: si(P, "W"), formula: "V·I" },
      { label: "P", value: si(res.i * res.i * R, "W"), formula: "I²·R" },
      { label: "P", value: si((res.v * res.v) / R, "W"), formula: "V²/R" },
      { label: `${p.ref} power rating`, value: si(rating, "W") },
    ];
    const newRating = ratingFor(P);
    const fix =
      newRating !== null
        ? paramChange(c.doc, p.id, "power", newRating, `Use a ${si(newRating, "W")} resistor for ${p.ref}`, `At least 2× the ${si(P, "W")} it dissipates. The circuit's voltages and currents do not change.`)
        : null;
    const r = refs(["ohms-law", "resistor-colour-codes"], ["resistor"]);
    if (P > rating) {
      out.push(
        finding({
          code: "AS-R-POWER",
          severity: "warning",
          certainty: "confirmed",
          title: `${p.ref} dissipates ${si(P, "W")}, above its ${si(rating, "W")} rating`,
          parts: [p.id],
          nets: res.terminals.map((t) => t.net),
          explanation: `From the DC solution, ${p.ref} turns ${si(P, "W")} into heat (${(P / rating).toFixed(2)}× its rating). It would overheat and may burn or drift in value.`,
          evidence,
          suggestion: newRating !== null ? `Use a ${si(newRating, "W")} part (≥ 2× margin), or raise the resistance if the circuit allows.` : "Reduce the voltage across it or raise the resistance: the dissipation is beyond common resistor ratings.",
          ...(fix ? { fix } : {}),
          refs: r,
        }),
      );
    } else if (P > rating / 2) {
      out.push(
        finding({
          code: "AS-R-MARGIN",
          severity: "info",
          certainty: "potential",
          title: `${p.ref} runs at ${((100 * P) / rating).toFixed(0)} % of its power rating`,
          parts: [p.id],
          nets: res.terminals.map((t) => t.net),
          explanation: `${si(P, "W")} is within the ${si(rating, "W")} rating but leaves less than the usual 2× margin; the part will run hot.`,
          evidence,
          suggestion: newRating !== null ? `A ${si(newRating, "W")} part gives a 2× margin.` : "",
          ...(fix ? { fix } : {}),
          refs: r,
        }),
      );
    }
  }
  return out;
}

// ---------- Numerical health of the solve ----------

function convergenceFindings(c: Ctx): Finding[] {
  if (!c.dc.ok) return [];
  const s = c.dc.stats;
  const ev: Evidence[] = [
    { label: "Method", value: s.method },
    { label: "Newton iterations", value: String(s.iterations) },
    { label: "Largest KCL error", value: si(s.kclMax, "A") },
    { label: "Final residual ‖Ax − b‖∞", value: s.residual.toExponential(2) },
  ];
  const out: Finding[] = [];
  if (s.method === "gmin-stepping" || s.method === "source-stepping")
    out.push(
      finding({
        code: "AS-CONV-AID",
        severity: "info",
        certainty: "confirmed",
        title: `The DC solution needed ${s.method}`,
        explanation: "Plain Newton–Raphson did not converge from its starting point; the solver reached a converged answer with a continuation method. The result is still a converged solution, but such circuits are often near a sharp nonlinearity (a junction across a source with little resistance).",
        evidence: ev,
        suggestion: "No action needed if the result is plausible; adding series resistance to junctions usually makes the solve direct.",
        refs: refs(["kirchhoffs-laws"]),
      }),
    );
  if (s.kclMax > 1e-6)
    out.push(
      finding({
        code: "AS-KCL",
        severity: "warning",
        certainty: "confirmed",
        title: "Large KCL error in the DC solution",
        explanation: `The current summed at some node misses zero by ${si(s.kclMax, "A")} when checked with the exact device equations: treat the result with caution.`,
        evidence: ev,
        suggestion: "Check for extreme component values (very small or very large resistances).",
        refs: refs(["kirchhoffs-laws"]),
      }),
    );
  return out;
}

// ---------- Digital-logic validation ----------

function digitalFindings(ctx: AssistContext): Finding[] {
  if (!ctx.digital) return [];
  const v = validateLogic(ctx.digital);
  const byEl = new Map(ctx.digital.elements.map((e) => [e.id, e.ref]));
  const names: Record<string, [string, string]> = {
    "multiple-drivers": ["D-MULTIDRIVE", "More than one output drives one net"],
    "unresolved-input": ["D-FLOATIN", "A gate input is not driven"],
    "invalid-param": ["D-PARAM", "Invalid logic-element parameter"],
    unsupported: ["D-UNSUPPORTED", "Element not supported by the digital simulator"],
    "feedback-loop": ["D-LOOP", "Combinational feedback loop"],
    "bad-wire": ["D-WIRE", "Invalid wire"],
    "duplicate-id": ["D-DUPID", "Duplicate id"],
    empty: ["D-EMPTY", "Empty logic circuit"],
    oscillation: ["D-OSC", "Oscillation"],
  };
  return v.diagnostics.map((d) => {
    const [code, title] = names[d.code] ?? [`D-${d.code.toUpperCase()}`, d.code];
    const els = [...(d.elements ?? [])];
    return finding({
      code,
      severity: d.severity,
      certainty: d.code === "feedback-loop" ? "potential" : "confirmed",
      title,
      parts: els,
      nets: [...(d.nets ?? [])],
      explanation:
        d.code === "unresolved-input"
          ? `${d.message} An undriven CMOS input floats: the simulator shows X (unknown), and a real input may read either level or oscillate.`
          : d.code === "multiple-drivers"
            ? `${d.message} Two push-pull outputs fighting on one net make its level undefined (X) and, in hardware, a short between the supplies when they disagree.`
            : d.message,
      evidence: [{ label: "Digital validator", value: d.code }, ...(els.length ? [{ label: "Elements", value: els.map((e) => byEl.get(e) ?? e).join(", ") }] : [])],
      suggestion: d.code === "unresolved-input" ? "Drive the input from an output or tie it to a constant (0 or 1)." : d.code === "multiple-drivers" ? "Keep one driver per net; combine signals with a gate instead." : "",
      refs: refs(["logic-gates"], ["logic-74hc00"]),
    });
  });
}

// ---------- Logic levels between boards (only where the component data has the numbers) ----------

function paramValue(id: ComponentId, list: "typical" | "recommended" | "absoluteMax", pid: string, field: "min" | "typ" | "max"): number | undefined {
  const def = getComponent(id);
  return def?.[list].find((p) => p.id === pid)?.[field];
}

function logicLevelFindings(c: Ctx): Finding[] {
  const unoIo = paramValue("arduino-uno-r3", "typical", "io-v", "typ");
  const espMax = paramValue("esp32-devkitc-v4", "absoluteMax", "vdd", "max");
  if (unoIo === undefined || espMax === undefined || !(unoIo > espMax)) return [];
  const uno = getComponent("arduino-uno-r3")!;
  const esp = getComponent("esp32-devkitc-v4")!;
  const unoDrives = (pin: string) => {
    const t = uno.terminals.find((x) => x.id === pin);
    return !!t && (t.kind === "bidirectional" || t.kind === "analog" || pin === "5V" || pin === "ICSP_5V" || pin === "IOREF") && pin !== "AREF";
  };
  const espIo = (pin: string) => {
    const t = esp.terminals.find((x) => x.id === pin);
    return !!t && (t.kind === "bidirectional" || t.kind === "input") && t.id.startsWith("GPIO");
  };
  const out: Finding[] = [];
  for (const net of c.nl.nets) {
    const u = net.pins.filter((e) => c.byId.get(e.part)?.kind === "arduino-uno" && unoDrives(e.pin));
    const e = net.pins.filter((x) => c.byId.get(x.part)?.kind === "esp32" && espIo(x.pin));
    if (!u.length || !e.length) continue;
    const parts = [...new Set([...u, ...e].map((x) => x.part))];
    const pinText = [...u, ...e].map((x) => `${refOf(c, x.part)}.${x.pin}`).join(" ↔ ");
    out.push(
      finding({
        code: "AS-LOGIC-LEVEL",
        severity: "warning",
        certainty: "potential",
        title: `5 V Arduino pin wired to a 3.3 V ESP32 GPIO (${pinText})`,
        parts,
        nets: [net.name],
        explanation: `When the Uno drives this net HIGH it is at about ${si(unoIo, "V")} (Uno R3 I/O level in the component data), above the ESP32's ${si(espMax, "V")} absolute-maximum supply; the ESP32 GPIOs are not 5 V tolerant (library caution). Whether the Uno reads a 3.3 V HIGH reliably is not checked: the library has no verified V_IH for the ATmega328P.`,
        evidence: [
          { label: "Arduino Uno R3 I/O logic level (typical)", value: si(unoIo, "V") },
          { label: "ESP32 VDD33 absolute maximum", value: si(espMax, "V") },
          { label: "Net", value: net.name },
        ],
        suggestion: "Use a level shifter, or a resistor divider (e.g. 10 kΩ / 20 kΩ) on Uno → ESP32 signals.",
        refs: refs(["logic-gates"], ["arduino-uno-r3", "esp32-devkitc-v4"]),
      }),
    );
  }
  return out;
}

// ---------- Main ----------

/** Every finding the implemented checks produce for this context, sorted by severity, certainty and id. */
export function diagnose(ctx: AssistContext): Finding[] {
  const doc = ctx.doc;
  const c: Ctx = { doc, nl: buildNetlist(doc), byId: new Map(doc.parts.map((p) => [p.id, p])), dc: dcOf(ctx) };
  const out: Finding[] = [];
  const seen = new Set<string>();
  const add = (f: Finding | null) => {
    if (f && !seen.has(f.id)) {
      seen.add(f.id);
      out.push(f);
    }
  };

  const items: ErcItem[] = erc(doc);
  const solver = c.dc.diagnostics;
  const unsupported = solver.some((d) => d.code === "E-UNSUPPORTED");
  // Superseded by the assistant's own checks on the solved values (they carry the same facts plus evidence).
  const superseded = new Set(c.dc.ok ? ["W-RPOWER", "W-LEDREV", "W-LEDR"] : []);
  for (const d of items) {
    if (LAYOUT_ONLY.has(d.code) || superseded.has(d.code) || (d.code === "I-DESIGN" && unsupported)) continue;
    add(passThrough(c, d, d.certainty === "definite" ? "confirmed" : "potential"));
  }
  for (const d of solver) {
    if (superseded.has(d.code)) continue;
    if (d.code === "W-DMAX" && c.byId.get(d.parts[0])?.kind === "led") continue; // AS-LED-OVERCURRENT covers it
    add(passThrough(c, d, "confirmed"));
  }
  for (const r of [ctx.ac?.result, ctx.tran?.result]) {
    if (!r) continue;
    const failed = "ok" in r ? !r.ok : !r.complete;
    if (failed) for (const d of r.diagnostics) if (d.severity === "error") add(passThrough(c, d, "confirmed"));
  }
  for (const f of [...ledFindings(c), ...resistorFindings(c), ...convergenceFindings(c), ...digitalFindings(ctx), ...logicLevelFindings(c)]) add(f);

  const cert = { confirmed: 0, potential: 1 };
  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || cert[a.certainty] - cert[b.certainty] || natural(a.id, b.id));
}
