"use client";

// Shared pieces of the /simulate analysis modes: the circuit source picker (example templates or the Build autosave),
// a read-only schematic preview, styled selects and quantity fields, diagnostics, and a width hook for SVG plots that
// draw at real pixel size (so their text stays legible at 390 px).

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { readAutosave } from "@/lib/nexus/circuit/project";
import { buildNetlist } from "@/lib/nexus/circuit/nets";
import type { Diagnostic } from "@/lib/nexus/sim/dc";
import { formatSI, parseQuantity } from "@/lib/nexus/units";
import { schematicToSvg } from "@/components/originkit/ui/build/editor/schematic-svg";
import { SevChip, fieldCls } from "@/components/originkit/ui/build/editor/ui";

export const MY_BUILD = "my-build";

export type SourceOption = { readonly id: string; readonly name: string; readonly blurb: string; readonly build: () => CircuitDoc };

export type BuildCircuit = { readonly name: string; readonly doc: CircuitDoc; readonly savedAt: string } | null;

/** The circuit the Build editor autosaved in this browser (read after mount; undefined until then). */
export function useBuildCircuit(): BuildCircuit | undefined {
  const [c, setC] = useState<BuildCircuit | undefined>(undefined);
  useEffect(() => {
    let a = null;
    try {
      a = readAutosave(window.localStorage);
    } catch {
      a = null;
    }
    const empty = !a || (a.project.circuit.parts.length === 0 && a.project.circuit.links.length === 0);
    setC(empty || !a ? null : { name: a.project.name, doc: a.project.circuit, savedAt: a.savedAt });
  }, []);
  return c;
}

export type ResolvedSource = { readonly key: string; readonly name: string; readonly doc: CircuitDoc | null; readonly template: string | null; readonly loading: boolean };

/** The selected circuit: a template by id, or the Build autosave for MY_BUILD. */
export function useResolvedSource(options: ReadonlyArray<SourceOption>, selected: string | null, build: BuildCircuit | undefined): ResolvedSource {
  return useMemo(() => {
    if (selected === MY_BUILD) {
      if (build === undefined) return { key: MY_BUILD, name: "My Build circuit", doc: null, template: null, loading: true };
      return { key: `${MY_BUILD}:${build?.savedAt ?? "none"}`, name: build ? build.name : "My Build circuit", doc: build?.doc ?? null, template: null, loading: false };
    }
    const t = options.find((o) => o.id === selected) ?? options[0];
    return { key: t.id, name: t.name, doc: t.build(), template: t.id, loading: false };
  }, [options, selected, build]);
}

/** Net names of a circuit in netlist order, ground ("0") first when present. */
export function netNames(doc: CircuitDoc | null): string[] {
  if (!doc) return [];
  const nl = buildNetlist(doc);
  const names = nl.nets.map((n) => n.name);
  return [...names.filter((n) => n === "0"), ...names.filter((n) => n !== "0")];
}

const chevron =
  "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='%239aa4b6' stroke-width='1.6'%3E%3Cpath d='m6 8 4 4 4-4'/%3E%3C/svg%3E\")] bg-[length:16px_16px] bg-[position:right_6px_center] bg-no-repeat";
export const selectCls = `${fieldCls} cursor-pointer appearance-none pr-7 ${chevron}`;

export function Select<T extends string>({ label, value, onChange, options, disabled, hint }: { label: string; value: T; onChange: (v: T) => void; options: ReadonlyArray<{ v: T; label: string }>; disabled?: boolean; hint?: ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] text-[var(--muted)]">{label}</span>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)} className={selectCls}>
        {options.map((o) => (
          <option key={o.v} value={o.v} className="bg-[#0c1220]">
            {o.label}
          </option>
        ))}
      </select>
      {hint && <span className="text-[11.5px] text-[var(--muted)]">{hint}</span>}
    </label>
  );
}

/** A quantity field holding its own text; commits the parsed SI value (or null with an error) on every edit. */
export function QField({ label, value, unit, onValue, min, integer = false, hint }: { label: string; value: number; unit: string; onValue: (v: number) => void; min?: number; integer?: boolean; hint?: string }) {
  const id = useId();
  const [text, setText] = useState(() => fmtField(value, unit, integer));
  const [err, setErr] = useState<string | null>(null);
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(fmtField(value, unit, integer));
      setErr(null);
    }
  }, [value, unit, integer]);
  const commit = (t: string) => {
    setText(t);
    const p = parseQuantity(t, unit);
    if (!p.ok) return setErr(p.error);
    if (integer && !Number.isInteger(p.value)) return setErr("Whole number");
    if (min !== undefined && p.value < min) return setErr(`At least ${fmtField(min, unit, integer)}`);
    setErr(null);
    last.current = p.value;
    onValue(p.value);
  };
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] text-[var(--muted)]">{label}</span>
      <input id={id} className={fieldCls} value={text} inputMode="decimal" spellCheck={false} aria-invalid={err ? true : undefined} aria-describedby={err || hint ? `${id}-h` : undefined} onChange={(e) => commit(e.target.value)} />
      {(err || hint) && (
        <span id={`${id}-h`} className={`text-[11.5px] ${err ? "text-[var(--gold)]" : "text-[var(--muted)]"}`}>
          {err ?? hint}
        </span>
      )}
    </label>
  );
}

function fmtField(v: number, unit: string, integer: boolean): string {
  if (integer) return String(v);
  return formatSI(v, unit, 4, { trim: true }).text.replace(/\s+/g, "");
}

export const fmt = (v: number | null | undefined, unit: string, digits = 4) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : formatSI(Math.abs(v) < 1e-15 ? 0 : v, unit, digits).text);

export function Panel({ title, aside, children, className = "" }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`instrument flex min-w-0 flex-col gap-[var(--space-3)] p-[var(--space-4)] md:p-[var(--space-5)] ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
        <h2 className="m-0 text-[15px] font-medium tracking-[-0.01em]">{title}</h2>
        {aside && <div className="flex flex-wrap items-center gap-[var(--space-2)]">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Diagnostics({ items, empty }: { items: ReadonlyArray<Diagnostic>; empty?: string }) {
  if (!items.length) return empty ? <p className="m-0 text-[13px] text-[var(--muted)]">{empty}</p> : null;
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Diagnostics">
      {items.map((d, i) => (
        <li key={`${d.code}-${i}`} className="flex items-start gap-2 text-[13px] leading-[1.5]">
          <SevChip severity={d.severity} />
          <span className="min-w-0">
            {d.message} <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{d.code}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Element width in CSS px (ResizeObserver), with a fallback before the first measurement. */
export function useWidth<T extends HTMLElement>(fallback = 720): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => {
      const cw = Math.floor(e[0].contentRect.width);
      if (cw > 0) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** The circuit source picker with a read-only schematic preview and an Edit in Build link. */
export function SourcePicker({
  options,
  value,
  onChange,
  source,
  build,
  editable,
  footer,
}: {
  options: ReadonlyArray<SourceOption>;
  value: string;
  onChange: (id: string) => void;
  source: ResolvedSource;
  build: BuildCircuit | undefined;
  /** Template ids that /build?example= can open. */
  editable: (id: string) => boolean;
  footer?: ReactNode;
}) {
  const [showPreview, setShowPreview] = useState(true);
  const svg = useMemo(() => {
    if (!source.doc || !showPreview) return null;
    try {
      return schematicToSvg(source.doc, { title: source.name }).replace(/^<\?xml[^>]*>\s*/, "").replace(/ width="\d+" height="\d+"/, "");
    } catch {
      return null;
    }
  }, [source.doc, source.name, showPreview]);
  const opt = options.find((o) => o.id === value);
  const editHref = value === MY_BUILD ? "/build" : opt && editable(opt.id) ? `/build?example=${opt.id}` : null;
  return (
    <Panel
      title="Circuit"
      aside={
        <>
          {source.doc && (
            <button type="button" onClick={() => setShowPreview((s) => !s)} aria-pressed={showPreview} className="cursor-pointer text-[12.5px] text-[var(--muted)] hover:text-[var(--fg)]">
              {showPreview ? "Hide schematic" : "Show schematic"}
            </button>
          )}
          {editHref && (
            <Link href={editHref} className="text-[12.5px] text-[var(--accent)] hover:underline">
              Edit in Build →
            </Link>
          )}
        </>
      }
    >
      <Select
        label="Source"
        value={value}
        onChange={onChange}
        options={[...options.map((o) => ({ v: o.id, label: `Example · ${o.name}` })), { v: MY_BUILD, label: build ? `My Build circuit · ${build.name}` : "My Build circuit" }]}
      />
      {value === MY_BUILD ? (
        build === undefined ? (
          <p className="m-0 text-[13px] text-[var(--muted)]">Reading the Build autosave…</p>
        ) : build === null ? (
          <p className="m-0 text-[13px] leading-[1.55] text-[var(--gold)]">
            No circuit in Build yet. Draw one at <Link href="/build" className="text-[var(--accent)] hover:underline">/build</Link> (it autosaves in this browser) or pick an example.
          </p>
        ) : (
          <p className="m-0 text-[13px] text-[var(--muted)]">
            {build.name} · {build.doc.parts.length} parts · autosaved {new Date(build.savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </p>
        )
      ) : (
        opt && <p className="m-0 text-[13px] leading-[1.55] text-[var(--muted)]">{opt.blurb}</p>
      )}
      {svg && (
        <div
          role="img"
          aria-label={`Schematic of ${source.name} (read-only preview)`}
          className="max-h-[260px] overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[#03060c] [&>svg]:block [&>svg]:h-auto [&>svg]:max-h-[258px] [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      {footer}
    </Panel>
  );
}
