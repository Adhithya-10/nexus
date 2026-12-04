// ask(question, ctx, level, focus): answers a fixed set of question types about THIS circuit from its simulation
// results. A deterministic keyword/regex classifier picks the intent; each intent's handler computes the answer from
// the DC/AC/transient results (re-solving where the question needs it: "what if I change R1" really re-simulates with
// R1 × 0.5 and × 2). The level changes wording and depth only, never a number. Questions the classifier does not
// recognise get supported: false and the list of what the engine can answer. Not a language model.

import { setParam } from "../circuit/edit.ts";
import type { CircuitDoc, Part } from "../circuit/model.ts";
import { buildNetlist, type Netlist } from "../circuit/nets.ts";
import { bjtModelOf, numParam } from "../circuit/parts.ts";
import { bode, findCrossing, findCrossings, findPeak, solveAc, type AcConfig, type AcResult } from "../sim/ac.ts";
import { solveDc, type DcResult, type PartResult } from "../sim/dc.ts";
import { measureTrace } from "../sim/measure.ts";
import type { TranConfig, Waveform } from "../sim/transient.ts";
import { diagnose } from "./diagnose.ts";
import type { Answer, AnswerStep, AssistContext, Finding, Intent, Level, Refs } from "./types.ts";
import { componentsOf, dcOf, mergeRefs, natural, num, pct, refs, say, si } from "./util.ts";

export type Focus = { readonly part?: string; readonly net?: string };

// ---------- Intent classification ----------

const RULES: ReadonlyArray<readonly [Intent, RegExp]> = [
  ["simulation-fails", /\b(simulat\w*|solver?|solve|analysis)\b.*\b(fail\w*|errors?|won'?t|not|doesn'?t|can'?t|cannot|refus\w*|broken|stuck|converg\w*)\b|\bwhy\b.*\b(fail\w*|errors?)\b|\bno (result|solution)\b|\b(converg\w*)\b/],
  ["led-not-on", /\b(leds?|d\d+)\b.*\b(not|n'?t|never|no|dark|off|dim|won'?t|dead)\b|\b(not|never|won'?t|doesn'?t|isn'?t|can'?t|didn'?t)\b.*\b(leds?|d\d+)\b.*\b(light\w*|glow\w*|on|work\w*)\b|\b(not|n'?t|never)\b.*\b(light\w*|glow\w*|turn\w* on|on)\b.*\bleds?\b/],
  ["resistor-change", /\b(change|changing|increase|decrease|double|doubling|halve|halving|raise|lower|bigger|smaller|larger|vary|varying|what if|effect|sweep)\b.*\b(r\d+|rv\d+|resistors?|resistance)\b|\b(r\d+|rv\d+|resistors?)\b.*\b(change\w*|increas\w*|decreas\w*|double\w*|halv\w*|bigger|smaller|larger)\b/],
  ["frequency-response", /\b(frequenc\w*|cut-?off|corner|bode|-?3 ?db|filters?|filtering|resonan\w*|bandwidth|roll-?off|[kmg]?hz|ac response|gain)\b/],
  ["power-dissipation", /\b(power|dissipat\w*|hot|heat\w*|overheat\w*|burn\w*|watts?|smok\w*|warm)\b/],
  ["transistor-state", /\b(saturat\w*|transistors?|bjt|mosfet|fet|q\d+|forward[- ]active|triode|operating region|cut ?off region|bias\w*)\b/],
  ["waveform", /\b(waveforms?|traces?|scope|transient|wave|signal|plot)\b/],
  ["node-voltage", /\bvoltages?\b|\bv\(|\bpotential (at|of|on)\b|\bhow many volts\b|\bvolts\b/],
];

/** The intent a question maps to (first rule that matches), or "unsupported". */
export function classify(question: string): Intent {
  const q = question.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  for (const [intent, re] of RULES) if (re.test(q)) return intent;
  return "unsupported";
}

export const SUPPORTED_QUESTIONS: ReadonlyArray<string> = [
  "Why is my LED not turning on?",
  "Why does the simulation fail?",
  "What is the voltage at VOUT?",
  "Why is Q1 saturated? (any transistor's operating region)",
  "What sets the frequency response / cut-off? (RC, RL, RLC)",
  "What happens if I change R1? (re-simulated at ×0.5 and ×2)",
  "Which part dissipates too much power?",
  "What does this waveform represent? (from a transient result)",
];

/**
 * The questions worth offering for THIS circuit, worded with its own part and net names: only those whose intent has
 * something to work on (an LED for "not turning on", a transistor for its region, a C or L for frequency response…).
 * Every returned question classifies to its intended intent. Empty for an empty circuit.
 */
export function suggestQuestions(doc: CircuitDoc, opts: { readonly dcFailed?: boolean; readonly hasTran?: boolean } = {}): string[] {
  const parts = [...doc.parts].sort((a, b) => natural(a.ref, b.ref));
  if (!parts.some((p) => p.kind !== "ground" && p.kind !== "label")) return [];
  const first = (...kinds: string[]) => parts.find((p) => kinds.includes(p.kind));
  const out: string[] = [];
  if (opts.dcFailed) out.push("Why does the simulation fail?");
  const led = first("led");
  if (led) out.push(`Why is ${led.ref} not turning on?`);
  const q = first("npn", "pnp", "nmos", "pmos");
  if (q) out.push(`What operating region is ${q.ref} in?`);
  const nets = buildNetlist(doc).nets;
  const net = nets.find((n) => !n.ground && n.labels.length > 0) ?? nets.find((n) => !n.ground);
  if (net) out.push(`What is the voltage at ${net.name}?`);
  if (first("capacitor", "inductor")) out.push("What sets the frequency response / cut-off?");
  const r = first("resistor", "pot");
  if (r) out.push(`What happens if I change ${r.ref}?`);
  out.push("Which part dissipates the most power?");
  if (opts.hasTran) out.push("What does this waveform represent?");
  return out;
}

// ---------- Shared pieces ----------

type H = {
  readonly ctx: AssistContext;
  readonly level: Level;
  readonly focus: Focus;
  readonly q: string;
  readonly nl: Netlist;
  readonly byId: ReadonlyMap<string, Part>;
  readonly byRef: ReadonlyMap<string, Part>;
  readonly dc: DcResult;
};

type Body = Omit<Answer, "intent" | "supported">;

const W = (h: H, beginner: string, intermediate: string, professional: string) => say(h.level, { beginner, intermediate, professional });

/** Parts named in the question (R1, Q1, D2… case-insensitive) that exist in the circuit. */
function partsInQuestion(h: H): Part[] {
  const out: Part[] = [];
  for (const m of h.q.matchAll(/\b([A-Za-z]{1,3}\d+)\b/g)) {
    const p = h.byRef.get(m[1].toUpperCase());
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

const focusPart = (h: H): Part | undefined => (h.focus.part ? (h.byId.get(h.focus.part) ?? h.byRef.get(h.focus.part.toUpperCase())) : undefined);

const findingsFor = (fs: ReadonlyArray<Finding>, ids: ReadonlyArray<string>) => fs.filter((f) => f.parts.some((p) => ids.includes(p)));

function dcUnavailable(h: H, what: string): Body {
  const fs = diagnose(h.ctx).filter((f) => f.severity === "error");
  return {
    summary: `${what} needs the DC solution, and the circuit does not solve: ${fs.map((f) => f.title).join("; ") || "the solver refused it"}.`,
    steps: fs.map((f) => ({ text: `${f.title}. ${f.suggestion}`.trim() })),
    highlights: { parts: [...new Set(fs.flatMap((f) => f.parts))], nets: [...new Set(fs.flatMap((f) => f.nets))] },
    findings: fs,
    refs: mergeRefs(...fs.map((f) => f.refs)),
  };
}

const partRes = (dc: DcResult, id: string): PartResult | undefined => (dc.ok ? dc.parts.find((p) => p.id === id) : undefined);

// ---------- LED not on ----------

function ledNotOn(h: H): Body {
  const fp = focusPart(h);
  const named = partsInQuestion(h).filter((p) => p.kind === "led");
  const leds = fp?.kind === "led" ? [fp] : named.length ? named : h.ctx.doc.parts.filter((p) => p.kind === "led").sort((a, b) => natural(a.ref, b.ref));
  if (!leds.length) return { summary: "There is no LED in this circuit.", steps: [], highlights: { parts: [], nets: [] }, refs: refs(["diodes-leds"], ["led"]) };
  if (!h.dc.ok) return dcUnavailable(h, "Explaining the LED");
  const all = diagnose(h.ctx);
  const steps: AnswerStep[] = [];
  const summaries: string[] = [];
  const fsOut: Finding[] = [];
  for (const led of leds) {
    const r = partRes(h.dc, led.id)!;
    const fs = findingsFor(all, [led.id]).filter((f) => f.code.startsWith("AS-"));
    fsOut.push(...fs);
    const I = r.i ?? 0;
    const V = r.v ?? 0;
    steps.push({ text: W(h, `${led.ref}: the voltage from its + leg (anode) to its − leg (cathode).`, `${led.ref} anode–cathode voltage (DC solution).`, `${led.ref} V_AK.`), equation: "V_AK = V_A − V_K", value: si(V, "V") });
    steps.push({ text: W(h, `${led.ref}: the current through it. About 5–20 mA makes an indicator LED glow.`, `${led.ref} forward current (DC solution); typical indicator range 5–20 mA.`, `${led.ref} I_D.`), equation: "I_D", value: si(I, "A") });
    const code = fs[0]?.code;
    if (code === "AS-REVERSED") {
      summaries.push(
        W(
          h,
          `${led.ref} is in backwards: its − leg is ${si(-V, "V")} higher than its + leg, so it blocks current (${si(I, "A")}) and stays dark. Turn it round: the long leg goes towards +.`,
          `${led.ref} is reverse-biased (V_AK = ${si(V, "V")}, I = ${si(I, "A")}), so it cannot light. Swap its anode and cathode.`,
          `${led.ref} reverse-biased: V_AK = ${si(V, "V")}, I = ${si(I, "A")}. Swap A/K.`,
        ),
      );
      steps.push({ text: W(h, "An LED only conducts when its anode is more positive than its cathode by about its forward voltage.", "A diode conducts only under forward bias (V_AK ≳ V_F).", "Reverse bias: I ≈ −I_S."), equation: "V_AK < 0 ⇒ I ≈ 0", value: si(I, "A") });
    } else if (code === "AS-LED-DARK") {
      const open = fs[0].parts.filter((p) => p !== led.id).map((p) => h.byId.get(p)!.ref);
      summaries.push(
        W(
          h,
          `No current flows through ${led.ref} (${si(I, "A")}), so it is dark.${open.length ? ` ${open.join(", ")} ${open.length === 1 ? "is" : "are"} open: close ${open.length === 1 ? "it" : "them"} to complete the circuit.` : " Its path to the supply is not complete or the voltage is too low."}`,
          `${led.ref} carries ${si(I, "A")} with V_AK = ${si(V, "V")}: below its turn-on voltage.${open.length ? ` Open: ${open.join(", ")}.` : ""}`,
          `${led.ref} off: I = ${si(I, "A")}, V_AK = ${si(V, "V")}.${open.length ? ` Open: ${open.join(", ")}.` : ""}`,
        ),
      );
    } else if (code === "AS-LED-DIM") {
      summaries.push(W(h, `${led.ref} is on but very dim: only ${si(I, "A")} flows. A smaller series resistor gives more current.`, `${led.ref} conducts only ${si(I, "A")}, below the typical 5–20 mA, so it will be dim.`, `${led.ref} at ${si(I, "A")} (< 5 mA): dim.`));
    } else if (code === "AS-LED-OVERCURRENT") {
      summaries.push(
        W(
          h,
          `The simulation says ${led.ref} has far too much current (${si(I, "A")}, maximum ${si(0.03, "A")}). A real LED wired like this burns out, which is why it may not light any more. Add a series resistor.`,
          `${led.ref} carries ${si(I, "A")}, above its 30 mA maximum: a real LED would be destroyed (a burnt-out LED stays dark). Add or increase the series resistor.`,
          `${led.ref} I = ${si(I, "A")} > 30 mA max: likely destroyed. Limit the current.`,
        ),
      );
    } else {
      summaries.push(
        W(
          h,
          `In the simulation ${led.ref} is on: ${si(I, "A")} flows through it. If your real LED stays dark, check how it is placed (long leg towards +), that every lead sits in the right breadboard row, and that the supply is on.`,
          `${led.ref} conducts ${si(I, "A")} in the DC solution, so the model predicts it lights. A dark LED on the bench points to something outside the model: orientation, a loose or misplaced lead, or a dead part.`,
          `${led.ref} conducts ${si(I, "A")} (model): lit. Cause is outside the model (orientation, contact, part).`,
        ),
      );
    }
  }
  const uniq = [...new Map(fsOut.map((f) => [f.id, f])).values()];
  return {
    summary: summaries.join(" "),
    steps,
    highlights: { parts: [...new Set([...leds.map((l) => l.id), ...uniq.flatMap((f) => f.parts)])], nets: [...new Set(leds.flatMap((l) => partRes(h.dc, l.id)?.terminals.map((t) => t.net) ?? []))] },
    findings: uniq,
    refs: mergeRefs(refs(["diodes-leds", "ohms-law"], ["led", "resistor"]), ...uniq.map((f) => f.refs)),
  };
}

// ---------- Simulation fails ----------

function simulationFails(h: H): Body {
  const fs = diagnose(h.ctx);
  const errors = fs.filter((f) => f.severity === "error");
  const steps: AnswerStep[] = [];
  const parts: string[] = [];
  if (h.dc.ok) {
    const s = h.dc.stats;
    steps.push({ text: W(h, "The DC simulation ran and found an answer.", "The DC operating point solved.", "DC OP converged."), equation: "method", value: s.method });
    steps.push({ text: W(h, "How many tries the solver needed.", "Newton iterations.", "Iterations."), equation: "iterations", value: String(s.iterations) });
    steps.push({ text: W(h, "How well the currents add up at every node (should be tiny).", "Largest KCL error with the exact device equations.", "max |ΣI| per node."), equation: "max |ΣI|", value: si(s.kclMax, "A") });
  }
  for (const f of errors) {
    steps.push({ text: `${f.title}. ${f.suggestion}`.trim(), value: f.code });
    parts.push(...f.parts);
  }
  const acFail = h.ctx.ac && !h.ctx.ac.result.ok;
  const tranFail = h.ctx.tran && !h.ctx.tran.result.complete;
  const extra = [acFail ? "the AC analysis failed" : "", tranFail ? "the transient analysis did not complete" : ""].filter(Boolean);
  const summary = errors.length
    ? W(
        h,
        `The simulation stops because of ${errors.length === 1 ? "this problem" : `${errors.length} problems`}: ${errors.map((f) => f.title).join("; ")}. Fix ${errors.length === 1 ? "it" : "them"} and run again.`,
        `${errors.length} blocking error${errors.length === 1 ? "" : "s"}: ${errors.map((f) => `${f.title} (${f.code})`).join("; ")}.`,
        `Blocking: ${errors.map((f) => f.code).join(", ")}.`,
      )
    : W(
        h,
        `The DC simulation works for this circuit (${h.dc.ok ? h.dc.stats.method : "—"}).${extra.length ? ` However ${extra.join(" and ")}.` : ""}`,
        `No blocking error: the DC operating point solves (${h.dc.ok ? h.dc.stats.method : "—"}).${extra.length ? ` However ${extra.join(" and ")}.` : ""}`,
        `DC OP solves.${extra.length ? ` ${extra.join("; ")}.` : ""}`,
      );
  return { summary, steps, highlights: { parts: [...new Set(parts)], nets: [...new Set(errors.flatMap((f) => f.nets))] }, findings: errors, refs: mergeRefs(refs(["kirchhoffs-laws"]), ...errors.map((f) => f.refs)) };
}

// ---------- Node voltage ----------

function netNamed(h: H): string | null {
  const names = h.nl.nets.map((n) => n.name);
  const find = (s: string) => {
    const t = s.toLowerCase();
    if (t === "ground" || t === "gnd") return "0";
    return names.find((n) => n.toLowerCase() === t) ?? null;
  };
  if (h.focus.net) return find(h.focus.net);
  for (const m of h.q.matchAll(/\b(?:at|on|of|for|across|is)\s+(?:the\s+)?(?:net\s+|node\s+)?([A-Za-z_][\w+-]*)/gi)) {
    const n = find(m[1]);
    if (n) return n;
  }
  for (const m of h.q.matchAll(/\b([A-Za-z_][\w+-]*)\b/g)) {
    if (m[1].length < 2 && !/^[A-Z]$/.test(m[1])) continue;
    const n = find(m[1]);
    if (n && n !== "0") return n;
  }
  return null;
}

function nodeVoltage(h: H): Body {
  const net = netNamed(h);
  const named = h.nl.nets.filter((n) => !n.ground).map((n) => n.name).sort(natural);
  if (!net) return { summary: `Which net? This circuit has: ${named.join(", ") || "no nets"} (and ground, 0).`, steps: [], highlights: { parts: [], nets: [] }, refs: refs(["kirchhoffs-laws"]) };
  if (!h.dc.ok) return dcUnavailable(h, `The voltage at ${net}`);
  const node = h.dc.nodes.find((n) => n.net === net);
  const info = h.nl.nets.find((n) => n.name === net)!;
  const onNet = [...new Set(info.pins.map((e) => e.part))].map((id) => h.byId.get(id)!).filter((p) => p.kind !== "label" && p.kind !== "ground");
  if (!node || node.v === null)
    return {
      summary: W(h, `${net} is not connected to ground through anything that carries DC, so its voltage is undefined.`, `${net} floats (no DC path to ground): its DC voltage is undefined.`, `${net}: floating, V undefined.`),
      steps: [],
      highlights: { parts: onNet.map((p) => p.id), nets: [net] },
      findings: diagnose(h.ctx).filter((f) => f.nets.includes(net)),
      refs: refs(["kirchhoffs-laws"]),
    };
  const V = node.v;
  const steps: AnswerStep[] = [{ text: W(h, `The simulator's answer: ${net} measured from ground.`, `DC solution, ${net} relative to ground (0).`, `V(${net}).`), equation: `V(${net})`, value: si(V, "V") }];
  // Hand check: exactly two resistors meet at the net and nothing else draws current there.
  const pins = info.pins.filter((e) => h.byId.get(e.part)?.kind !== "label");
  if (pins.length === 2 && pins.every((e) => h.byId.get(e.part)?.kind === "resistor")) {
    const legs = pins.map((e) => {
      const p = h.byId.get(e.part)!;
      const other = e.pin === "1" ? "2" : "1";
      const on = h.nl.ofPin.get(`p:${p.id}.${other}`)!;
      return { p, R: numParam(p, "resistance"), net: on.name, v: h.dc.ok ? (h.dc.nodes.find((n) => n.net === on.name)?.v ?? null) : null };
    });
    if (legs.every((l) => l.v !== null)) {
      const [a, b] = legs;
      const hand = (a.v! * b.R + b.v! * a.R) / (a.R + b.R);
      steps.push({
        text: W(
          h,
          `${a.p.ref} and ${b.p.ref} share the supply between them like a see-saw: the bigger resistor takes the bigger share. Checked by hand:`,
          `${net} sits between ${a.p.ref} (to ${a.net} = ${si(a.v!, "V")}) and ${b.p.ref} (to ${b.net} = ${si(b.v!, "V")}): a divider. KCL at ${net} gives:`,
          `Divider check (KCL at ${net}):`,
        ),
        equation: `V = (V_${a.net}·${b.p.ref} + V_${b.net}·${a.p.ref}) / (${a.p.ref} + ${b.p.ref})`,
        value: si(hand, "V"),
      });
      steps.push({ text: W(h, "The hand calculation and the simulator agree.", "Difference between the hand calculation and the solver.", "|Δ|."), equation: "|V_hand − V_solver|", value: si(Math.abs(hand - V), "V") });
    }
  }
  steps.push({ text: W(h, "Parts connected to this point:", "Parts on the net:", "On net:"), value: onNet.map((p) => p.ref).sort(natural).join(", ") || "—" });
  return {
    summary: W(h, `${net} is at ${si(V, "V")} above ground.`, `V(${net}) = ${si(V, "V")} (DC operating point).`, `V(${net}) = ${si(V, "V")}.`),
    steps,
    highlights: { parts: onNet.map((p) => p.id), nets: [net] },
    refs: refs(["kirchhoffs-laws", "series-parallel"], ["resistor"]),
  };
}

// ---------- Transistor operating region ----------

function transistorState(h: H): Body {
  const fp = focusPart(h);
  const isQ = (p: Part) => ["npn", "pnp", "nmos", "pmos"].includes(p.kind);
  const named = partsInQuestion(h).filter(isQ);
  const qs = fp && isQ(fp) ? [fp] : named.length ? named : h.ctx.doc.parts.filter(isQ).sort((a, b) => natural(a.ref, b.ref));
  if (!qs.length) return { summary: "There is no transistor in this circuit.", steps: [], highlights: { parts: [], nets: [] }, refs: refs(["transistors-mosfets"]) };
  if (!h.dc.ok) return dcUnavailable(h, "The transistor's operating point");
  const steps: AnswerStep[] = [];
  const sums: string[] = [];
  for (const q of qs) {
    const t = partRes(h.dc, q.id)?.transistor;
    if (!t) continue;
    if (t.type === "bjt") {
      const bf = bjtModelOf(q)!.bf;
      const s = t.polarity === "npn" ? 1 : -1;
      const ib = s * t.ib;
      const ic = s * t.ic;
      const support = bf * ib;
      steps.push(
        { text: W(h, `${q.ref} base–emitter voltage (about 0.6–0.7 V when the transistor is on).`, `${q.ref} V_BE.`, `${q.ref} V_BE.`), equation: "V_BE", value: si(t.vbe, "V") },
        { text: W(h, `${q.ref} collector–emitter voltage: near 0.1–0.2 V means fully switched on.`, `${q.ref} V_CE.`, `${q.ref} V_CE.`), equation: "V_CE", value: si(t.vce, "V") },
        { text: W(h, "Base–collector voltage: positive means that junction is also switched on.", "V_BC (> 0 ⇒ the collector junction is forward-biased).", "V_BC."), equation: "V_BC = V_B − V_C", value: si(t.vbc, "V") },
        { text: W(h, "Current into the base.", "Base current.", "I_B."), equation: "I_B", value: si(ib, "A") },
        { text: W(h, "Current into the collector.", "Collector current.", "I_C."), equation: "I_C", value: si(ic, "A") },
        { text: W(h, `The most collector current this base current could support (the model's gain βF = ${bf}).`, `β_F·I_B with the model's β_F = ${bf}.`, `β_F·I_B (β_F = ${bf}).`), equation: "β_F·I_B", value: si(support, "A") },
        { text: W(h, "Actual ratio of collector to base current.", "Forced beta.", "β_forced."), equation: "I_C / I_B", value: ib > 1e-15 ? num(ic / ib) : "—" },
      );
      if (t.region === "saturation")
        sums.push(
          W(
            h,
            `${q.ref} is saturated (fully on): the base gets enough current for ${si(support, "A")}, but the collector circuit only lets ${si(ic, "A")} through, so the transistor drops just ${si(t.vce, "V")}. That is what you want for a switch.`,
            `${q.ref} is in saturation: β_F·I_B = ${si(support, "A")} exceeds the ${si(ic, "A")} the collector circuit allows (overdrive ${num(support / ic, 3)}×), so V_CE collapses to ${si(t.vce, "V")} and V_BC = ${si(t.vbc, "V")} forward-biases the collector junction.`,
            `${q.ref} saturated: β_F·I_B = ${si(support, "A")} > I_C = ${si(ic, "A")} (${num(support / ic, 3)}×), V_CE = ${si(t.vce, "V")}, V_BC = ${si(t.vbc, "V")}.`,
          ),
        );
      else if (t.region === "forward-active")
        sums.push(
          W(
            h,
            `${q.ref} is not saturated: it is in its amplifying region, where the collector current (${si(ic, "A")}) follows the base current times the gain. V_CE is ${si(t.vce, "V")}. For a switch, give it more base current.`,
            `${q.ref} is forward-active, not saturated: I_C = ${si(ic, "A")} ≈ β·I_B (I_C/I_B = ${num(ic / ib, 4)}, β_F = ${bf}) and V_CE = ${si(t.vce, "V")}.`,
            `${q.ref} forward-active: I_C/I_B = ${num(ic / ib, 4)} (β_F = ${bf}), V_CE = ${si(t.vce, "V")}.`,
          ),
        );
      else if (t.region === "cutoff")
        sums.push(W(h, `${q.ref} is off: V_BE is only ${si(t.vbe, "V")}, too low to turn it on, so almost no current flows.`, `${q.ref} is cut off: V_BE = ${si(t.vbe, "V")}, I_C = ${si(ic, "A")}.`, `${q.ref} cutoff: V_BE = ${si(t.vbe, "V")}.`));
      else sums.push(`${q.ref} is in reverse-active operation (collector and emitter swapped in effect): V_CE = ${si(t.vce, "V")}. Check its orientation.`);
    } else {
      const s = t.polarity === "nmos" ? 1 : -1;
      const vov = s * t.vgs - s * t.vth;
      steps.push(
        { text: W(h, `${q.ref} gate–source voltage.`, `${q.ref} V_GS.`, `${q.ref} V_GS.`), equation: "V_GS", value: si(t.vgs, "V") },
        { text: W(h, "The threshold above which the channel starts to conduct.", "Threshold (model V_TO).", "V_TO."), equation: "V_TO", value: si(t.vth, "V") },
        { text: W(h, "How far the gate is beyond the threshold.", "Overdrive.", "V_ov."), equation: "|V_GS| − |V_TO|", value: si(vov, "V") },
        { text: W(h, `${q.ref} drain–source voltage.`, `${q.ref} V_DS.`, `${q.ref} V_DS.`), equation: "V_DS", value: si(t.vds, "V") },
        { text: W(h, "Drain current.", "Drain current.", "I_D."), equation: "I_D", value: si(t.id, "A") },
      );
      if (t.region === "triode" && Math.abs(t.id) > 1e-12) steps.push({ text: W(h, "Its on-resistance right now.", "Channel resistance in triode.", "R_DS."), equation: "V_DS / I_D", value: si(t.vds / t.id, "Ω") });
      sums.push(
        t.region === "cutoff"
          ? W(h, `${q.ref} is off: its gate voltage ${si(t.vgs, "V")} is below the ${si(t.vth, "V")} threshold.`, `${q.ref} is cut off: V_GS = ${si(t.vgs, "V")} below V_TO = ${si(t.vth, "V")}.`, `${q.ref} cutoff (V_GS = ${si(t.vgs, "V")}, V_TO = ${si(t.vth, "V")}).`)
          : t.region === "triode"
            ? W(h, `${q.ref} is fully on (acting like a small resistor): V_DS = ${si(t.vds, "V")} is less than its overdrive ${si(vov, "V")}.`, `${q.ref} is in the triode (linear) region: |V_DS| = ${si(Math.abs(t.vds), "V")} < V_GS − V_TO = ${si(vov, "V")}; as a switch this is "on".`, `${q.ref} triode: |V_DS| < V_ov (${si(Math.abs(t.vds), "V")} < ${si(vov, "V")}).`)
            : W(h, `${q.ref} is on but limiting the current (saturation, for a MOSFET): V_DS = ${si(t.vds, "V")} is at least its overdrive ${si(vov, "V")}.`, `${q.ref} is in saturation (MOSFET sense: current set by V_GS): |V_DS| = ${si(Math.abs(t.vds), "V")} ≥ V_GS − V_TO = ${si(vov, "V")}. Note: MOSFET "saturation" is the constant-current region, not a fully-on switch.`, `${q.ref} saturation: |V_DS| ≥ V_ov (${si(Math.abs(t.vds), "V")} ≥ ${si(vov, "V")}).`),
      );
    }
  }
  const fs = findingsFor(diagnose(h.ctx), qs.map((q) => q.id));
  return {
    summary: sums.join(" "),
    steps,
    highlights: { parts: qs.map((q) => q.id), nets: [...new Set(qs.flatMap((q) => partRes(h.dc, q.id)?.terminals.map((t) => t.net) ?? []))] },
    findings: fs,
    refs: mergeRefs(refs(["transistors-mosfets"], componentsOf(qs)), ...fs.map((f) => f.refs)),
  };
}

// ---------- Frequency response ----------

const DB3 = 10 * Math.log10(2);
const db = (x: number) => `${Math.abs(x) < 0.005 ? "0.00" : x.toFixed(2)} dB`;

function frequencyResponse(h: H): Body {
  const nets = h.nl.nets.map((n) => n.name);
  const out = h.ctx.ac?.out ?? h.focus.net ?? (nets.includes("VOUT") ? "VOUT" : null);
  if (!out || !nets.includes(out))
    return { summary: `Which output? Name the net to analyse (for example by focusing it). Nets: ${nets.filter((n) => n !== "0").sort(natural).join(", ")}.`, steps: [], highlights: { parts: [], nets: [] }, refs: refs(["capacitors-charging"]) };
  let config: AcConfig;
  let result: AcResult;
  let auto = false;
  if (h.ctx.ac) {
    config = h.ctx.ac.config;
    result = h.ctx.ac.result;
  } else {
    const src = h.ctx.doc.parts.filter((p) => p.kind === "vsource").sort((a, b) => natural(a.ref, b.ref))[0];
    if (!src) return { summary: "There is no voltage source to drive an AC analysis.", steps: [], highlights: { parts: [], nets: [out] }, refs: refs(["capacitors-charging"]) };
    config = { sweep: { kind: "log", start: 0.1, stop: 1e7, points: 40 }, stimulus: [{ sourceRef: src.ref, magnitude: 1, phaseDeg: 0 }] };
    result = solveAc(h.ctx.doc, config);
    auto = true;
  }
  const refNet = h.ctx.ac?.ref ?? "0";
  if (!result.ok) {
    const msgs = result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
    return { summary: `The AC analysis does not run: ${msgs.join(" ")}`, steps: [], highlights: { parts: [], nets: [out] }, refs: refs(["capacitors-charging"]) };
  }
  const b = bode(result, out, refNet);
  if (!b) return { summary: `No AC result for ${out}.`, steps: [], highlights: { parts: [], nets: [out] }, refs: refs(["capacitors-charging"]) };
  const n = b.f.length;
  const lo = b.magDb[0];
  const hi = b.magDb[n - 1];
  const peak = findPeak(b.f, b.magDb);
  const steps: AnswerStep[] = [];
  if (auto) steps.push({ text: W(h, "No AC run was given, so one was made: a 1 V test signal swept across frequency.", "No AC result in the context: ran a log sweep with a 1 V AC stimulus.", "Auto AC sweep."), equation: `${config.stimulus[0].sourceRef}: AC 1 V, ${si(config.sweep.start, "Hz")}–${si(config.sweep.stop, "Hz")}, ${config.sweep.points}/decade`, value: `${n} points` });
  steps.push({ text: W(h, "How much of the signal gets through at the lowest frequency.", "Gain at the start of the sweep.", "|H(f_min)|."), equation: `|H(${si(b.f[0], "Hz")})|`, value: db(lo) });
  steps.push({ text: W(h, "…and at the highest frequency.", "Gain at the end of the sweep.", "|H(f_max)|."), equation: `|H(${si(b.f[n - 1], "Hz")})|`, value: db(hi) });
  let kind: "low-pass" | "high-pass" | "band-pass" | "flat";
  let measured: number | null = null;
  let summaryCore = "";
  if (peak && !peak.atEdge && peak.magDb > Math.max(lo, hi) + 1) {
    kind = "band-pass";
    measured = peak.f;
    const cr = findCrossings(b.f, b.magDb, peak.magDb - DB3);
    steps.push({ text: W(h, "The frequency where the most signal gets through (resonance).", "Resonant peak (refined between samples).", "f_peak."), equation: "f_peak", value: `${si(peak.f, "Hz")} at ${db(peak.magDb)}` });
    if (cr.length >= 2) {
      const bw = cr[cr.length - 1] - cr[0];
      steps.push({ text: W(h, "Width of the peak, 3 dB down on each side.", "−3 dB bandwidth around the peak.", "BW₋₃dB."), equation: "BW = f_H − f_L", value: si(bw, "Hz") });
      steps.push({ text: W(h, "How sharp the peak is.", "Quality factor from the measured bandwidth.", "Q."), equation: "Q = f_peak / BW", value: num(peak.f / bw, 4) });
    }
  } else if (lo > hi + 3) {
    kind = "low-pass";
    measured = findCrossing(b.f, b.magDb, lo - DB3);
  } else if (hi > lo + 3) {
    kind = "high-pass";
    measured = findCrossing(b.f, b.magDb, hi - DB3);
  } else kind = "flat";
  if ((kind === "low-pass" || kind === "high-pass") && measured !== null)
    steps.push({ text: W(h, "The corner: where the output has dropped to about 71 % (−3 dB) of the passband.", "Measured −3 dB corner (interpolated between sweep points).", "f₋₃dB."), equation: `|H| = passband − 3.010 dB`, value: si(measured, "Hz") });
  // Analytic formula from the reactive parts present.
  const ps = h.ctx.doc.parts;
  const Rs = ps.filter((p) => p.kind === "resistor");
  const Cs = ps.filter((p) => p.kind === "capacitor");
  const Ls = ps.filter((p) => p.kind === "inductor");
  let analytic: number | null = null;
  let formulaParts: Part[] = [];
  if (Ls.length === 0 && Cs.length === 1 && Rs.length === 1) {
    analytic = 1 / (2 * Math.PI * numParam(Rs[0], "resistance") * numParam(Cs[0], "capacitance"));
    formulaParts = [Rs[0], Cs[0]];
    steps.push({ text: W(h, `${Rs[0].ref} and ${Cs[0].ref} set the corner: the capacitor's opposition to AC falls as frequency rises.`, `Single-pole RC: ${Rs[0].ref} = ${si(numParam(Rs[0], "resistance"), "Ω")}, ${Cs[0].ref} = ${si(numParam(Cs[0], "capacitance"), "F")}.`, "RC pole."), equation: `f_c = 1 / (2π·${Rs[0].ref}·${Cs[0].ref})`, value: si(analytic, "Hz") });
  } else if (Cs.length === 0 && Ls.length === 1 && Rs.length === 1) {
    analytic = numParam(Rs[0], "resistance") / (2 * Math.PI * numParam(Ls[0], "inductance"));
    formulaParts = [Rs[0], Ls[0]];
    steps.push({ text: W(h, `${Rs[0].ref} and ${Ls[0].ref} set the corner: the inductor's opposition to AC grows with frequency.`, `Single-pole RL: ${Rs[0].ref} = ${si(numParam(Rs[0], "resistance"), "Ω")}, ${Ls[0].ref} = ${si(numParam(Ls[0], "inductance"), "H")}.`, "RL pole."), equation: `f_c = ${Rs[0].ref} / (2π·${Ls[0].ref})`, value: si(analytic, "Hz") });
  } else if (Ls.length === 1 && Cs.length === 1) {
    analytic = 1 / (2 * Math.PI * Math.sqrt(numParam(Ls[0], "inductance") * numParam(Cs[0], "capacitance")));
    formulaParts = [Ls[0], Cs[0], ...Rs];
    steps.push({ text: W(h, `${Ls[0].ref} and ${Cs[0].ref} resonate: at this frequency their effects cancel.`, `LC resonance: ${Ls[0].ref} = ${si(numParam(Ls[0], "inductance"), "H")}, ${Cs[0].ref} = ${si(numParam(Cs[0], "capacitance"), "F")}.`, "LC resonance."), equation: `f₀ = 1 / (2π·√(${Ls[0].ref}·${Cs[0].ref}))`, value: si(analytic, "Hz") });
  } else {
    steps.push({ text: `No single closed-form corner applies to this combination (${Rs.length} R, ${Cs.length} C, ${Ls.length} L); the measured curve is the answer.` });
  }
  if (analytic !== null && measured !== null) steps.push({ text: W(h, "How closely the simulation matches the formula.", "Formula vs simulation.", "Rel. error."), equation: "(f_sim − f_formula) / f_formula", value: pct((measured - analytic) / analytic) });
  const fStr = measured !== null ? si(measured, "Hz") : "—";
  if (kind === "low-pass") summaryCore = W(h, `${out} is a low-pass response: low frequencies pass, and above about ${fStr} the output falls away (20 dB per decade for one R and one C).`, `Low-pass at ${out}: −3 dB at ${fStr}${analytic !== null ? ` (formula ${si(analytic, "Hz")})` : ""}.`, `LP, f₋₃dB = ${fStr}${analytic !== null ? ` (analytic ${si(analytic, "Hz")})` : ""}.`);
  else if (kind === "high-pass") summaryCore = W(h, `${out} is a high-pass response: high frequencies pass, and below about ${fStr} the output falls away.`, `High-pass at ${out}: −3 dB at ${fStr}${analytic !== null ? ` (formula ${si(analytic, "Hz")})` : ""}.`, `HP, f₋₃dB = ${fStr}${analytic !== null ? ` (analytic ${si(analytic, "Hz")})` : ""}.`);
  else if (kind === "band-pass") summaryCore = W(h, `${out} peaks at about ${fStr}: the resonance of the inductor and capacitor.`, `Resonant peak at ${out}: ${fStr}${analytic !== null ? ` (formula ${si(analytic, "Hz")})` : ""}.`, `Peak ${fStr}${analytic !== null ? ` (analytic ${si(analytic, "Hz")})` : ""}.`);
  else summaryCore = W(h, `${out} has no corner inside the swept range: the gain stays within 3 dB from ${si(b.f[0], "Hz")} to ${si(b.f[n - 1], "Hz")}.`, `No −3 dB corner or peak within ${si(b.f[0], "Hz")}–${si(b.f[n - 1], "Hz")}.`, "Flat within sweep.");
  return {
    summary: summaryCore,
    steps,
    highlights: { parts: formulaParts.map((p) => p.id), nets: [out] },
    refs: refs(["capacitors-charging", "inductors"], componentsOf(formulaParts)),
  };
}

// ---------- Effect of changing a resistor (a real perturbation) ----------

function resistorChange(h: H): Body {
  const fp = focusPart(h);
  const isR = (p: Part) => p.kind === "resistor" || p.kind === "pot";
  const named = partsInQuestion(h).filter(isR);
  const all = h.ctx.doc.parts.filter(isR).sort((a, b) => natural(a.ref, b.ref));
  const target = fp && isR(fp) ? fp : named[0] ?? (all.length === 1 ? all[0] : undefined);
  if (!target)
    return { summary: all.length ? `Which resistor? This circuit has ${all.map((p) => p.ref).join(", ")}.` : "There is no resistor in this circuit.", steps: [], highlights: { parts: all.map((p) => p.id), nets: [] }, refs: refs(["ohms-law"]) };
  if (!h.dc.ok) return dcUnavailable(h, `Re-simulating ${target.ref}`);
  const R = numParam(target, "resistance");
  const snap = (r: DcResult): Map<string, { v: number; unit: string }> => {
    const m = new Map<string, { v: number; unit: string }>();
    if (!r.ok) return m;
    for (const n of r.nodes) if (n.net !== "0" && n.v !== null) m.set(`V(${n.net})`, { v: n.v, unit: "V" });
    for (const p of r.parts) {
      if (p.i === null) continue;
      if (p.kind === "led" || p.kind === "diode" || p.id === target.id || p.kind === "vsource") m.set(`I(${p.ref})`, { v: p.kind === "vsource" ? -p.i : p.i, unit: "A" });
      if (p.transistor) m.set(`I(${p.ref})`, { v: p.transistor.type === "bjt" ? p.transistor.ic : p.transistor.id, unit: "A" });
      if (p.id === target.id && p.p !== null) m.set(`P(${p.ref})`, { v: p.p, unit: "W" });
    }
    return m;
  };
  const base = snap(h.dc);
  const factors = [0.5, 2];
  const runs = factors.map((f) => {
    const e = setParam(h.ctx.doc, target.id, "resistance", R * f);
    const r = e.ok ? solveDc(e.doc) : null;
    const newFindings = e.ok ? diagnose({ doc: e.doc }).filter((x) => x.severity !== "info") : [];
    return { f, r, snap: r ? snap(r) : new Map(), newFindings };
  });
  const baseCodes = new Set(diagnose(h.ctx).map((x) => x.id));
  const labels = [...base.keys()].filter((k) => runs.every((x) => x.snap.has(k)));
  const change = (k: string) => Math.max(...runs.map((x) => Math.abs(x.snap.get(k)!.v - base.get(k)!.v) / Math.max(Math.abs(base.get(k)!.v), 1e-15)));
  const ranked = labels.filter((k) => change(k) > 1e-9).sort((a, b) => change(b) - change(a) || natural(a, b)).slice(0, 6);
  const steps: AnswerStep[] = [
    { text: W(h, `${target.ref} now.`, `${target.ref} nominal.`, `${target.ref}.`), equation: target.ref, value: si(R, "Ω") },
    ...ranked.map((k) => {
      const u = base.get(k)!.unit;
      return {
        text: W(h, `${k}: now, with ${target.ref} halved, with ${target.ref} doubled.`, `${k} at ×1, ×0.5, ×2 (re-solved).`, `${k}: ×1 / ×0.5 / ×2.`),
        equation: `${k}`,
        value: `${si(base.get(k)!.v, u)} → ${si(runs[0].snap.get(k)!.v, u)} (×0.5), ${si(runs[1].snap.get(k)!.v, u)} (×2)`,
      };
    }),
  ];
  const appear: Finding[] = [];
  for (const run of runs) {
    if (!run.r?.ok) steps.push({ text: `With ${target.ref} = ${si(R * run.f, "Ω")} the circuit does not solve.`, value: "no solution" });
    for (const f of run.newFindings)
      if (!baseCodes.has(f.id)) {
        steps.push({ text: `With ${target.ref} = ${si(R * run.f, "Ω")}: ${f.title}.`, value: f.code });
        appear.push(f);
      }
  }
  const unaffected = labels.length - ranked.length;
  const top = ranked[0];
  const summary = top
    ? W(
        h,
        `I re-ran the simulation with ${target.ref} at half (${si(R * 0.5, "Ω")}) and double (${si(R * 2, "Ω")}) its value. The biggest change is in ${top}: ${si(base.get(top)!.v, base.get(top)!.unit)} becomes ${si(runs[0].snap.get(top)!.v, base.get(top)!.unit)} and ${si(runs[1].snap.get(top)!.v, base.get(top)!.unit)}.`,
        `Re-solved with ${target.ref} × 0.5 and × 2: ${top} goes ${si(base.get(top)!.v, base.get(top)!.unit)} → ${si(runs[0].snap.get(top)!.v, base.get(top)!.unit)} / ${si(runs[1].snap.get(top)!.v, base.get(top)!.unit)}${unaffected ? `; ${unaffected} other quantit${unaffected === 1 ? "y is" : "ies are"} unchanged` : ""}.`,
        `${target.ref} ×0.5/×2: ${top} ${si(base.get(top)!.v, base.get(top)!.unit)} → ${si(runs[0].snap.get(top)!.v, base.get(top)!.unit)} / ${si(runs[1].snap.get(top)!.v, base.get(top)!.unit)}.`,
      )
    : W(h, `Changing ${target.ref} does not change any voltage or current here (no current flows through it).`, `${target.ref} × 0.5 and × 2 leave every DC quantity unchanged: it carries no current.`, `${target.ref}: no DC sensitivity.`);
  const uniq = [...new Map(appear.map((f) => [f.id, f])).values()];
  return { summary, steps, highlights: { parts: [target.id], nets: h.dc.ok ? (partRes(h.dc, target.id)?.terminals.map((t) => t.net) ?? []) : [] }, findings: uniq, refs: mergeRefs(refs(["ohms-law", "series-parallel"], ["resistor"]), ...uniq.map((f) => f.refs)) };
}

// ---------- Power dissipation ----------

function powerDissipation(h: H): Body {
  if (!h.dc.ok) return dcUnavailable(h, "The power in each part");
  const fp = focusPart(h);
  const named = partsInQuestion(h);
  const absorbers = h.dc.parts.filter((p) => p.p !== null && p.p > 1e-15 && p.kind !== "vsource" && p.kind !== "isource").sort((a, b) => b.p! - a.p! || natural(a.ref, b.ref));
  const chosen = fp ? absorbers.filter((p) => p.id === fp.id) : named.length ? absorbers.filter((p) => named.some((n) => n.id === p.id)) : absorbers.slice(0, 3);
  const supplied = h.dc.parts.filter((p) => p.kind === "vsource" || p.kind === "isource").reduce((s, p) => s + Math.max(0, -(p.p ?? 0)), 0);
  const steps: AnswerStep[] = [{ text: W(h, "Total power the sources deliver.", "Power delivered by the sources.", "ΣP_sources."), equation: "Σ −P_source", value: si(supplied, "W") }];
  const all = diagnose(h.ctx);
  const powerCodes = new Set(["AS-R-POWER", "AS-R-MARGIN", "W-QPOWER", "AS-LED-OVERCURRENT", "W-DMAX"]);
  for (const r of chosen) {
    const p = h.byId.get(r.id)!;
    if (r.kind === "resistor") {
      const R = numParam(p, "resistance");
      steps.push({ text: W(h, `${r.ref} turns electrical energy into heat.`, `${r.ref} dissipation, rating ${si(numParam(p, "power"), "W")}.`, `${r.ref}.`), equation: `P = I²·R = (${si(r.i!, "A")})²·${si(R, "Ω")}`, value: si(r.p!, "W") });
    } else if (r.transistor) {
      steps.push({ text: W(h, `${r.ref} heats up by the voltage across it times the current through it.`, `${r.ref} dissipation.`, `${r.ref}.`), equation: r.transistor.type === "bjt" ? "P = V_CE·I_C + V_BE·I_B" : "P = V_DS·I_D", value: si(r.p!, "W") });
    } else {
      steps.push({ text: W(h, `${r.ref} power.`, `${r.ref} dissipation.`, `${r.ref}.`), equation: "P = V·I", value: si(r.p!, "W") });
    }
  }
  const fs = all.filter((f) => powerCodes.has(f.code) && (chosen.length === 0 || f.parts.some((id) => chosen.some((c) => c.id === id))));
  const over = fs.filter((f) => f.code !== "AS-R-MARGIN");
  const top = chosen[0];
  const summary = !top
    ? "No part absorbs power in the DC solution."
    : over.length
      ? W(h, `${over.map((f) => f.title).join("; ")}.`, `${over.map((f) => f.title).join("; ")}.`, over.map((f) => f.title).join("; ") + ".")
      : W(h, `No part goes over its rating. The most power goes into ${top.ref}: ${si(top.p!, "W")}.`, `No rating exceeded (of the ratings the models carry). Largest dissipation: ${top.ref} at ${si(top.p!, "W")}.`, `No over-rating; max ${top.ref} ${si(top.p!, "W")}.`);
  return { summary, steps, highlights: { parts: chosen.map((c) => c.id), nets: [] }, findings: fs, refs: mergeRefs(refs(["ohms-law"], ["resistor"]), ...fs.map((f) => f.refs)) };
}

// ---------- Waveform (transient) ----------

function describeSource(ref: string, w: Waveform): string {
  switch (w.kind) {
    case "dc":
      return `${ref}: DC`;
    case "step":
      return `${ref}: step ${si(w.v0, "V")} → ${si(w.v1, "V")} at ${si(w.tDelay, "s")}`;
    case "pulse":
      return `${ref}: pulse ${si(w.v1, "V")}/${si(w.v2, "V")}, period ${si(w.per, "s")}, width ${si(w.pw, "s")}`;
    case "sine":
      return `${ref}: sine ${si(w.va, "V")} amplitude at ${si(w.freq, "Hz")}, offset ${si(w.vo, "V")}`;
    case "pwl":
      return `${ref}: piecewise-linear (${w.points.length} points)`;
  }
}

function waveform(h: H): Body {
  const tr = h.ctx.tran;
  if (!tr) return { summary: "There is no transient result to describe: run a transient analysis first (Simulate → Transient), then ask again.", steps: [], highlights: { parts: [], nets: [] }, refs: refs(["capacitors-charging"]) };
  const r = tr.result;
  const sources = Object.keys(tr.config.sources ?? {}).sort(natural);
  const net = tr.net ?? h.focus.net ?? r.nets.find((n) => n !== "0" && n !== "VIN" && r.voltages[n]) ?? r.nets.find((n) => r.voltages[n]);
  const x = net ? r.voltages[net] : undefined;
  if (!net || !x || x.length < 2) return { summary: `No recorded trace${net ? ` for ${net}` : ""}.`, steps: [], highlights: { parts: [], nets: [] }, refs: refs(["capacitors-charging"]) };
  const t = r.time;
  const dt = (t[t.length - 1] - t[0]) / (t.length - 1);
  const m = measureTrace(x, dt)!;
  const steps: AnswerStep[] = sources.map((s) => ({ text: W(h, "What drives the circuit.", "Stimulus.", "Stimulus."), value: describeSource(s, (tr.config as TranConfig).sources![s]) }));
  steps.push(
    { text: W(h, "Lowest and highest voltage on the trace.", "Range.", "V_min / V_max."), equation: "V_min … V_max", value: `${si(m.vmin, "V")} … ${si(m.vmax, "V")}` },
    { text: W(h, "Average voltage.", "Mean.", "V_avg."), equation: "V_avg", value: si(m.vavg, "V") },
    { text: W(h, "Effective (RMS) value.", "RMS (including DC).", "V_rms."), equation: "V_rms", value: si(m.vrms, "V") },
  );
  if (!r.complete) steps.push({ text: `The run stopped early (${r.cancelled ? "cancelled" : "failed"} at ${si(r.failedAt ?? 0, "s")}); only the computed part is described.`, value: "incomplete" });
  const ps = h.ctx.doc.parts;
  const Rs = ps.filter((p) => p.kind === "resistor");
  const Cs = ps.filter((p) => p.kind === "capacitor");
  const Ls = ps.filter((p) => p.kind === "inductor");
  let summary: string;
  const v0 = x[0];
  const vEnd = x[x.length - 1];
  const span = vEnd - v0;
  const stim = Object.values(tr.config.sources ?? {});
  const periodicStimulus = stim.some((w) => w.kind === "pulse" || w.kind === "sine") || stim.length === 0;
  if (m.period !== null && periodicStimulus) {
    steps.push({ text: W(h, "It repeats: time for one cycle.", "Period from rising crossings of the mean.", "T."), equation: "T", value: si(m.period, "s") }, { text: W(h, "Cycles per second.", "Frequency.", "f."), equation: "f = 1/T", value: si(m.frequency!, "Hz") }, { text: W(h, "Peak-to-peak swing.", "Peak-to-peak.", "V_pp."), equation: "V_pp", value: si(m.vpp, "V") });
    summary = W(h, `${net} is a repeating signal: ${si(m.frequency!, "Hz")}, swinging ${si(m.vpp, "V")} peak-to-peak around ${si(m.vavg, "V")}.`, `${net} is periodic: f = ${si(m.frequency!, "Hz")}, V_pp = ${si(m.vpp, "V")}, mean ${si(m.vavg, "V")} (${m.cycles} cycles measured).`, `${net}: periodic, f = ${si(m.frequency!, "Hz")}, V_pp = ${si(m.vpp, "V")}, V_avg = ${si(m.vavg, "V")}.`);
  } else if (Math.abs(span) > 1e-6 * Math.max(Math.abs(m.vmax), Math.abs(m.vmin), 1e-9)) {
    const level = v0 + (1 - Math.exp(-1)) * span;
    let t63: number | null = null;
    for (let k = 1; k < x.length; k++) {
      if ((x[k - 1] - level) * (x[k] - level) <= 0 && x[k] !== x[k - 1]) {
        t63 = t[k - 1] + ((level - x[k - 1]) / (x[k] - x[k - 1])) * (t[k] - t[k - 1]);
        break;
      }
    }
    const extreme = span > 0 ? m.vmax : m.vmin;
    const overshoot = (extreme - vEnd) / span;
    steps.push({ text: W(h, "Where it starts and where it ends up.", "Initial and final values.", "v(0), v(t_end)."), equation: "v(0) → v(t_end)", value: `${si(v0, "V")} → ${si(vEnd, "V")}` });
    if (overshoot > 0.01) {
      steps.push({ text: W(h, "It goes past the final value before settling: ringing.", "Overshoot beyond the final value.", "Overshoot."), equation: "(v_peak − v_final) / Δv", value: pct(overshoot) });
      const f0 = Ls.length === 1 && Cs.length === 1 ? 1 / (2 * Math.PI * Math.sqrt(numParam(Ls[0], "inductance") * numParam(Cs[0], "capacitance"))) : null;
      if (m.frequency !== null) steps.push({ text: W(h, "How fast it rings.", "Ringing (damped) frequency from the trace.", "f_d."), equation: "f_d = 1/T_ring", value: si(m.frequency, "Hz") });
      if (f0 !== null) steps.push({ text: W(h, `${Ls[0].ref} and ${Cs[0].ref} trade energy back and forth at about this frequency.`, "Undamped natural frequency of the LC pair.", "f₀."), equation: "f₀ = 1/(2π√(LC))", value: si(f0, "Hz") });
      summary = W(h, `${net} is the circuit's response to a sudden change: it shoots ${pct(overshoot)} past ${si(vEnd, "V")} and rings before settling, the sign of an inductor and capacitor exchanging energy with little resistance to damp it.`, `${net} is an underdamped step response: ${pct(overshoot)} overshoot, settling to ${si(vEnd, "V")} (second-order behaviour).`, `${net}: underdamped step response, overshoot ${pct(overshoot)}, final ${si(vEnd, "V")}.`);
    } else {
      if (t63 !== null) steps.push({ text: W(h, "Time to get 63 % of the way: one time constant for a simple RC or RL.", "Time to 63.2 % of the change (one τ for a first-order response).", "t₆₃."), equation: "v(t₆₃) = v(0) + 0.632·Δv", value: si(t63 - t[0], "s") });
      const tau = Rs.length === 1 && Cs.length === 1 && Ls.length === 0 ? numParam(Rs[0], "resistance") * numParam(Cs[0], "capacitance") : Rs.length === 1 && Ls.length === 1 && Cs.length === 0 ? numParam(Ls[0], "inductance") / numParam(Rs[0], "resistance") : null;
      if (tau !== null) steps.push({ text: W(h, "The time constant from the part values, for comparison.", `Time constant from ${Cs.length ? "R·C" : "L/R"}.`, "τ."), equation: Cs.length ? `τ = ${Rs[0].ref}·${Cs[0].ref}` : `τ = ${Ls[0].ref}/${Rs[0].ref}`, value: si(tau, "s") });
      summary = W(
        h,
        `${net} is a smooth approach from ${si(v0, "V")} to ${si(vEnd, "V")}: the exponential curve of a capacitor charging (or an inductor's current building up).${t63 !== null ? ` It gets 63 % of the way in ${si(t63 - t[0], "s")}.` : ""}`,
        `${net} is a first-order exponential response from ${si(v0, "V")} to ${si(vEnd, "V")}${t63 !== null ? `, τ ≈ ${si(t63 - t[0], "s")} from the trace` : ""}${tau !== null ? ` (part values give ${si(tau, "s")})` : ""}.`,
        `${net}: first-order, ${si(v0, "V")} → ${si(vEnd, "V")}${t63 !== null ? `, τ_meas = ${si(t63 - t[0], "s")}` : ""}${tau !== null ? `, τ = ${si(tau, "s")}` : ""}.`,
      );
    }
  } else {
    summary = W(h, `${net} stays at ${si(m.vavg, "V")}: nothing changes on it.`, `${net} is constant at ${si(m.vavg, "V")} over the run.`, `${net}: constant ${si(m.vavg, "V")}.`);
  }
  const srcParts = sources.map((s) => h.byRef.get(s)?.id).filter((id): id is string => !!id);
  return { summary, steps, highlights: { parts: srcParts, nets: [net] }, refs: refs(["capacitors-charging", "inductors"], componentsOf([...Cs, ...Ls])) };
}

// ---------- Entry point ----------

const HANDLERS: Readonly<Record<Exclude<Intent, "unsupported">, (h: H) => Body>> = {
  "led-not-on": ledNotOn,
  "simulation-fails": simulationFails,
  "node-voltage": nodeVoltage,
  "transistor-state": transistorState,
  "frequency-response": frequencyResponse,
  "resistor-change": resistorChange,
  "power-dissipation": powerDissipation,
  waveform,
};

export const UNSUPPORTED_MESSAGE =
  "The local engineering assistant (a deterministic rule engine, not a language model) cannot answer that. It answers these questions about the circuit in front of it, from its simulation results: " +
  SUPPORTED_QUESTIONS.join(" ");

/**
 * Answers a question about the circuit in `ctx`. Deterministic: the same question, context, level and focus give a
 * deep-equal answer. `level` changes wording and depth only; every number is the same at every level.
 */
export function ask(question: string, ctx: AssistContext, level: Level = "intermediate", focus: Focus = {}): Answer {
  const intent = classify(question);
  if (intent === "unsupported") return { intent, supported: false, summary: UNSUPPORTED_MESSAGE, steps: SUPPORTED_QUESTIONS.map((text) => ({ text })), highlights: { parts: [], nets: [] }, refs: refs() };
  const doc = ctx.doc;
  const h: H = {
    ctx,
    level,
    focus,
    q: question,
    nl: buildNetlist(doc),
    byId: new Map(doc.parts.map((p) => [p.id, p])),
    byRef: new Map(doc.parts.map((p) => [p.ref.toUpperCase(), p])),
    dc: dcOf(ctx),
  };
  const body = HANDLERS[intent](h);
  const parts = body.highlights.parts.filter((id) => h.byId.has(id));
  const extra: Refs = refs([], ctx.board ? [ctx.board] : []);
  return { intent, supported: true, ...body, highlights: { parts, nets: [...body.highlights.nets] }, refs: mergeRefs(body.refs, extra) };
}

