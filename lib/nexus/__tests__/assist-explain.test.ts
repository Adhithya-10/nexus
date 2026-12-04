// The engineering assistant's ask(): each intent answered from the circuit's own simulation results, checked against
// the solvers directly; level changes wording only; out-of-scope questions are refused; output is deterministic.

import assert from "node:assert/strict";
import { test } from "node:test";

import { setParam } from "../circuit/edit.ts";
import { acTemplateById } from "../circuit/templates-ac.ts";
import { templateById } from "../circuit/templates.ts";
import { tranTemplateById } from "../circuit/templates-tran.ts";
import { solveAc } from "../sim/ac.ts";
import { solveDc } from "../sim/dc.ts";
import { solveTransient } from "../sim/transient.ts";
import { ask, circuitHealth, classify, diagnose, LOCAL_PROVIDER, PROVIDERS, si, suggestQuestions, type Answer } from "../assist/index.ts";
import { circuit } from "./circuit-helpers.ts";

const stepValue = (a: Answer, equation: string) => a.steps.find((s) => s.equation === equation)?.value;
const numbersOf = (a: Answer) => a.steps.map((s) => [s.equation ?? null, s.value ?? null]);

const reversedLed = () => circuit().add("V1", "vsource", { voltage: 5 }).add("R1", "resistor", { resistance: 330 }).add("D1", "led").w("V1.pos", "R1.1").w("R1.2", "D1.cathode").w("D1.anode", "V1.neg").gnd("V1.neg");

test("classifier: phrasings map to the intended intents; unknown questions are unsupported", () => {
  const cases: Array<[string, string]> = [
    ["Why is my LED not turning on?", "led-not-on"],
    ["why won't D1 light up", "led-not-on"],
    ["Why does the simulation fail?", "simulation-fails"],
    ["What is the voltage at VOUT?", "node-voltage"],
    ["Why is Q1 saturated?", "transistor-state"],
    ["What is the cutoff frequency?", "frequency-response"],
    ["What happens if I change R1?", "resistor-change"],
    ["Why is R1 getting so hot?", "power-dissipation"],
    ["What does this waveform represent?", "waveform"],
    ["Design me a 5G radio", "unsupported"],
    ["Write Arduino code for a weather station", "unsupported"],
  ];
  for (const [q, intent] of cases) assert.equal(classify(q), intent, q);
});

test("LED not on, reversed LED: reverse-bias evidence from the DC solution", () => {
  const c = reversedLed();
  const a = ask("why is my LED not turning on", { doc: c.doc });
  assert.equal(a.intent, "led-not-on");
  assert.equal(a.supported, true);
  const dc = solveDc(c.doc);
  assert.ok(dc.ok);
  const d1 = dc.parts.find((p) => p.ref === "D1")!;
  assert.ok(d1.v! < -4);
  assert.equal(stepValue(a, "V_AK = V_A − V_K"), si(d1.v!, "V"));
  assert.match(a.summary, /reverse-biased/);
  assert.ok(a.findings!.some((f) => f.code === "AS-REVERSED"));
  assert.ok(a.highlights.parts.includes(c.id("D1")));
  assert.ok(a.refs.lessons.includes("diodes-leds"));
});

test("LED not on, working LED template: the model says it lights, and the answer says the cause is outside the model", () => {
  const a = ask("why is my LED not turning on", { doc: templateById("led-resistor")!.build() });
  assert.match(a.summary, /model predicts it lights/);
  assert.equal(a.findings!.length, 0);
});

test("voltage at VOUT on the divider template: the solved value, with a matching hand calculation", () => {
  const doc = templateById("divider")!.build();
  const a = ask("what is the voltage at VOUT", { doc });
  const dc = solveDc(doc);
  assert.ok(dc.ok);
  const v = dc.nodes.find((n) => n.net === "VOUT")!.v!;
  assert.ok(Math.abs(v - (9 * 4700) / 14700) < 1e-9);
  assert.equal(stepValue(a, "V(VOUT)"), si(v, "V"));
  assert.equal(a.summary, `V(VOUT) = ${si(v, "V")} (DC operating point).`);
  const hand = a.steps.find((s) => s.equation?.startsWith("V = ("));
  assert.equal(hand?.value, "2.878 V");
  assert.deepEqual(a.highlights.nets, ["VOUT"]);
});

test("transistor on the NPN LED switch: saturation, with V_CE and the β_F·I_B > I_C evidence from the DC solution", () => {
  const doc = templateById("npn-led-switch")!.build();
  const a = ask("why is Q1 saturated?", { doc });
  const dc = solveDc(doc);
  assert.ok(dc.ok);
  const t = dc.parts.find((p) => p.ref === "Q1")!.transistor!;
  assert.equal(t.type, "bjt");
  assert.equal(t.region, "saturation");
  if (t.type !== "bjt") return;
  assert.equal(stepValue(a, "V_CE"), si(t.vce, "V"));
  assert.equal(stepValue(a, "β_F·I_B"), si(200 * t.ib, "A"));
  assert.ok(200 * t.ib > t.ic);
  assert.match(a.summary, /saturation/);
  assert.ok(a.refs.components.includes("bjt-2n3904"));
});

test("level changes wording only: identical equations and values, different text", () => {
  for (const [q, doc] of [
    ["why is Q1 saturated?", templateById("npn-led-switch")!.build()],
    ["what is the voltage at VOUT", templateById("divider")!.build()],
    ["why is my LED not turning on", reversedLed().doc],
  ] as const) {
    const b = ask(q, { doc }, "beginner");
    const i = ask(q, { doc }, "intermediate");
    const p = ask(q, { doc }, "professional");
    assert.deepEqual(numbersOf(b), numbersOf(i));
    assert.deepEqual(numbersOf(b), numbersOf(p));
    assert.notEqual(b.summary, p.summary);
    assert.notDeepEqual(b.steps.map((s) => s.text), p.steps.map((s) => s.text));
  }
});

test("out-of-scope question: supported false, says it is a rule engine and lists what it can answer", () => {
  const a = ask("design me a 5G radio", { doc: templateById("divider")!.build() });
  assert.equal(a.intent, "unsupported");
  assert.equal(a.supported, false);
  assert.match(a.summary, /not a language model/);
  assert.ok(a.steps.length >= 8);
});

test("deterministic: the same question and context give deep-equal answers", () => {
  const doc = templateById("npn-led-switch")!.build();
  for (const q of ["why is Q1 saturated?", "what happens if I change R1?", "which part dissipates the most power?"]) assert.deepEqual(ask(q, { doc }, "beginner"), ask(q, { doc: structuredClone(doc) }, "beginner"));
});

test("effect of changing R2 on the divider: a real re-solve at ×0.5 and ×2", () => {
  const doc = templateById("divider")!.build();
  const a = ask("what happens if I change R2?", { doc });
  assert.equal(a.intent, "resistor-change");
  const r2 = doc.parts.find((p) => p.ref === "R2")!;
  const half = solveDc(setParam(doc, r2.id, "resistance", 2350).doc);
  const dbl = solveDc(setParam(doc, r2.id, "resistance", 9400).doc);
  assert.ok(half.ok && dbl.ok);
  const vh = half.nodes.find((n) => n.net === "VOUT")!.v!;
  const vd = dbl.nodes.find((n) => n.net === "VOUT")!.v!;
  assert.ok(Math.abs(vh - (9 * 2350) / 12350) < 1e-9);
  const row = a.steps.find((s) => s.equation === "V(VOUT)")!;
  assert.equal(row.value, `2.878 V → ${si(vh, "V")} (×0.5), ${si(vd, "V")} (×2)`);
});

test("effect of changing a resistor reports findings the change would create (LED over-current at ×0.5 of 47 Ω)", () => {
  const doc0 = templateById("led-resistor")!.build();
  const r1 = doc0.parts.find((p) => p.ref === "R1")!;
  const doc = setParam(doc0, r1.id, "resistance", 100).doc;
  const a = ask("what if I decrease R1", { doc });
  assert.ok(a.findings!.some((f) => f.code === "AS-LED-OVERCURRENT"), a.steps.map((s) => s.value).join(" | "));
});

test("frequency response of the RC low-pass template: measured corner from the AC result vs 1/(2πRC)", () => {
  const tpl = acTemplateById("ac-rc-lowpass")!;
  const doc = tpl.build();
  const result = solveAc(doc, tpl.analysis);
  const a = ask("what sets the cutoff frequency?", { doc, ac: { config: tpl.analysis, result, out: "VOUT" } });
  assert.equal(a.intent, "frequency-response");
  const analytic = stepValue(a, "f_c = 1 / (2π·R1·C1)");
  assert.equal(analytic, si(1 / (2 * Math.PI * 1e-3), "Hz"));
  const measured = a.steps.find((s) => s.equation === "|H| = passband − 3.010 dB")!.value!;
  assert.ok(Math.abs(parseFloat(measured) - 159.1549) < 0.2, measured);
  assert.match(a.summary, /Low-pass/);
  assert.ok(a.highlights.parts.length === 2);
});

test("frequency response with no AC result runs its own sweep; series RLC peak matches 1/(2π√(LC)) and Q = 10", () => {
  const doc = acTemplateById("ac-series-rlc")!.build();
  const a = ask("what is the resonant frequency?", { doc });
  assert.match(a.steps[0].text, /ran a log sweep/);
  assert.equal(stepValue(a, "f₀ = 1 / (2π·√(L1·C1))"), "1.592 kHz");
  assert.equal(stepValue(a, "Q = f_peak / BW"), "9.999");
});

test("power: 100 Ω across 9 V dissipates 810 mW against a 250 mW rating", () => {
  const c = circuit().add("V1", "vsource", { voltage: 9 }).add("R1", "resistor", { resistance: 100 }).w("V1.pos", "R1.1").w("R1.2", "V1.neg").gnd("V1.neg");
  const a = ask("why is R1 getting hot?", { doc: c.doc });
  assert.equal(a.intent, "power-dissipation");
  assert.match(a.summary, /810 mW, above its 250 mW rating/);
  assert.ok(a.findings!.some((f) => f.code === "AS-R-POWER"));
});

test("waveform: RC charge is first-order with τ from the trace near R·C; RLC step shows overshoot and ringing", () => {
  const t = tranTemplateById("tran-rc-charge")!;
  const doc = t.build();
  const result = solveTransient(doc, t.analysis);
  const a = ask("what does this waveform represent?", { doc, tran: { config: t.analysis, result } });
  assert.match(a.summary, /first-order/);
  const t63 = a.steps.find((s) => s.equation === "v(t₆₃) = v(0) + 0.632·Δv")!.value!;
  assert.ok(Math.abs(parseFloat(t63) - 1000) / 1000 < 0.02, t63);
  const t2 = tranTemplateById("tran-rlc-step")!;
  const d2 = t2.build();
  const r2 = solveTransient(d2, t2.analysis);
  const b = ask("what does this waveform represent?", { doc: d2, tran: { config: t2.analysis, result: r2, net: "VC" } });
  assert.match(b.summary, /underdamped/);
  assert.ok(stepValue(b, "(v_peak − v_final) / Δv"));
  assert.equal(stepValue(b, "f₀ = 1/(2π√(LC))"), "1.592 kHz");
});

test("waveform question without a transient result says to run one (no invented trace)", () => {
  const a = ask("what does this waveform represent?", { doc: templateById("divider")!.build() });
  assert.equal(a.supported, true);
  assert.match(a.summary, /run a transient analysis first/);
  assert.equal(a.steps.length, 0);
});

test("why does the simulation fail: missing ground is the blocking error", () => {
  const c = circuit().add("V1", "vsource").add("R1", "resistor").w("V1.pos", "R1.1").w("R1.2", "V1.neg");
  const a = ask("why does my simulation fail?", { doc: c.doc });
  assert.equal(a.intent, "simulation-fails");
  assert.deepEqual(a.findings!.map((f) => f.code), ["E-NOGND"]);
});

test("provider: only the local deterministic provider exists, and it returns ask()'s answer", async () => {
  assert.equal(PROVIDERS.length, 1);
  assert.equal(LOCAL_PROVIDER.kind, "local-rules");
  assert.equal(LOCAL_PROVIDER.label, "Local engineering assistant (deterministic rules)");
  assert.equal(LOCAL_PROVIDER.available(), true);
  assert.ok(!PROVIDERS.some((p) => p.kind === "language-model"));
  const doc = templateById("divider")!.build();
  assert.deepEqual(await LOCAL_PROVIDER.answer("what is the voltage at VOUT", { doc }, "beginner"), ask("what is the voltage at VOUT", { doc }, "beginner"));
});

test("health: counts by severity and certainty, lesson ids, and never the word 'safe'", () => {
  const bad = circuit().add("V1", "vsource", { voltage: 5 }).add("D1", "led").w("V1.pos", "D1.anode").w("D1.cathode", "V1.neg").gnd("V1.neg").doc;
  const h = circuitHealth({ doc: bad });
  assert.equal(h.status, "errors");
  assert.equal(h.counts.error, 1);
  assert.equal(h.certainty.confirmed, 1);
  assert.equal(h.lessons[0], "diodes-leds");
  const clean = circuitHealth({ doc: templateById("divider")!.build() });
  assert.equal(clean.status, "clear");
  assert.equal(clean.statusText, "No issues found by the implemented checks");
  for (const x of [h, clean]) assert.doesNotMatch(`${x.statusText} ${x.disclaimer}`.replace(/Not a safety assessment/, ""), /\bsafe\b/i);
  assert.deepEqual(h.findings, diagnose({ doc: bad }));
});

test("suggested questions: only what applies to this circuit, named after its parts, each classified as intended", () => {
  const led = templateById("led-resistor")!.build();
  const qs = suggestQuestions(led);
  assert.ok(qs.includes("Why is D1 not turning on?"));
  assert.ok(qs.includes("What happens if I change R1?"));
  assert.ok(!qs.some((q) => /Q\d|operating region/.test(q)), "no transistor question without a transistor");
  assert.ok(!qs.some((q) => /cut-off/.test(q)), "no frequency question without a C or L");
  assert.ok(!qs.includes("Why does the simulation fail?"));
  const npn = templateById("npn-led-switch")!.build();
  assert.ok(suggestQuestions(npn).some((q) => /operating region is Q1/.test(q)));
  const rc = acTemplateById("ac-rc-lowpass")!.build();
  assert.ok(suggestQuestions(rc, { hasTran: true, dcFailed: true }).includes("What sets the frequency response / cut-off?"));
  const expected: Record<string, string> = { fail: "simulation-fails", "not turning": "led-not-on", region: "transistor-state", "voltage at": "node-voltage", "cut-off": "frequency-response", change: "resistor-change", power: "power-dissipation", waveform: "waveform" };
  for (const doc of [led, npn, rc]) {
    for (const q of suggestQuestions(doc, { hasTran: true, dcFailed: true })) {
      const key = Object.keys(expected).find((k) => q.includes(k))!;
      assert.equal(classify(q), expected[key], q);
    }
  }
  assert.deepEqual(suggestQuestions({ ...led, parts: [], links: [] }), []);
});
