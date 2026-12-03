"use client";

// Shared instrument controls for every NEXUS workspace: one look for fields, unit pickers, sliders, readouts,
// copy/reset buttons and signal-origin badges. Values cross this boundary in SI (lib/nexus/units).

import { useId, useState, type ReactNode } from "react";

import type { SignalOrigin } from "@/lib/nexus/models";
import { formatSI, parseQuantity, type UnitOption } from "@/lib/nexus/units";
import { IconCheck, IconCopy, IconReset } from "./icons";
import { usePrefs } from "./store";

// ---------- Page header inside the workspace ----------

export function WorkspaceHeader({ eyebrow, title, lead, actions }: { eyebrow: string; title: ReactNode; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-[var(--space-5)]">
      <div className="flex max-w-[68ch] flex-col gap-[var(--space-3)]">
        <span className="label">{eyebrow}</span>
        <h1 className="text-[clamp(28px,3.4vw,40px)] leading-[1.08] tracking-[-0.03em]">{title}</h1>
        {lead && <p className="text-[16px] leading-[1.6] text-[var(--muted)]">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-[var(--space-2)]">{actions}</div>}
    </header>
  );
}

/** Standard padding for a workspace page's content. */
export function WorkspaceBody({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={`nx-body mx-auto flex w-full flex-col gap-[var(--space-7)] px-[var(--space-4)] py-[var(--space-6)] md:px-[var(--space-6)] md:py-[var(--space-7)] ${wide ? "max-w-[1480px]" : "max-w-[1180px]"}`}>
      {children}
    </div>
  );
}

// ---------- Quantity field: number + unit, parsed to SI ----------

export type QuantityFieldProps = {
  label: string;
  /** The raw text the user typed (kept so "4k7" stays as typed). */
  text: string;
  onText: (text: string) => void;
  /** Selected display unit and the choices. */
  unit?: UnitOption;
  units?: ReadonlyArray<UnitOption>;
  onUnit?: (u: UnitOption) => void;
  /** Base unit symbol accepted inside the text, e.g. "Ω". */
  symbol?: string;
  /** Error to show (validation is the caller's, using lib functions). */
  error?: string | null;
  hint?: string;
  min?: number;
  disabled?: boolean;
};

/** Parses a field's text with its unit to SI, or returns an error message. */
export function readQuantity(text: string, unit?: UnitOption, symbol = ""): { value: number; error: string | null } {
  const r = parseQuantity(text, symbol);
  if (!r.ok) return { value: Number.NaN, error: r.error };
  return { value: r.value * (unit?.factor ?? 1), error: null };
}

export function QuantityField({ label, text, onText, unit, units, onUnit, symbol, error, hint, disabled }: QuantityFieldProps) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-[13px] text-[var(--muted)]">
        <span>{label}</span>
        {hint && <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]/80">{hint}</span>}
      </label>
      <div className="flex min-w-0">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={text}
          disabled={disabled}
          onChange={(e) => onText(e.target.value)}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? errId : undefined}
          className={`nx-field min-w-0 flex-1 pr-3! ${units && units.length > 0 ? "rounded-r-none!" : ""}`}
          data-symbol={symbol}
        />
        {units && units.length > 0 && unit && (
          <select
            aria-label={`${label} unit`}
            value={unit.label}
            onChange={(e) => onUnit?.(units.find((u) => u.label === e.target.value) ?? unit)}
            className="nx-unit h-12 shrink-0 cursor-pointer rounded-r-[var(--radius-sm)] border border-l-0 border-[var(--border)] bg-[var(--surface-2)] px-2.5 font-[family-name:var(--font-mono)] text-[14px] text-[var(--fg)] outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            {units.map((u) => (
              <option key={u.label} value={u.label}>
                {u.label || "—"}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && (
        <span id={errId} role="alert" className="text-[12px] text-[var(--gold)]">
          {error}
        </span>
      )}
    </div>
  );
}

// ---------- Slider with numeric readout ----------

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  log = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** Text shown beside the label. */
  display: string;
  /** Logarithmic travel (for frequency). */
  log?: boolean;
}) {
  const id = useId();
  const toPos = (v: number) => (log ? (Math.log(v / min) / Math.log(max / min)) * 1000 : v);
  const fromPos = (p: number) => (log ? min * Math.pow(max / min, p / 1000) : p);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-[13px] text-[var(--muted)]">
        <span>{label}</span>
        <output htmlFor={id} className="font-[family-name:var(--font-mono)] text-[13px] tabular-nums text-[var(--fg)]">
          {display}
        </output>
      </label>
      <input
        id={id}
        type="range"
        className="nx-range"
        min={log ? 0 : min}
        max={log ? 1000 : max}
        step={log ? 1 : (step ?? "any")}
        value={toPos(value)}
        aria-valuetext={display}
        onChange={(e) => onChange(fromPos(Number(e.target.value)))}
      />
    </div>
  );
}

// ---------- Segmented choice ----------

export function Segmented<T extends string>({ label, value, options, onChange, size = "md" }: { label: string; value: T; options: ReadonlyArray<{ v: T; label: ReactNode }>; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div className="nx-seg max-w-full flex-wrap" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={o.v === value} onClick={() => onChange(o.v)} className={size === "sm" ? "h-8! px-3!" : ""}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Readouts ----------

/** A large numeric result. `value` in SI; formatted with the user's precision setting. */
export function Readout({ label, value, unit, primary = false, note, digits }: { label: string; value: number; unit: string; primary?: boolean; note?: ReactNode; digits?: number }) {
  const [prefs] = usePrefs();
  const f = formatSI(value, unit, digits ?? prefs.digits);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">{label}</span>
      <span className={`font-[family-name:var(--font-mono)] tabular-nums leading-none ${primary ? "text-[clamp(28px,3vw,38px)] text-[var(--accent)]" : "text-[20px] text-[var(--fg)]"}`}>
        {f.value}
        <span className={`ml-1.5 ${primary ? "text-[0.5em]" : "text-[0.7em]"} text-[var(--muted)]`}>{f.unit}</span>
      </span>
      {note && <span className="text-[12px] text-[var(--muted)]">{note}</span>}
    </div>
  );
}

/** Formats with the user's precision setting. */
export function useFormat() {
  const [prefs] = usePrefs();
  return (v: number, unit: string, digits?: number) => formatSI(v, unit, digits ?? prefs.digits).text;
}

// ---------- Buttons ----------

const smallBtn =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-3 text-[13px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40";

export function CopyButton({ text, label = "Copy result" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={smallBtn}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          setDone(false);
        }
      }}
    >
      {done ? <IconCheck width={15} height={15} className="text-[var(--accent)]" /> : <IconCopy width={15} height={15} />}
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </button>
  );
}

export function ResetButton({ onReset, label = "Reset" }: { onReset: () => void; label?: string }) {
  return (
    <button type="button" className={smallBtn} onClick={onReset}>
      <IconReset width={15} height={15} />
      {label}
    </button>
  );
}

export function ToolButton({ children, onClick, pressed, disabled, title }: { children: ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean; title?: string }) {
  return (
    <button type="button" className={`${smallBtn} ${pressed ? "border-[var(--accent)]! text-[var(--fg)]!" : ""}`} onClick={onClick} aria-pressed={pressed} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

// ---------- Honesty badges ----------

const ORIGIN_TEXT: Record<SignalOrigin, { label: string; detail: string }> = {
  generated: { label: "Generated signal", detail: "Computed from the generator settings. Not a circuit measurement." },
  "educational-model": { label: "Educational model", detail: "Ideal mathematical model for learning. Real hardware adds noise and non-idealities." },
  "circuit-simulation": { label: "Circuit simulation", detail: "Solved from the circuit's equations." },
};

export function OriginBadge({ origin }: { origin: SignalOrigin }) {
  const t = ORIGIN_TEXT[origin];
  return (
    <span title={t.detail} className="inline-flex h-6 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] px-2.5 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
      <span aria-hidden="true" className={`size-1.5 rounded-full ${origin === "generated" ? "bg-[var(--accent)]" : origin === "educational-model" ? "bg-[var(--accent-2)]" : "bg-[var(--gold)]"}`} />
      {t.label}
      <span className="sr-only">: {t.detail}</span>
    </span>
  );
}

/** A note on assumptions and operating conditions. */
export function Assumptions({ items }: { items: ReadonlyArray<string> }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
      <div className="mb-1.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--gold)]">Assumptions</div>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-[13px] leading-[1.55] text-[var(--muted)]">
        {items.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </div>
  );
}

/** An equation line in monospace, e.g. <Equation>V = I · R</Equation>. */
export function Equation({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-[var(--space-3)] gap-y-1 rounded-[var(--radius-sm)] bg-[#03060c] px-[var(--space-4)] py-[var(--space-3)] font-[family-name:var(--font-mono)] text-[15px] text-[var(--fg)] shadow-[inset_0_0_0_1px_var(--border)]">
      {label && <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">{label}</span>}
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}
