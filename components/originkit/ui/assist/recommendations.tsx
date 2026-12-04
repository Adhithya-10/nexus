"use client";

// Guided recommendations: the assistant's calculators (lib/nexus/assist/recommend.ts) with their inputs, assumptions,
// every calculation step and the standard-value choice. When a calculator is pointed at a part of the open circuit it
// returns a proposed change; this component only hands that proposal up (onPropose). Nothing is ever applied here.

import { useMemo, useState } from "react";

import { ledResistor, npnSwitch, powerDissipation, pullResistor, rcFilter, rcTiming, voltageDivider, type ProposedChange } from "@/lib/nexus/assist";
import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import type { ESeries } from "@/lib/nexus/eseries";
import { formatSI, parseQuantity } from "@/lib/nexus/units";

type Field = { readonly key: string; readonly label: string; readonly unit: string; readonly def: string; readonly optional?: boolean };
type Calc = {
  readonly id: string;
  readonly title: string;
  readonly fields: ReadonlyArray<Field>;
  /** Part kind whose value the result can be applied to. */
  readonly target?: "resistor";
  readonly run: (v: Record<string, number | undefined>, series: ESeries, target?: { doc: CircuitDoc; part: string }) => ReturnType<typeof ledResistor> | ReturnType<typeof voltageDivider> | ReturnType<typeof rcFilter> | ReturnType<typeof rcTiming> | ReturnType<typeof npnSwitch> | ReturnType<typeof powerDissipation> | ReturnType<typeof pullResistor>;
};

const CALCS: ReadonlyArray<Calc> = [
  {
    id: "led",
    title: "LED series resistor",
    target: "resistor",
    fields: [
      { key: "vs", label: "Supply V_S", unit: "V", def: "5" },
      { key: "vf", label: "LED forward voltage V_F", unit: "V", def: "2" },
      { key: "iF", label: "LED current I_F", unit: "A", def: "10m" },
    ],
    run: (v, series, target) => ledResistor({ vs: v.vs!, vf: v.vf!, iF: v.iF!, series, target }),
  },
  {
    id: "divider",
    title: "Voltage divider",
    fields: [
      { key: "vin", label: "Input V_in", unit: "V", def: "10" },
      { key: "vout", label: "Output V_out", unit: "V", def: "3.3" },
      { key: "rTotal", label: "Total R1 + R2", unit: "Ω", def: "10k", optional: true },
      { key: "load", label: "Load resistance", unit: "Ω", def: "", optional: true },
    ],
    run: (v, series) => voltageDivider({ vin: v.vin!, vout: v.vout!, rTotal: v.rTotal, load: v.load, series }),
  },
  {
    id: "rc",
    title: "RC low-pass filter",
    target: "resistor",
    fields: [
      { key: "fc", label: "Cut-off f_c", unit: "Hz", def: "1k" },
      { key: "c", label: "Capacitor C", unit: "F", def: "100n" },
    ],
    run: (v, series, target) => rcFilter({ kind: "low-pass", fc: v.fc, c: v.c, seriesR: series, target }),
  },
  {
    id: "timing",
    title: "RC timing",
    fields: [
      { key: "r", label: "Resistance R", unit: "Ω", def: "10k" },
      { key: "c", label: "Capacitance C", unit: "F", def: "100µ" },
      { key: "fraction", label: "Fraction of final value", unit: "", def: "0.9" },
    ],
    run: (v) => rcTiming({ r: v.r!, c: v.c!, fraction: v.fraction }),
  },
  {
    id: "npn",
    title: "NPN low-side switch",
    fields: [
      { key: "vcc", label: "Load supply V_CC", unit: "V", def: "5" },
      { key: "ic", label: "Load current I_C", unit: "A", def: "20m" },
      { key: "betaMin", label: "Minimum β (datasheet)", unit: "", def: "100" },
      { key: "vDrive", label: "Drive voltage (GPIO high)", unit: "V", def: "5" },
      { key: "overdrive", label: "Overdrive factor", unit: "", def: "2" },
    ],
    run: (v, series) => npnSwitch({ vcc: v.vcc!, ic: v.ic!, betaMin: v.betaMin!, vDrive: v.vDrive!, overdrive: v.overdrive, series }),
  },
  {
    id: "power",
    title: "Power dissipation",
    fields: [
      { key: "v", label: "Voltage across V", unit: "V", def: "9", optional: true },
      { key: "i", label: "Current I", unit: "A", def: "", optional: true },
      { key: "r", label: "Resistance R", unit: "Ω", def: "100", optional: true },
    ],
    run: (v) => powerDissipation({ v: v.v, i: v.i, r: v.r }),
  },
  {
    id: "pull",
    title: "Pull-up resistor",
    fields: [
      { key: "vdd", label: "Supply V_DD", unit: "V", def: "3.3" },
      { key: "iLeak", label: "Input leakage", unit: "A", def: "1µ", optional: true },
      { key: "iDrive", label: "Driver sink current at V_OL", unit: "A", def: "3m", optional: true },
      { key: "cBus", label: "Line capacitance", unit: "F", def: "", optional: true },
      { key: "riseTime", label: "Required rise time (10–90 %)", unit: "s", def: "", optional: true },
    ],
    run: (v, series) => pullResistor({ vdd: v.vdd!, kind: "pull-up", iLeak: v.iLeak, iDrive: v.iDrive, cBus: v.cBus, riseTime: v.riseTime, series }),
  },
];

const field = "h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)] outline-none focus-visible:border-[var(--accent)]";

export default function Recommendations({ doc, onPropose, compact = false }: { doc?: CircuitDoc; onPropose?: (c: ProposedChange) => void; compact?: boolean }) {
  const [id, setId] = useState(CALCS[0].id);
  const [series, setSeries] = useState<ESeries>("E24");
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [targetPart, setTargetPart] = useState("");
  const calc = CALCS.find((c) => c.id === id)!;
  const text = (f: Field) => values[id]?.[f.key] ?? f.def;
  const resistors = useMemo(() => (doc ? doc.parts.filter((p) => p.kind === "resistor") : []), [doc]);

  const parsed = useMemo(() => {
    const v: Record<string, number | undefined> = {};
    const bad: string[] = [];
    for (const f of calc.fields) {
      const t = (values[id]?.[f.key] ?? f.def).trim();
      if (!t) {
        if (!f.optional) bad.push(`${f.label} is required.`);
        continue;
      }
      const q = parseQuantity(t, f.unit || undefined);
      if (!q.ok) bad.push(`${f.label}: ${q.error}`);
      else v[f.key] = q.value;
    }
    return { v, bad };
  }, [calc, values, id]);

  const target = doc && calc.target && targetPart && resistors.some((r) => r.id === targetPart) ? { doc, part: targetPart } : undefined;
  const out = useMemo(() => (parsed.bad.length ? null : calc.run(parsed.v, series, target)), [parsed, calc, series, target]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[12px] text-[var(--muted)]">
          Calculation
          <select className={field} value={id} onChange={(e) => setId(e.target.value)}>
            {CALCS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="flex w-[110px] flex-col gap-1 text-[12px] text-[var(--muted)]">
          Standard series
          <select className={field} value={series} onChange={(e) => setSeries(e.target.value as ESeries)}>
            {(["E6", "E12", "E24", "E96"] as const).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <div className={`grid gap-2 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"}`}>
        {calc.fields.map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
            <span>
              {f.label}
              {f.unit ? ` (${f.unit})` : ""}
              {f.optional ? " · optional" : ""}
            </span>
            <input className={field} value={text(f)} inputMode="decimal" spellCheck={false} onChange={(e) => setValues((s) => ({ ...s, [id]: { ...s[id], [f.key]: e.target.value } }))} />
          </label>
        ))}
        {doc && calc.target && (
          <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
            Apply to (optional)
            <select className={field} value={targetPart} onChange={(e) => setTargetPart(e.target.value)}>
              <option value="">Calculation only</option>
              {resistors.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.ref}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {parsed.bad.length > 0 && (
        <ul className="m-0 list-none p-0 text-[12.5px] text-[#ff9aa2]" role="alert">
          {parsed.bad.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      )}
      {out && !out.ok && (
        <ul className="m-0 list-none p-0 text-[12.5px] text-[#ff9aa2]" role="alert">
          {out.errors.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      )}
      {out && out.ok && (
        <div className="flex flex-col gap-3">
          {out.standard && (
            <div className="rounded-[var(--radius-sm)] border border-[var(--accent)]/30 bg-[rgba(34,211,238,0.05)] px-3 py-2.5">
              <div className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--muted)]">{out.standard.series} choice</div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-[family-name:var(--font-mono)] text-[13px] tabular-nums text-[var(--fg)]">
                {out.standard.values.map((v) => (
                  <span key={v.name}>
                    {v.name} = <span className="text-[var(--accent)]">{fmt(v.value, v.unit)}</span> <span className="text-[var(--muted)]">(exact {fmt(v.exact, v.unit)})</span>
                  </span>
                ))}
              </div>
              <div className="mt-1 text-[12px] text-[var(--muted)]">
                {out.standard.resulting.label} = {fmt(out.standard.resulting.value, out.standard.resulting.unit)} for a target of {fmt(out.standard.resulting.target, out.standard.resulting.unit)} ({(out.standard.resulting.error * 100).toFixed(2)} %)
              </div>
            </div>
          )}
          <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[12.5px] leading-[1.5] text-[var(--fg)]">
            {out.steps.map((s, i) => (
              <li key={i}>
                {s.text}
                {s.equation && <code className="ml-1.5 rounded bg-[rgba(242,245,250,0.05)] px-1 font-[family-name:var(--font-mono)] text-[12px] text-[var(--gold)]">{s.equation}</code>}
                {s.value && <span className="ml-1.5 font-[family-name:var(--font-mono)] tabular-nums text-[var(--accent)]">= {s.value}</span>}
              </li>
            ))}
          </ol>
          <details className="text-[12px] text-[var(--muted)]">
            <summary className="cursor-pointer hover:text-[var(--fg)]">Assumptions ({out.assumptions.length})</summary>
            <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5">
              {out.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
              {out.notes.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </details>
          {out.proposed && onPropose && (
            <button
              type="button"
              onClick={() => onPropose(out.proposed!)}
              className="inline-flex h-8 w-fit cursor-pointer items-center rounded-[var(--radius-sm)] border border-[var(--accent)]/50 bg-[rgba(34,211,238,0.08)] px-3 text-[12.5px] text-[var(--fg)] hover:bg-[rgba(34,211,238,0.14)]"
            >
              Review: {out.proposed.title}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function fmt(v: number, unit: string): string {
  if (!Number.isFinite(v)) return "—";
  return unit ? formatSI(v, unit, 4).text : String(Number(v.toPrecision(4)));
}
