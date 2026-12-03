"use client";

// Layout pieces shared by the Simulate labs: a controls panel beside (wide) or under (narrow) the displays, small
// stat grids and a native select styled like the other instrument fields.

import { useId, type ReactNode } from "react";

import type { SignalOrigin } from "@/lib/nexus/models";
import { OriginBadge } from "@/components/originkit/ui/shell/controls";

export function LabFrame({ controls, children, origin, title, subtitle }: { controls: ReactNode; children: ReactNode; origin: SignalOrigin; title: string; subtitle?: ReactNode }) {
  return (
    <section className="@container flex min-w-0 flex-col gap-[var(--space-4)]" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-[22px] tracking-[-0.02em]">{title}</h2>
          {subtitle && <p className="m-0 text-[14px] leading-[1.55] text-[var(--muted)]">{subtitle}</p>}
        </div>
        <OriginBadge origin={origin} />
      </div>
      <div className="grid min-w-0 gap-[var(--space-4)] @3xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="order-2 flex min-w-0 flex-col gap-[var(--space-4)] @3xl:order-1">
          <div className="instrument flex min-w-0 flex-col gap-[var(--space-4)] p-[var(--space-4)]">{controls}</div>
        </div>
        <div className="@container order-1 flex min-w-0 flex-col gap-[var(--space-4)] @3xl:order-2">{children}</div>
      </div>
    </section>
  );
}

export function Stats({ items }: { items: ReadonlyArray<{ k: ReactNode; v: ReactNode; color?: string; title?: string }> }) {
  return (
    <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--border)] @lg:grid-cols-4">
      {items.map((it, i) => (
        <div key={i} className="flex min-w-0 flex-col gap-[2px] bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)]" title={it.title}>
          <dt className="font-[family-name:var(--font-mono)] text-[11px] tracking-[0.04em] text-[var(--muted)]">{it.k}</dt>
          <dd className="m-0 truncate font-[family-name:var(--font-mono)] text-[14px] tabular-nums" style={{ color: it.color ?? "var(--fg)" }}>{it.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<{ v: T; label: string }>; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] text-[var(--muted)]">{label}</label>
      <select
        id={id}
        className="nx-field h-10! text-[14px]!"
        value={String(value)}
        onChange={(e) => {
          const o = options.find((x) => String(x.v) === e.target.value);
          if (o) onChange(o.v);
        }}
      >
        {options.map((o) => (
          <option key={String(o.v)} value={String(o.v)}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-[var(--space-3)] border-0 p-0">
      <legend className="mb-[var(--space-2)] p-0 font-[family-name:var(--font-mono)] text-[11px] tracking-[0.14em] text-[var(--muted)] uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

/** A status line: ok (cyan) or warning (gold). */
export function Flag({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p role="status" className={`m-0 flex items-start gap-2 rounded-[var(--radius-sm)] border px-[var(--space-3)] py-[var(--space-2)] text-[13px] leading-[1.5] ${ok ? "border-[rgba(34,211,238,0.3)] text-[var(--fg)]" : "border-[rgba(212,166,74,0.5)] text-[var(--fg)]"}`}>
      <span aria-hidden="true" className={`mt-[7px] size-1.5 shrink-0 rounded-full ${ok ? "bg-[var(--accent)]" : "bg-[var(--gold)]"}`} />
      <span>{children}</span>
    </p>
  );
}
