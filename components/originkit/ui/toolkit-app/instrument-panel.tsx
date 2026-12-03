"use client";

// One Toolkit instrument as a machined panel: inputs with unit selectors on the left, the live schematic and
// readouts on the right, then the formula, the worked steps and the assumptions. All maths lives in
// lib/nexus/toolkit; this file only edits typed text and shows what the definition computes.

import { useId, useMemo } from "react";

import { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { Assumptions, CopyButton, Equation, QuantityField, ResetButton, Segmented } from "@/components/originkit/ui/shell/controls";
import { IconClose } from "@/components/originkit/ui/shell/icons";
import { usePrefs } from "@/components/originkit/ui/shell/store";
import {
  COLOURS,
  DIGIT_COLOURS,
  MULTIPLIER_COLOURS,
  TEMPCO_COLOURS,
  TOLERANCE_COLOURS,
  type BandColour,
} from "@/lib/nexus/colour-code";
import { CALCULATOR_GROUPS, CALCULATORS } from "@/lib/nexus/registry";
import {
  baseSymbol,
  choicesOf,
  displayUnit,
  evaluate,
  formatOutput,
  formulasFor,
  isActive,
  NO_PREFIX,
  stateFromExample,
  sub,
  summarize,
  unitByLabel,
  type BandsInput,
  type CalculatorDef,
  type ChoiceInput,
  type FieldError,
  type FieldValue,
  type ListInput,
  type NumberInput,
  type Output,
  type ToolState,
} from "@/lib/nexus/toolkit";
import { formatSI } from "@/lib/nexus/units";
import ToolDiagram from "./diagrams";

const MONO = "font-[family-name:var(--font-mono)]";

// ---------- Fields ----------

function NumberField({ spec, value, onChange, error }: { spec: NumberInput; value: FieldValue; onChange: (v: FieldValue) => void; error?: string }) {
  const unit = unitByLabel(spec.units, value.unit);
  return (
    <QuantityField
      label={`${spec.label} · ${spec.symbol}`}
      text={value.text}
      onText={(text) => onChange({ ...value, text })}
      unit={unit}
      units={spec.units}
      onUnit={(u) => onChange({ ...value, unit: u.label })}
      symbol={baseSymbol(spec.quantity)}
      error={error}
      hint={spec.hint}
    />
  );
}

function ListField({ spec, rows, onChange, errors }: { spec: ListInput; rows: ReadonlyArray<FieldValue>; onChange: (rows: FieldValue[]) => void; errors: ReadonlyArray<FieldError> }) {
  const listError = errors.find((e) => e.key === spec.key)?.message;
  const noun = spec.quantity === "capacitance" ? "capacitor" : "resistor";
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-[var(--space-3)] border-0 p-0">
      <legend className="mb-[var(--space-2)] flex w-full items-baseline justify-between text-[13px] text-[var(--muted)]">
        <span>{spec.label}</span>
        <span className={`${MONO} text-[11px]`}>{rows.length} / {spec.maxItems}</span>
      </legend>
      <div className="flex flex-col gap-[var(--space-3)]">
        {rows.map((row, k) => {
          const unit = unitByLabel(spec.units, row.unit);
          const sym = `${spec.itemSymbol}${sub(k + 1)}`;
          return (
            <div key={k} className="flex min-w-0 items-start gap-[var(--space-2)]">
              <div className="min-w-0 flex-1">
                <QuantityField
                  label={sym}
                  text={row.text}
                  onText={(text) => onChange(rows.map((r, j) => (j === k ? { ...r, text } : r)))}
                  unit={unit}
                  units={spec.units}
                  onUnit={(u) => onChange(rows.map((r, j) => (j === k ? { ...r, unit: u.label } : r)))}
                  symbol={baseSymbol(spec.quantity)}
                  error={errors.find((e) => e.key === `${spec.key}.${k}`)?.message}
                />
              </div>
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, j) => j !== k))}
                disabled={rows.length <= spec.minItems}
                aria-label={`Remove ${sym}`}
                title={rows.length <= spec.minItems ? `At least ${spec.minItems} needed` : `Remove ${sym}`}
                className="mt-[26px] inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <IconClose width={16} height={16} />
              </button>
            </div>
          );
        })}
      </div>
      {listError && (
        <span role="alert" className="text-[12px] text-[var(--gold)]">
          {listError}
        </span>
      )}
      <button
        type="button"
        onClick={() => onChange([...rows, rows[rows.length - 1] ?? spec.default[0]])}
        disabled={rows.length >= spec.maxItems}
        className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-dashed border-[var(--border)] bg-transparent text-[13px] text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <span aria-hidden="true" className="text-[16px] leading-none">+</span> Add {noun}
      </button>
    </fieldset>
  );
}

function ChoiceField({ spec, value, onChange }: { spec: ChoiceInput; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const compact = spec.options.length <= 6 && spec.options.every((o) => o.label.length <= 18);
  if (compact && spec.options.length > 3) {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[13px] text-[var(--muted)]">{spec.label}</span>
        <div role="group" aria-label={spec.label} className="nx-seg grid! w-full grid-cols-2 rounded-[var(--radius-md)]! @xs/inputs:grid-cols-3">
          {spec.options.map((o) => (
            <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className="h-9! px-2! normal-case! tracking-[0.04em]!">
              {o.label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (compact) {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-[13px] text-[var(--muted)]">{spec.label}</span>
        <Segmented label={spec.label} value={value} options={spec.options.map((o) => ({ v: o.value, label: o.label }))} onChange={onChange} size="sm" />
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] text-[var(--muted)]">
        {spec.label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="nx-field cursor-pointer pr-3! text-[15px]!">
        {spec.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const BAND_SETS: Record<number, ReadonlyArray<{ role: string; colours: ReadonlyArray<BandColour> }>> = {
  4: [
    { role: "1st digit", colours: DIGIT_COLOURS },
    { role: "2nd digit", colours: DIGIT_COLOURS },
    { role: "Multiplier", colours: MULTIPLIER_COLOURS },
    { role: "Tolerance", colours: TOLERANCE_COLOURS },
  ],
  5: [
    { role: "1st digit", colours: DIGIT_COLOURS },
    { role: "2nd digit", colours: DIGIT_COLOURS },
    { role: "3rd digit", colours: DIGIT_COLOURS },
    { role: "Multiplier", colours: MULTIPLIER_COLOURS },
    { role: "Tolerance", colours: TOLERANCE_COLOURS },
  ],
  6: [
    { role: "1st digit", colours: DIGIT_COLOURS },
    { role: "2nd digit", colours: DIGIT_COLOURS },
    { role: "3rd digit", colours: DIGIT_COLOURS },
    { role: "Multiplier", colours: MULTIPLIER_COLOURS },
    { role: "Tolerance", colours: TOLERANCE_COLOURS },
    { role: "Tempco", colours: TEMPCO_COLOURS },
  ],
};

function resizeBands(bs: BandColour[], n: number): BandColour[] {
  const cur = bs.length;
  if (n === cur) return bs;
  const digits = bs.slice(0, cur === 4 ? 2 : 3);
  const mult = bs[cur === 4 ? 2 : 3];
  const tol = bs[cur === 4 ? 3 : 4];
  const tc = cur === 6 ? bs[5] : "brown";
  const d = n === 4 ? digits.slice(0, 2) : digits.length === 2 ? [...digits, "black" as BandColour] : digits;
  // Keep the value when going 4 → 5 (an extra 0 digit means one less decade of multiplier).
  let m = mult;
  if (cur === 4 && n !== 4) {
    const exp = (COLOURS[mult].multiplierExp ?? 0) - 1;
    m = exp === -1 ? "gold" : exp === -2 ? "silver" : exp >= 0 ? DIGIT_COLOURS[exp] : "silver";
  } else if (cur !== 4 && n === 4) {
    const exp = (COLOURS[mult].multiplierExp ?? 0) + 1;
    m = exp === -1 ? "gold" : exp <= 9 ? DIGIT_COLOURS[Math.max(exp, 0)] : "white";
  }
  return n === 6 ? [...d, m, tol, tc] : [...d, m, tol];
}

function BandsField({ spec, value, onChange, error }: { spec: BandsInput; value: string; onChange: (v: string) => void; error?: string }) {
  const bs = value.split(",") as BandColour[];
  const n = bs.length === 5 || bs.length === 6 ? bs.length : 4;
  const set = BAND_SETS[n];
  const baseId = useId();
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-[var(--space-3)] border-0 p-0">
      <legend className="mb-[var(--space-2)] text-[13px] text-[var(--muted)]">{spec.label}</legend>
      <Segmented
        label="Number of bands"
        value={String(n)}
        options={[{ v: "4", label: "4-band" }, { v: "5", label: "5-band" }, { v: "6", label: "6-band" }]}
        onChange={(c) => onChange(resizeBands(bs.slice(0, n), Number(c)).join(","))}
        size="sm"
      />
      <div className="grid grid-cols-1 gap-[var(--space-2)] min-[420px]:grid-cols-2">
        {set.map((slot, k) => {
          const id = `${baseId}-${k}`;
          const cur = slot.colours.includes(bs[k]) ? bs[k] : slot.colours[0];
          return (
            <div key={k} className="flex min-w-0 flex-col gap-1">
              <label htmlFor={id} className={`${MONO} text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]`}>
                {k + 1} · {slot.role}
              </label>
              <div className="relative">
                <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 rounded-[3px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.25)]" style={{ background: cur === "none" ? "repeating-linear-gradient(45deg,#3a4864 0 2px,transparent 2px 5px)" : COLOURS[cur].hex }} />
                <select
                  id={id}
                  value={cur}
                  onChange={(e) => onChange(bs.slice(0, n).map((b, j) => (j === k ? (e.target.value as BandColour) : b)).join(","))}
                  className="nx-field cursor-pointer pl-9! pr-3! text-[14px]!"
                >
                  {slot.colours.map((c) => (
                    <option key={c} value={c}>
                      {bandOptionLabel(c, slot.role)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
      {error && (
        <span role="alert" className="text-[12px] text-[var(--gold)]">
          {error}
        </span>
      )}
    </fieldset>
  );
}

function bandOptionLabel(c: BandColour, role: string): string {
  const info = COLOURS[c];
  if (role.includes("digit")) return `${info.name} · ${info.digit}`;
  if (role === "Multiplier") return `${info.name} · ×${formatSI(10 ** (info.multiplierExp ?? 0), "", 3, { trim: true }).text}`;
  if (role === "Tolerance") return `${info.name} · ±${+((info.tolerance ?? 0) * 100).toPrecision(3)} %`;
  return `${info.name} · ${info.tempco} ppm/K`;
}

// ---------- Readouts ----------

function OutReadout({ o, digits }: { o: Output; digits: number }) {
  let value: string, unit = "";
  if (o.text !== undefined) value = o.text;
  else {
    const f = formatSI(o.value, o.unit, digits, { prefix: !NO_PREFIX.has(o.unit) });
    value = o.value === Number.POSITIVE_INFINITY ? "∞" : f.value;
    unit = o.value === Number.POSITIVE_INFINITY ? o.unit : f.unit;
  }
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-md)] border px-[var(--space-4)] py-[var(--space-3)] ${o.primary ? "border-[rgba(34,211,238,0.3)] bg-[rgba(34,211,238,0.045)] @xs/display:col-span-2" : "border-[var(--border)] bg-[#03060c]"}`}>
      <span className={`${MONO} text-[12px] tracking-[0.04em] text-[var(--muted)]`}>{o.label}</span>
      <span className={`${MONO} break-words tabular-nums leading-[1.1] ${o.primary ? "text-[clamp(28px,3vw,38px)] text-[var(--accent)]" : o.text !== undefined ? "text-[16px] text-[var(--fg)]" : "text-[20px] text-[var(--fg)]"}`}>
        {value}
        {unit && <span className={`ml-1.5 ${o.primary ? "text-[0.5em]" : "text-[0.7em]"} text-[var(--muted)]`}>{unit}</span>}
      </span>
    </div>
  );
}

// ---------- Panel ----------

export type PanelProps = {
  def: CalculatorDef;
  state: ToolState;
  onState: (s: ToolState) => void;
  onReset: () => void;
};

export default function InstrumentPanel({ def, state, onState, onReset }: PanelProps) {
  const [prefs] = usePrefs();
  const digits = prefs.digits;
  const headingId = useId();
  const { si, result } = useMemo(() => evaluate(def, state, { digits }), [def, state, digits]);
  const c = choicesOf(def.inputs, si);
  const errors = result.ok ? [] : result.errors;
  const visible = def.inputs.filter((i) => isActive(i, c));
  const fieldKeys = new Set(visible.flatMap((i) => (i.kind === "list" ? [i.key, ...((state.lists[i.key] ?? []).map((_, k) => `${i.key}.${k}`))] : [i.key])));
  const general = errors.filter((e) => !fieldKeys.has(e.key));
  const errorOf = (key: string) => errors.find((e) => e.key === key)?.message;
  const formulas = formulasFor(def, si);
  const copyText = summarize(def, si, result, digits);
  const channel = CALCULATORS.findIndex((x) => x.id === def.id) + 1;
  const groupLabel = CALCULATOR_GROUPS.find((g) => g.id === def.group)?.label ?? def.group;
  const exampleKey = (s: ToolState) => JSON.stringify([s.fields, s.lists, s.choices]);
  const currentKey = exampleKey(state);

  const setField = (key: string, v: FieldValue) => onState({ ...state, fields: { ...state.fields, [key]: v } });
  const setList = (key: string, rows: FieldValue[]) => onState({ ...state, lists: { ...state.lists, [key]: rows } });
  const setChoice = (key: string, v: string) => onState({ ...state, choices: { ...state.choices, [key]: v } });

  const choices = visible.filter((i): i is ChoiceInput => i.kind === "choice");
  const numbers = visible.filter((i): i is NumberInput => i.kind === "number");
  const lists = visible.filter((i): i is ListInput => i.kind === "list");
  const bandInputs = visible.filter((i): i is BandsInput => i.kind === "bands");

  return (
    <section aria-labelledby={headingId} className="instrument @container/panel relative overflow-hidden">
      {/* Bezel */}
      <div className="relative flex flex-wrap items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] bg-[linear-gradient(180deg,rgba(242,245,250,0.04),rgba(242,245,250,0))] px-[var(--space-5)] py-[var(--space-3)]">
        <Screw className="left-2 top-2" />
        <Screw className="right-2 top-2" />
        <div className="flex min-w-0 items-center gap-[var(--space-3)]">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${result.ok ? "bg-[var(--accent)] shadow-[0_0_10px_rgba(34,211,238,0.8)]" : "bg-[var(--gold)] shadow-[0_0_10px_rgba(212,166,74,0.7)]"}`}
          />
          <h2 id={headingId} className={`${MONO} m-0 truncate text-[12px] font-normal uppercase tracking-[0.14em] text-[var(--fg)]`}>
            CH {String(channel).padStart(2, "0")} · {def.title}
          </h2>
          <span className={`${MONO} hidden text-[11px] uppercase tracking-[0.12em] text-[var(--muted)] sm:inline`}>{groupLabel}</span>
        </div>
        <div className="flex flex-wrap gap-[var(--space-2)]">
          <ResetButton onReset={onReset} />
          <CopyButton text={copyText} />
        </div>
      </div>

      <div className="grid @xl/panel:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Inputs */}
        <div className="@container/inputs flex min-w-0 flex-col gap-[var(--space-5)] border-b border-[var(--border)] p-[var(--space-4)] sm:p-[var(--space-5)] @xl/panel:border-r @xl/panel:border-b-0">
          <span className="label">Inputs</span>
          {choices.map((i) => (
            <ChoiceField key={i.key} spec={i} value={c[i.key]} onChange={(v) => setChoice(i.key, v)} />
          ))}
          {bandInputs.map((i) => (
            <BandsField key={i.key} spec={i} value={c[i.key]} onChange={(v) => setChoice(i.key, v)} error={errorOf(i.key)} />
          ))}
          {numbers.length > 0 && (
            <div className="grid gap-[var(--space-4)] @sm/inputs:grid-cols-2">
              {numbers.map((i) => (
                <NumberField key={i.key} spec={i} value={state.fields[i.key] ?? i.default} onChange={(v) => setField(i.key, v)} error={errorOf(i.key)} />
              ))}
            </div>
          )}
          {lists.map((i) => (
            <ListField key={i.key} spec={i} rows={state.lists[i.key] ?? i.default} onChange={(rows) => setList(i.key, rows)} errors={errors} />
          ))}

          <div className="flex flex-col gap-[var(--space-2)] border-t border-[var(--border)] pt-[var(--space-4)]">
            <span className={`${MONO} text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]`}>Presets</span>
            <div role="group" aria-label="Example presets" className="flex flex-wrap gap-[var(--space-2)]">
              {def.examples.map((ex) => {
                const on = exampleKey(stateFromExample(def, ex)) === currentKey;
                return (
                  <button
                    key={ex.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onState(stateFromExample(def, ex))}
                    className={`${MONO} inline-flex min-h-8 cursor-pointer items-center rounded-[var(--radius-pill)] border px-3 py-1 text-[12px] transition-colors ${
                      on ? "border-[rgba(34,211,238,0.5)] bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "border-[var(--border)] text-[var(--muted)] hover:border-[#2a3550] hover:text-[var(--fg)]"
                    }`}
                  >
                    {ex.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Display */}
        <div className="@container/display flex min-w-0 flex-col gap-[var(--space-4)] p-[var(--space-4)] sm:p-[var(--space-5)]">
          <figure className="screen m-0 overflow-hidden">
            <div className="flex items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-2)]">
              <figcaption className={`${MONO} truncate text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]`}>Schematic · live</figcaption>
              <span className={`${MONO} shrink-0 text-[11px] tracking-[0.08em] ${result.ok ? "text-[var(--accent)]" : "text-[var(--gold)]"}`}>{result.ok ? "READING" : "NO READING"}</span>
            </div>
            <div className="nx-graticule relative px-[var(--space-2)] py-[var(--space-3)]" style={{ backgroundImage: "radial-gradient(circle,rgba(154,164,182,0.1) 1px,transparent 1.2px)", backgroundSize: "20px 20px" }}>
              <ToolDiagram id={def.id} si={si} result={result} />
            </div>
          </figure>

          <div aria-live="polite" className="flex flex-col gap-[var(--space-3)]">
            {result.ok ? (
              <div className="grid gap-[var(--space-3)] @xs/display:grid-cols-2">
                {result.outputs.map((o) => (
                  <OutReadout key={o.key} o={o} digits={digits} />
                ))}
              </div>
            ) : (
              <div className="rounded-[var(--radius-md)] border border-[rgba(212,166,74,0.35)] bg-[rgba(212,166,74,0.06)] px-[var(--space-4)] py-[var(--space-3)]">
                <div className={`${MONO} mb-1 text-[11px] uppercase tracking-[0.12em] text-[var(--gold)]`}>No reading</div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px] leading-[1.5] text-[var(--fg)]">
                  {(general.length > 0 ? general : errors).map((e) => (
                    <li key={e.key + e.message}>{general.length > 0 ? e.message : `${labelFor(def, e.key)}: ${e.message}`}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.ok &&
              result.notes.map((n) => (
                <p key={n.text} className={`m-0 flex gap-2 text-[13px] leading-[1.5] ${n.tone === "warn" ? "text-[var(--fg)]" : "text-[var(--muted)]"}`}>
                  <span aria-hidden="true" className={`mt-[7px] inline-block size-1.5 shrink-0 rounded-full ${n.tone === "warn" ? "bg-[var(--gold)]" : "bg-[var(--accent-2)]"}`} />
                  <span>
                    {n.tone === "warn" && <span className="sr-only">Warning: </span>}
                    {n.text}
                  </span>
                </p>
              ))}
          </div>
        </div>
      </div>

      {/* Working */}
      <div className="grid gap-[var(--space-5)] border-t border-[var(--border)] p-[var(--space-4)] sm:p-[var(--space-5)] @2xl/panel:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
          <div className="flex flex-col gap-[var(--space-2)]">
            <span className="label">Formula</span>
            {formulas.map((f) => (
              <Equation key={f}>{f}</Equation>
            ))}
          </div>
          <div className="flex flex-col gap-[var(--space-2)]">
            <span className="label">Step by step</span>
            {result.ok ? (
              <ol className="m-0 flex list-none flex-col gap-[var(--space-2)] p-0">
                {result.steps.map((s, k) => (
                  <li key={k} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-[var(--space-2)] rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)]">
                    <span className={`${MONO} row-span-2 pt-[2px] text-[12px] text-[var(--muted)]`}>{String(k + 1).padStart(2, "0")}</span>
                    <span className="text-[13px] text-[var(--muted)]">{s.text}</span>
                    <span className={`${MONO} min-w-0 break-words text-[14px] leading-[1.55] text-[var(--fg)]`}>
                      {s.expr} <span className="text-[var(--muted)]">=</span> <span className="text-[var(--accent)]">{s.result}</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="m-0 text-[13px] text-[var(--muted)]">Fix the highlighted input to see the working.</p>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
          <Assumptions items={def.assumptions} />
        </div>
      </div>

      <Inspector>
        <InspectorSection title={`Outputs · ${def.title}`}>
          {result.ok ? (
            result.outputs.map((o) => <PropRow key={o.key} label={o.label} value={formatOutput(o, digits)} accent={o.primary} />)
          ) : (
            <p className="m-0 text-[13px] text-[var(--gold)]">No reading: {errors[0]?.message}</p>
          )}
        </InspectorSection>
        <InspectorSection title="Inputs (SI)">
          {visible.map((i) => {
            if (i.kind === "number") {
              const x = si[i.key];
              return <PropRow key={i.key} label={i.symbol} value={typeof x === "number" && Number.isFinite(x) ? siText(x, displayUnit(i)) : x === undefined ? "not given" : "—"} />;
            }
            if (i.kind === "list") {
              const xs = (si[i.key] as ReadonlyArray<number>) ?? [];
              return xs.map((x, k) => <PropRow key={`${i.key}${k}`} label={`${i.itemSymbol}${sub(k + 1)}`} value={Number.isFinite(x) ? siText(x, baseSymbol(i.quantity)) : "—"} />);
            }
            if (i.kind === "choice") return <PropRow key={i.key} label={i.label} value={i.options.find((o) => o.value === c[i.key])?.label ?? c[i.key]} />;
            return <PropRow key={i.key} label="Bands" value={c[i.key].split(",").length} />;
          })}
        </InspectorSection>
        <InspectorSection title="Formula">
          {formulas.map((f) => (
            <code key={f} className={`${MONO} block text-[13px] text-[var(--fg)]`}>
              {f}
            </code>
          ))}
        </InspectorSection>
      </Inspector>
    </section>
  );
}

/** A value in plain SI (no prefix): "4700 Ω", "1.000e-7 F". */
function siText(v: number, unit: string): string {
  return formatSI(v, unit, 4, { prefix: false, trim: true }).text;
}

function labelFor(def: CalculatorDef, key: string): string {
  const [base, idx] = key.split(".");
  const spec = def.inputs.find((i) => i.key === base);
  if (!spec) return "Result";
  if (spec.kind === "list" && idx !== undefined) return `${spec.itemSymbol}${sub(Number(idx) + 1)}`;
  return spec.label;
}

function Screw({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute hidden size-[7px] rounded-full bg-[radial-gradient(circle_at_35%_35%,#4a5670,#151c2a)] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.5)] sm:block ${className}`}>
      <span className="absolute left-1/2 top-1/2 h-px w-[5px] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#0a0f19]" />
    </span>
  );
}

