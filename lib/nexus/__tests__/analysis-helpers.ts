// Test fixtures for the analysis engine: the example circuits with their values set through the editor's own setParam.

import { deleteItems, setParam } from "../circuit/edit.ts";
import type { CircuitDoc } from "../circuit/model.ts";
import { templateById } from "../circuit/templates.ts";
import { acTemplateById } from "../circuit/templates-ac.ts";
import type { AnalysisSetup } from "../analysis/metrics.ts";

export function set(doc: CircuitDoc, ref: string, key: string, value: number): CircuitDoc {
  const p = doc.parts.find((x) => x.ref === ref);
  if (!p) throw new Error(`no part ${ref}`);
  const r = setParam(doc, p.id, key, value);
  if (!r.ok) throw new Error(r.message);
  return r.doc;
}

/** The "divider" example with V1 = vin, R1 = r1, R2 = r2; output net VOUT (between R1 and R2, R2 to ground). */
export function divider(vin = 10, r1 = 1000, r2 = 1000): CircuitDoc {
  let d = templateById("divider")!.build();
  d = set(d, "V1", "voltage", vin);
  d = set(d, "R1", "resistance", r1);
  d = set(d, "R2", "resistance", r2);
  return d;
}

/** The RC low-pass example: R1 in series, C1 to ground, output VOUT, with its own AC settings. */
export function rcLowpass(r = 1000, c = 1e-6): { doc: CircuitDoc; setup: AnalysisSetup; rRef: string; cRef: string } {
  const t = acTemplateById("ac-rc-lowpass")!;
  let doc = t.build();
  const rRef = doc.parts.find((p) => p.kind === "resistor")!.ref;
  const cRef = doc.parts.find((p) => p.kind === "capacitor")!.ref;
  doc = set(doc, rRef, "resistance", r);
  doc = set(doc, cRef, "capacitance", c);
  return { doc, setup: { ac: t.analysis }, rRef, cRef };
}

/** The same circuit without any ground symbol: every DC/AC solve fails with E-NOGND. */
export function withoutGround(doc: CircuitDoc): CircuitDoc {
  return deleteItems(doc, { parts: doc.parts.filter((p) => p.kind === "ground").map((p) => p.id) });
}

export const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
