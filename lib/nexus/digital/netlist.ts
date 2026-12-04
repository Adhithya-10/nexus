// Netlist derivation and validation for a LogicDoc: nets from wires (union-find over pins), driver rules, floating
// inputs, parameter checks and feedback-loop detection (Tarjan SCC over element → element edges that are not
// broken by a flip-flop's D or CLK input). Pure TypeScript.

import { isLogic } from "./logic.ts";
import { gateInputs, isLogicKind, KIND_NAME, MULTI_INPUT, pinKey, pinsOf, type LogicDoc, type LogicElement, type PinDef, type PinRef } from "./model.ts";

export type DigitalSeverity = "error" | "warning" | "info";

export type DigitalCode =
  | "empty"
  | "duplicate-id"
  | "unsupported"
  | "invalid-param"
  | "bad-wire"
  | "multiple-drivers"
  | "unresolved-input"
  | "feedback-loop"
  | "oscillation";

export type DigitalDiagnostic = {
  readonly code: DigitalCode;
  readonly severity: DigitalSeverity;
  readonly message: string;
  readonly elements?: ReadonlyArray<string>;
  readonly nets?: ReadonlyArray<string>;
};

export type LogicNet = {
  /** Stable id: the driver pin ("U1.Y"), or "net:<first pin>" for an undriven net. */
  readonly id: string;
  /** A readable name: an input's or clock's ref, else the ref of an output element it feeds, else the driver's ref. */
  readonly label: string;
  readonly driver: PinRef | null;
  readonly sinks: ReadonlyArray<PinRef>;
};

export type LogicNetlist = {
  readonly nets: ReadonlyArray<LogicNet>;
  /** pinKey → net id, for every pin of every supported element. */
  readonly netOfPin: ReadonlyMap<string, string>;
  /** Feedback loops not broken by a flip-flop, as element id lists. */
  readonly loops: ReadonlyArray<ReadonlyArray<string>>;
  /** True when the circuit has state: a flip-flop, a clock or a feedback loop. */
  readonly sequential: boolean;
};

export type ValidationResult = {
  readonly ok: boolean;
  readonly diagnostics: ReadonlyArray<DigitalDiagnostic>;
  readonly netlist: LogicNetlist;
};

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function paramErrors(el: LogicElement): string[] {
  const p = el.params ?? {};
  const out: string[] = [];
  if (MULTI_INPUT.includes(el.kind as never) && Number.isNaN(gateInputs(el))) out.push("inputs must be 2, 3 or 4");
  if (p.delay !== undefined && !(isInt(p.delay) && p.delay >= 1)) out.push("delay must be a whole number of ticks ≥ 1");
  if (el.kind === "input" && p.value !== undefined && !isLogic(p.value)) out.push("value must be 0, 1, X or Z");
  if (p.init !== undefined && (!isLogic(p.init) || p.init === "Z")) out.push("init must be 0, 1 or X");
  if (el.kind === "clock") {
    if (!(isInt(p.period) && p.period >= 2)) out.push("period must be a whole number of ticks ≥ 2");
    if (p.phase !== undefined && !isInt(p.phase)) out.push("phase must be a whole number of ticks");
    if (p.duty !== undefined && !(typeof p.duty === "number" && p.duty > 0 && p.duty < 1)) out.push("duty must be between 0 and 1");
  }
  return out;
}

/** Validates a document and derives its nets. `ok` is false when any error is present; the simulator refuses then. */
export function validateLogic(doc: LogicDoc): ValidationResult {
  const diags: DigitalDiagnostic[] = [];
  const els = doc.elements;
  if (els.length === 0) diags.push({ code: "empty", severity: "warning", message: "The circuit has no elements." });

  const byId = new Map<string, LogicElement>();
  for (const el of els) {
    if (byId.has(el.id)) diags.push({ code: "duplicate-id", severity: "error", message: `Two elements share the id "${el.id}".`, elements: [el.id] });
    else byId.set(el.id, el);
    if (!isLogicKind(el.kind)) {
      diags.push({ code: "unsupported", severity: "error", message: `${el.ref}: element kind "${el.kind}" is not supported by the digital simulator.`, elements: [el.id] });
      continue;
    }
    const pe = paramErrors(el);
    if (pe.length) diags.push({ code: "invalid-param", severity: "error", message: `${el.ref} (${KIND_NAME[el.kind]}): ${pe.join("; ")}.`, elements: [el.id] });
  }

  // ---- union-find over pins ----
  const pinList: { ref: PinRef; def: PinDef; elIndex: number }[] = [];
  const pinIdx = new Map<string, number>();
  els.forEach((el, elIndex) => {
    if (!isLogicKind(el.kind) || byId.get(el.id) !== el) return;
    for (const def of pinsOf(el)) {
      const ref = { el: el.id, pin: def.id };
      pinIdx.set(pinKey(ref), pinList.length);
      pinList.push({ ref, def, elIndex });
    }
  });
  const parent = pinList.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  const wireIds = new Set<string>();
  for (const w of doc.wires) {
    if (wireIds.has(w.id)) diags.push({ code: "duplicate-id", severity: "error", message: `Two wires share the id "${w.id}".` });
    wireIds.add(w.id);
    const ends = [w.a, w.b].map((p) => {
      const el = byId.get(p.el);
      if (!el) return { err: `wire ${w.id} refers to a missing element "${p.el}"` };
      if (!isLogicKind(el.kind)) return { err: null }; // already reported as unsupported
      const i = pinIdx.get(pinKey(p));
      return i === undefined ? { err: `wire ${w.id}: ${el.ref} has no pin "${p.pin}"` } : { i };
    });
    const bad = ends.filter((e) => "err" in e);
    for (const e of bad) if ("err" in e && e.err) diags.push({ code: "bad-wire", severity: "error", message: `${e.err[0].toUpperCase()}${e.err.slice(1)}.`, elements: [w.a.el, w.b.el].filter((id) => byId.has(id)) });
    if (bad.length) continue;
    const [a, b] = ends as { i: number }[];
    union(a.i, b.i);
  }

  // ---- nets ----
  const groups = new Map<number, number[]>();
  pinList.forEach((_, i) => {
    const r = find(i);
    const g = groups.get(r);
    if (g) g.push(i);
    else groups.set(r, [i]);
  });
  const nets: LogicNet[] = [];
  const netOfPin = new Map<string, string>();
  const elOf = (id: string) => byId.get(id) as LogicElement;
  const multiOut = (el: LogicElement) => pinsOf(el).filter((p) => p.dir === "out").length > 1;
  for (const members of [...groups.values()].sort((x, y) => x[0] - y[0])) {
    const drivers = members.filter((i) => pinList[i].def.dir === "out").map((i) => pinList[i].ref);
    const sinks = members.filter((i) => pinList[i].def.dir === "in").map((i) => pinList[i].ref);
    if (drivers.length > 1) {
      diags.push({
        code: "multiple-drivers",
        severity: "error",
        message: `Multiple drivers on one net: ${drivers.map((d) => `${elOf(d.el).ref}.${d.pin}`).join(", ")}. Each net may have one output driving it.`,
        elements: drivers.map((d) => d.el),
        nets: drivers.map(pinKey),
      });
    }
    const driver = drivers[0] ?? null;
    const id = driver ? pinKey(driver) : `net:${pinKey(pinList[members[0]].ref)}`;
    let label: string;
    if (driver) {
      const del = elOf(driver.el);
      const outSink = sinks.map((s) => elOf(s.el)).find((e) => e.kind === "output");
      label = del.kind === "input" || del.kind === "clock" || !outSink ? (multiOut(del) ? `${del.ref}.${driver.pin}` : del.ref) : outSink.ref;
    } else {
      const s = sinks[0];
      label = s ? `${elOf(s.el).ref}.${s.pin}` : id;
    }
    nets.push({ id, label, driver, sinks });
    for (const i of members) netOfPin.set(pinKey(pinList[i].ref), id);
    if (!driver && sinks.length) {
      diags.push({
        code: "unresolved-input",
        severity: "warning",
        message: `Unresolved input: ${sinks.map((s) => `${elOf(s.el).ref}.${s.pin}`).join(", ")} ${sinks.length > 1 ? "have" : "has"} no driver, so the net is Z and reads as X.`,
        elements: sinks.map((s) => s.el),
        nets: [id],
      });
    }
  }

  // ---- feedback loops (Tarjan SCC) ----
  const supported = els.map((el) => isLogicKind(el.kind) && byId.get(el.id) === el);
  const netSinks = new Map<string, PinRef[]>();
  for (const n of nets) netSinks.set(n.id, [...n.sinks]);
  const indexOf = new Map(els.map((el, i) => [el.id, i] as const));
  const adj: number[][] = els.map(() => []);
  els.forEach((el, u) => {
    if (!supported[u]) return;
    const outs = new Set<number>();
    for (const def of pinsOf(el)) {
      if (def.dir !== "out") continue;
      const net = netOfPin.get(pinKey({ el: el.id, pin: def.id }));
      for (const s of netSinks.get(net ?? "") ?? []) {
        const v = indexOf.get(s.el) as number;
        if (els[v].kind === "dff" && (s.pin === "D" || s.pin === "CLK")) continue; // edge-sampled: breaks the loop
        outs.add(v);
      }
    }
    adj[u] = [...outs].sort((a, b) => a - b);
  });
  const loops: string[][] = [];
  {
    let counter = 0;
    const idx = new Array<number>(els.length).fill(-1);
    const low = new Array<number>(els.length).fill(0);
    const onStack = new Array<boolean>(els.length).fill(false);
    const stack: number[] = [];
    const strong = (v: number) => {
      idx[v] = low[v] = counter++;
      stack.push(v);
      onStack[v] = true;
      for (const w of adj[v]) {
        if (idx[w] < 0) {
          strong(w);
          low[v] = Math.min(low[v], low[w]);
        } else if (onStack[w]) low[v] = Math.min(low[v], idx[w]);
      }
      if (low[v] === idx[v]) {
        const comp: number[] = [];
        let w: number;
        do {
          w = stack.pop() as number;
          onStack[w] = false;
          comp.push(w);
        } while (w !== v);
        if (comp.length > 1 || adj[v].includes(v)) loops.push(comp.sort((a, b) => a - b).map((i) => els[i].id));
      }
    };
    for (let v = 0; v < els.length; v++) if (supported[v] && idx[v] < 0) strong(v);
    loops.sort((a, b) => (indexOf.get(a[0]) as number) - (indexOf.get(b[0]) as number));
  }
  for (const loop of loops) {
    diags.push({
      code: "feedback-loop",
      severity: "info",
      message: `Feedback loop not broken by a flip-flop: ${loop.map((id) => elOf(id).ref).join(" → ")}. It is simulated event by event (a latch holds state); if it never settles, an oscillation is reported.`,
      elements: loop,
    });
  }

  const sequential = loops.length > 0 || els.some((e) => e.kind === "dff" || e.kind === "clock");
  return {
    ok: !diags.some((d) => d.severity === "error"),
    diagnostics: diags,
    netlist: { nets, netOfPin, loops, sequential },
  };
}
