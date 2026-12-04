// Event-driven, deterministic digital logic simulation over discrete integer time ticks. Pure TypeScript.
//
// Timing model
// - Every gate and flip-flop has an integer propagation delay ≥ 1 tick (params.delay, default 1). Sources (inputs,
//   constants, clocks) change with zero delay at the tick they are set or scheduled.
// - Events (net, value, tick) sit in a priority queue ordered by tick, then by insertion order, so the same document
//   and the same input sequence always produce the same history. Delays are transport delays; an event is only
//   scheduled when the value differs from the last one scheduled for that net.
// - All events of one tick are applied together, then every element that reads a changed net is evaluated in
//   document order. A DFF detects a rising CLK edge (0 → 1) inside that batch and samples D as it was before the
//   batch (the pre-edge value), so a change of D on the edge tick is not captured.
// - Clocks are sources whose next transition is always queued. settle() runs until no non-clock event is pending;
//   step(n) / run(t) advance time whether or not anything is pending.
//
// Feedback loops are allowed (an SR latch from NANDs is a loop). Because every delay is ≥ 1 tick, each tick holds a
// finite number of events; a loop that never settles (a ring of NOTs) is caught by settle()'s event cap and reported
// as an "oscillation" diagnostic naming the nets still changing. Nothing is invented: unknown states stay X.

import { evalGate, lnot, read, type GateKind, type Logic } from "./logic.ts";
import { pinKey, type LogicDoc, type LogicElement } from "./model.ts";
import { validateLogic, type DigitalDiagnostic, type LogicNet, type LogicNetlist } from "./netlist.ts";

export class DigitalError extends Error {
  readonly diagnostics: ReadonlyArray<DigitalDiagnostic>;
  constructor(message: string, diagnostics: ReadonlyArray<DigitalDiagnostic>) {
    super(message);
    this.name = "DigitalError";
    this.diagnostics = diagnostics;
  }
}

export type Change = { readonly t: number; readonly v: Logic };

export type SettleResult = {
  readonly settled: boolean;
  /** The tick reached. */
  readonly tick: number;
  /** Events processed during this call. */
  readonly events: number;
};

export type SimOptions = {
  /** settle()'s default event cap (default 10 000). */
  readonly maxEvents?: number;
  /** Changes kept per net for history(); older ones are dropped (default 20 000). */
  readonly historyLimit?: number;
};

export type DigitalSim = {
  readonly doc: LogicDoc;
  readonly netlist: LogicNetlist;
  /** Validation diagnostics plus runtime ones (oscillation). */
  diagnostics(): ReadonlyArray<DigitalDiagnostic>;
  /** The current tick: every event at or before it has been applied. */
  now(): number;
  /** Sets an input element's value at the current tick (applied by the next step/settle). */
  setInput(id: string, v: Logic): void;
  /** An input element's current setting. */
  inputValue(id: string): Logic | undefined;
  /** Advances time by `ticks` (default 1; 0 applies pending events at the current tick). */
  step(ticks?: number): void;
  /** Advances time to `untilTick`. */
  run(untilTick: number): void;
  /** Runs until no non-clock event is pending, or until the event cap (then reports an oscillation). */
  settle(maxEvents?: number): SettleResult;
  /** A net's value, by net id, pin key ("U1.Y") or element id (an output's input; otherwise its first output). */
  probe(target: string): Logic | undefined;
  /** The net a probe target resolves to. */
  netOf(target: string): LogicNet | undefined;
  /** A flip-flop's stored state. */
  state(id: string): Logic | undefined;
  /** Every net's value change list, starting with its value at t = 0. */
  history(): Readonly<Record<string, ReadonlyArray<Change>>>;
  /** One net's change list. */
  trace(target: string): ReadonlyArray<Change>;
  /** Number of pending non-clock events. */
  pending(): number;
};

type Ev = { t: number; seq: number; net: number; v: Logic; clock: number };

/** Binary min-heap on (t, seq). */
class Queue {
  private a: Ev[] = [];
  get size() {
    return this.a.length;
  }
  peek(): Ev | undefined {
    return this.a[0];
  }
  private less(i: number, j: number) {
    const x = this.a[i];
    const y = this.a[j];
    return x.t < y.t || (x.t === y.t && x.seq < y.seq);
  }
  push(e: Ev) {
    const a = this.a;
    a.push(e);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop(): Ev | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop() as Ev;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(l, m)) m = l;
        if (r < a.length && this.less(r, m)) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

type Compiled = {
  readonly el: LogicElement;
  readonly ins: Readonly<Record<string, number>>;
  readonly inList: ReadonlyArray<number>;
  readonly outs: Readonly<Record<string, number>>;
  readonly delay: number;
};

/** A clock's level at tick t: HIGH for `high` ticks starting at each rising edge (t ≡ phase mod period). */
export function clockLevel(params: { period?: number; phase?: number; duty?: number } | undefined, t: number): 0 | 1 {
  const period = params?.period ?? 2;
  const high = Math.min(period - 1, Math.max(1, Math.round(period * (params?.duty ?? 0.5))));
  const k = (((t - (params?.phase ?? 0)) % period) + period) % period;
  return k < high ? 1 : 0;
}

function nextClockTransition(params: LogicElement["params"], t: number): number {
  const v = clockLevel(params, t);
  let u = t + 1;
  while (clockLevel(params, u) === v) u++;
  return u;
}

/** Builds a simulator. Throws DigitalError when the document has errors (see validateLogic). */
export function createSim(doc: LogicDoc, opts: SimOptions = {}): DigitalSim {
  const val = validateLogic(doc);
  if (!val.ok) {
    const errs = val.diagnostics.filter((d) => d.severity === "error");
    throw new DigitalError(`The circuit cannot be simulated: ${errs.map((d) => d.message).join(" ")}`, val.diagnostics);
  }
  const { netlist } = val;
  const maxEventsDefault = opts.maxEvents ?? 10_000;
  const histLimit = opts.historyLimit ?? 20_000;

  const netIdx = new Map<string, number>();
  netlist.nets.forEach((n, i) => netIdx.set(n.id, i));
  const nNets = netlist.nets.length;
  const netAt = (el: string, pin: string) => netIdx.get(netlist.netOfPin.get(pinKey({ el, pin })) as string) as number;

  const comp: Compiled[] = doc.elements.map((el) => {
    const ins: Record<string, number> = {};
    const outs: Record<string, number> = {};
    const inList: number[] = [];
    for (const n of ["A", "B", "C", "D", "CLK", "CLR", "PRE"]) {
      const k = netlist.netOfPin.get(pinKey({ el: el.id, pin: n }));
      if (k !== undefined) {
        ins[n] = netIdx.get(k) as number;
        if (n !== "CLK" && n !== "CLR" && n !== "PRE") inList.push(ins[n]);
      }
    }
    for (const n of ["Y", "Q", "QN"]) {
      const k = netlist.netOfPin.get(pinKey({ el: el.id, pin: n }));
      if (k !== undefined) outs[n] = netIdx.get(k) as number;
    }
    // A DFF's D shares the "D" name with a 4-input gate's fourth input; for a DFF inList is [D].
    return { el, ins, outs, inList: el.kind === "dff" ? [ins.D] : inList, delay: el.params?.delay ?? 1 };
  });
  const elIndex = new Map(doc.elements.map((e, i) => [e.id, i] as const));

  const fanout: number[][] = Array.from({ length: nNets }, () => []);
  comp.forEach((c, i) => {
    for (const n of Object.values(c.ins)) if (!fanout[n].includes(i)) fanout[n].push(i);
  });
  for (const f of fanout) f.sort((a, b) => a - b);

  const cur: Logic[] = netlist.nets.map((n) => (n.driver ? "X" : "Z"));
  const projected: Logic[] = [...cur];
  const inputs = new Map<string, Logic>();
  const ffState: Logic[] = comp.map((c) => (c.el.kind === "dff" ? (c.el.params?.init ?? "X") : "X"));
  const holdsInit = comp.map((c) => c.el.kind !== "dff" && c.outs.Y !== undefined && c.el.params?.init !== undefined);
  comp.forEach((c, i) => {
    if (holdsInit[i]) cur[c.outs.Y] = projected[c.outs.Y] = c.el.params?.init as Logic;
    if (c.el.kind !== "dff") return;
    const q = ffState[i];
    if (c.outs.Q !== undefined) cur[c.outs.Q] = projected[c.outs.Q] = q;
    if (c.outs.QN !== undefined) cur[c.outs.QN] = projected[c.outs.QN] = lnot(q);
  });
  const hist: Change[][] = cur.map((v) => [{ t: 0, v }]);

  const q = new Queue();
  let seq = 0;
  let gatePending = 0;
  let now = 0;
  let runtime: DigitalDiagnostic[] = [];

  const schedule = (t: number, net: number, v: Logic, clock = -1) => {
    if (clock < 0) {
      if (v === projected[net]) return;
      projected[net] = v;
      gatePending++;
    }
    q.push({ t, seq: seq++, net, v, clock });
  };

  const record = (net: number, t: number, v: Logic) => {
    const h = hist[net];
    const last = h[h.length - 1];
    if (last.t === t) {
      // several changes in one tick (delta steps): keep the value the tick ends with
      if (h.length === 1) h[0] = { t, v };
      else {
        h.pop();
        if (h[h.length - 1].v !== v) h.push({ t, v });
      }
    } else h.push({ t, v });
    if (h.length > histLimit) h.splice(0, h.length - histLimit);
  };

  const evaluate = (i: number, t: number, prev: Map<number, Logic>, init: boolean) => {
    const c = comp[i];
    const k = c.el.kind;
    if (k === "dff") {
      const s = ffState[i];
      let next: Logic = s;
      const clr = c.ins.CLR !== undefined ? read(cur[c.ins.CLR]) : 0;
      const pre = c.ins.PRE !== undefined ? read(cur[c.ins.PRE]) : 0;
      if (clr === 1 && pre === 1) next = "X";
      else if (clr === 1) next = 0;
      else if (pre === 1) next = 1;
      else if (clr === "X" && s !== 0) next = "X";
      else if (pre === "X" && s !== 1) next = "X";
      else if (!init && clr === 0 && pre === 0) {
        const clkNet = c.ins.CLK;
        const cc = cur[clkNet];
        const pc = prev.has(clkNet) ? (prev.get(clkNet) as Logic) : cc;
        const d = read(prev.has(c.ins.D) ? (prev.get(c.ins.D) as Logic) : cur[c.ins.D]);
        const rp = read(pc);
        const rc = read(cc);
        if (rp === 0 && rc === 1) next = d;
        else if (rp !== rc && rp !== 1 && rc !== 0 && d !== s) next = "X"; // 0→X or X→1: maybe an edge
      }
      ffState[i] = next;
      if (c.outs.Q !== undefined) schedule(t + c.delay, c.outs.Q, next);
      if (c.outs.QN !== undefined) schedule(t + c.delay, c.outs.QN, lnot(next));
      return;
    }
    if (k === "output" || k === "input" || k === "const0" || k === "const1" || k === "clock") return;
    const out = evalGate(k as GateKind, c.inList.map((n) => cur[n]));
    schedule(t + c.delay, c.outs.Y, out);
  };

  /** Applies every event at tick t, then evaluates the affected elements. Returns the events applied. */
  const batch = (t: number, changed?: Map<number, number>, initAll = false): number => {
    const prev = new Map<number, Logic>();
    const dirty = new Set<number>();
    let n = 0;
    while (q.size && (q.peek() as Ev).t === t) {
      const e = q.pop() as Ev;
      n++;
      if (e.clock >= 0) {
        const p = comp[e.clock].el.params;
        const nt = nextClockTransition(p, t);
        q.push({ t: nt, seq: seq++, net: e.net, v: clockLevel(p, nt), clock: e.clock });
      } else gatePending--;
      if (e.v === cur[e.net]) continue;
      if (!prev.has(e.net)) prev.set(e.net, cur[e.net]);
      cur[e.net] = e.v;
      if (e.clock >= 0) projected[e.net] = e.v;
      record(e.net, t, e.v);
      if (changed) changed.set(e.net, (changed.get(e.net) ?? 0) + 1);
      for (const i of fanout[e.net]) dirty.add(i);
    }
    // At t = 0 every element is evaluated once, except gates holding an initial condition (until an input changes).
    const order = initAll ? comp.map((_, i) => i).filter((i) => !holdsInit[i] || dirty.has(i)) : [...dirty].sort((a, b) => a - b);
    for (const i of order) evaluate(i, t, prev, initAll);
    return n;
  };

  // ---- t = 0: sources, then every element once ----
  comp.forEach((c, i) => {
    const k = c.el.kind;
    if (k === "input") {
      const v = c.el.params?.value ?? 0;
      inputs.set(c.el.id, v);
      schedule(0, c.outs.Y, v);
    } else if (k === "const0") schedule(0, c.outs.Y, 0);
    else if (k === "const1") schedule(0, c.outs.Y, 1);
    else if (k === "clock") q.push({ t: 0, seq: seq++, net: c.outs.Y, v: clockLevel(c.el.params, 0), clock: i });
  });
  batch(0, undefined, true);

  const resolve = (target: string): number | undefined => {
    const direct = netIdx.get(target);
    if (direct !== undefined) return direct;
    const viaPin = netlist.netOfPin.get(target);
    if (viaPin !== undefined) return netIdx.get(viaPin);
    const i = elIndex.get(target);
    if (i === undefined) return undefined;
    const c = comp[i];
    if (c.el.kind === "output") return c.ins.A;
    return c.outs.Y ?? c.outs.Q;
  };

  const advance = (target: number) => {
    while (q.size && (q.peek() as Ev).t <= target) batch((q.peek() as Ev).t);
    now = Math.max(now, target);
  };

  const sim: DigitalSim = {
    doc,
    netlist,
    diagnostics: () => [...val.diagnostics, ...runtime],
    now: () => now,
    setInput(id, v) {
      const i = elIndex.get(id);
      if (i === undefined || comp[i].el.kind !== "input") throw new DigitalError(`"${id}" is not an input element.`, []);
      inputs.set(id, v);
      schedule(now, comp[i].outs.Y, v);
    },
    inputValue: (id) => inputs.get(id),
    step(ticks = 1) {
      if (!(Number.isInteger(ticks) && ticks >= 0)) throw new RangeError("step() takes a whole number of ticks ≥ 0.");
      advance(now + ticks);
    },
    run(untilTick) {
      if (!(Number.isInteger(untilTick) && untilTick >= now)) throw new RangeError(`run() needs a whole tick ≥ the current tick (${now}).`);
      advance(untilTick);
    },
    settle(maxEvents = maxEventsDefault) {
      let events = 0;
      const late = new Map<number, number>();
      while (gatePending > 0) {
        const t = (q.peek() as Ev).t;
        events += batch(t, events > maxEvents / 2 ? late : undefined);
        now = Math.max(now, t);
        if (events > maxEvents) {
          const nets = [...late.keys()].sort((a, b) => a - b).map((n) => netlist.nets[n]);
          const hasClock = doc.elements.some((e) => e.kind === "clock");
          const loopy = netlist.loops.length > 0;
          runtime = runtime.filter((d) => d.code !== "oscillation");
          runtime.push({
            code: "oscillation",
            severity: "error",
            message: `Did not settle within ${maxEvents.toLocaleString("en-US")} events (tick ${now}): ${nets.map((n) => n.label).join(", ")} kept changing. ${
              loopy ? "A feedback loop is oscillating; its values are not a stable logic state." : hasClock ? "The clock keeps the circuit busy; use Step or Run to advance time instead." : ""
            }`.trim(),
            nets: nets.map((n) => n.id),
            elements: netlist.loops.flat(),
          });
          return { settled: false, tick: now, events };
        }
      }
      runtime = runtime.filter((d) => d.code !== "oscillation");
      return { settled: true, tick: now, events };
    },
    probe(target) {
      const n = resolve(target);
      return n === undefined ? undefined : cur[n];
    },
    netOf(target) {
      const n = resolve(target);
      return n === undefined ? undefined : netlist.nets[n];
    },
    state(id) {
      const i = elIndex.get(id);
      return i !== undefined && comp[i].el.kind === "dff" ? ffState[i] : undefined;
    },
    history() {
      const out: Record<string, ReadonlyArray<Change>> = {};
      netlist.nets.forEach((n, i) => (out[n.id] = [...hist[i]]));
      return out;
    },
    trace(target) {
      const n = resolve(target);
      return n === undefined ? [] : [...hist[n]];
    },
    pending: () => gatePending,
  };
  return sim;
}

/** The value of a change list at tick t (undefined before its first entry). */
export function valueAt(changes: ReadonlyArray<Change>, t: number): Logic | undefined {
  let lo = 0;
  let hi = changes.length - 1;
  let ans: Logic | undefined;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (changes[m].t <= t) {
      ans = changes[m].v;
      lo = m + 1;
    } else hi = m - 1;
  }
  return ans;
}

// ---------- Truth tables ----------

export type LogicTruthTable = {
  readonly inputs: ReadonlyArray<string>;
  readonly outputs: ReadonlyArray<string>;
  /** Rows in binary counting order; inputs[0] is the most significant bit. */
  readonly rows: ReadonlyArray<{ readonly in: ReadonlyArray<0 | 1>; readonly out: ReadonlyArray<Logic> }>;
};

export const TRUTH_TABLE_MAX_INPUTS = 10;

/**
 * Enumerates every input combination of a combinational circuit by simulating it to rest. Refuses (DigitalError)
 * when the circuit has errors, has state (flip-flop, clock or feedback loop), or has more than 10 inputs.
 */
export function truthTable(doc: LogicDoc, inputs: ReadonlyArray<string>, outputs: ReadonlyArray<string>): LogicTruthTable {
  const val = validateLogic(doc);
  if (!val.ok) throw new DigitalError("The circuit has errors.", val.diagnostics);
  if (val.netlist.sequential) throw new DigitalError("A truth table needs a combinational circuit; this one has state (a flip-flop, a clock or a feedback loop).", val.diagnostics);
  if (inputs.length > TRUTH_TABLE_MAX_INPUTS) throw new DigitalError(`At most ${TRUTH_TABLE_MAX_INPUTS} inputs (2^${TRUTH_TABLE_MAX_INPUTS} rows).`, []);
  for (const id of inputs) if (!doc.elements.some((e) => e.id === id && e.kind === "input")) throw new DigitalError(`"${id}" is not an input element.`, []);
  const rows: { in: (0 | 1)[]; out: Logic[] }[] = [];
  const n = inputs.length;
  for (let m = 0; m < 1 << n; m++) {
    const bits = inputs.map((_, i) => ((m >> (n - 1 - i)) & 1) as 0 | 1);
    const sim = createSim(doc);
    inputs.forEach((id, i) => sim.setInput(id, bits[i]));
    const r = sim.settle();
    if (!r.settled) throw new DigitalError("The circuit did not settle.", sim.diagnostics());
    const out = outputs.map((o) => {
      const v = sim.probe(o);
      if (v === undefined) throw new DigitalError(`"${o}" is not a net or element.`, []);
      return v;
    });
    rows.push({ in: bits, out });
  }
  return { inputs: [...inputs], outputs: [...outputs], rows };
}
