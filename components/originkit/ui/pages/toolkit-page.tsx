"use client";

// /toolkit: the Engineering Toolkit as an instrument rack. The sidebar lists the 27 calculators by group with a
// filter; the main area shows the chosen instrument (?tool=<id>, deep-linkable) as a machined panel.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useId, useMemo, useState } from "react";

import AppShell from "@/components/originkit/ui/shell/app-shell";
import { WorkspaceBody, WorkspaceHeader } from "@/components/originkit/ui/shell/controls";
import { IconSearch } from "@/components/originkit/ui/shell/icons";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";
import InstrumentPanel from "@/components/originkit/ui/toolkit-app/instrument-panel";
import { CALCULATOR_GROUPS, CALCULATORS, calculatorHref } from "@/lib/nexus/registry";
import { calculatorDef, initialState, type ToolState } from "@/lib/nexus/toolkit";

const DEFAULT_TOOL = "ohms-law";
const MONO = "font-[family-name:var(--font-mono)]";

export default function AppToolkit() {
  return (
    <Suspense fallback={<ToolkitWorkspace toolId={DEFAULT_TOOL} chosen={false} />}>
      <RoutedToolkit />
    </Suspense>
  );
}

function RoutedToolkit() {
  const params = useSearchParams();
  const raw = params.get("tool");
  const valid = raw !== null && calculatorDef(raw) !== undefined;
  return <ToolkitWorkspace toolId={valid ? raw : DEFAULT_TOOL} chosen={valid} unknown={raw !== null && !valid ? raw : undefined} />;
}

function matches(c: (typeof CALCULATORS)[number], q: string): boolean {
  if (q === "") return true;
  const hay = `${c.title} ${c.keywords} ${c.id} ${CALCULATOR_GROUPS.find((g) => g.id === c.group)?.label ?? ""}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

function RackNav({ current, query, onQuery }: { current: string; query: string; onQuery: (q: string) => void }) {
  const id = useId();
  const hits = CALCULATORS.filter((c) => matches(c, query.trim()));
  return (
    <div className="flex flex-col gap-[var(--space-3)]">
      <div className="relative px-[var(--space-1)]">
        <label htmlFor={id} className="sr-only">
          Filter calculators
        </label>
        <IconSearch width={15} height={15} className="pointer-events-none absolute left-[14px] top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <input
          id={id}
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Filter instruments"
          autoComplete="off"
          spellCheck={false}
          className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] pl-8 pr-2 text-[13px] text-[var(--fg)] outline-none placeholder:text-[var(--muted)]/70 focus-visible:border-[var(--accent)]"
        />
      </div>
      {hits.length === 0 && <p className="m-0 px-[var(--space-3)] text-[13px] text-[var(--muted)]">No instrument matches “{query}”.</p>}
      {CALCULATOR_GROUPS.map((g) => {
        const items = hits.filter((c) => c.group === g.id);
        if (items.length === 0) return null;
        return (
          <div key={g.id} className="flex flex-col gap-0.5">
            <span className={`${MONO} px-[var(--space-3)] pb-1 text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]/70`}>{g.label}</span>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {items.map((c) => {
                const active = c.id === current;
                const ch = CALCULATORS.findIndex((x) => x.id === c.id) + 1;
                return (
                  <li key={c.id}>
                    <Link
                      href={calculatorHref(c.id)}
                      replace
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex min-h-8 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] px-[var(--space-3)] py-1 text-[13px] leading-snug transition-colors ${
                        active ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {active && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-px bg-[var(--accent)]" />}
                      <span aria-hidden="true" className={`${MONO} w-5 shrink-0 text-[10px] ${active ? "text-[var(--accent)]" : "text-[var(--muted)]/60"}`}>
                        {String(ch).padStart(2, "0")}
                      </span>
                      <span className="min-w-0">{c.title}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function ToolkitWorkspace({ toolId, chosen, unknown }: { toolId: string; chosen: boolean; unknown?: string }) {
  const router = useRouter();
  const def = calculatorDef(toolId) ?? calculatorDef(DEFAULT_TOOL)!;
  const [states, setStates] = useState<Record<string, ToolState>>({});
  const [query, setQuery] = useState("");
  const pickerId = useId();
  const state = states[def.id] ?? initialState(def);
  const setState = useCallback((s: ToolState) => setStates((all) => ({ ...all, [def.id]: s })), [def.id]);
  const reset = useCallback(() => setStates((all) => ({ ...all, [def.id]: initialState(def) })), [def]);

  useTrackRecent({ kind: "calculator", id: def.id, title: def.title, href: calculatorHref(def.id) });

  const counts = useMemo(() => CALCULATOR_GROUPS.map((g) => ({ ...g, n: CALCULATORS.filter((c) => c.group === g.id).length })), []);

  return (
    <AppShell
      section="toolkit"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Toolkit", href: "/toolkit" }, { label: def.title }]}
      sidebar={<RackNav current={def.id} query={query} onQuery={setQuery} />}
      sidebarTitle="Instruments"
    >
      <WorkspaceBody wide>
        <WorkspaceHeader eyebrow="Engineering Toolkit" title={def.title} lead={def.summary} />

        {/* Instrument picker for phones and tablets (the rack list lives in the drawer there). */}
        <div className="flex flex-col gap-1.5 lg:hidden">
          <label htmlFor={pickerId} className="text-[13px] text-[var(--muted)]">
            Instrument
          </label>
          <select
            id={pickerId}
            value={def.id}
            onChange={(e) => router.replace(calculatorHref(e.target.value), { scroll: false })}
            className="nx-field cursor-pointer pr-3! text-[15px]!"
          >
            {CALCULATOR_GROUPS.map((g) => (
              <optgroup key={g.id} label={g.label}>
                {CALCULATORS.filter((c) => c.group === g.id).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {(!chosen || unknown) && (
          <div className="flex flex-wrap items-center gap-x-[var(--space-5)] gap-y-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[rgba(12,18,32,0.55)] px-[var(--space-4)] py-[var(--space-3)] text-[13px] text-[var(--muted)]">
            {unknown ? (
              <span className="text-[var(--fg)]">
                There is no instrument called “{unknown}”. Showing Ohm&apos;s law.
              </span>
            ) : (
              <span className="text-[var(--fg)]">{CALCULATORS.length} instruments in the rack. Pick one, or start with Ohm&apos;s law.</span>
            )}
            {counts.map((g) => (
              <span key={g.id} className={`${MONO} text-[11px] uppercase tracking-[0.12em]`}>
                {g.label} · {g.n}
              </span>
            ))}
          </div>
        )}

        <InstrumentPanel key={def.id} def={def} state={state} onState={setState} onReset={reset} />

        <nav aria-label="All instruments" className="flex flex-col gap-[var(--space-4)] border-t border-[var(--border)] pt-[var(--space-6)]">
          <span className="label">The rack</span>
          <div className="grid gap-[var(--space-5)] md:grid-cols-3">
            {CALCULATOR_GROUPS.map((g) => (
              <div key={g.id} className="flex min-w-0 flex-col gap-[var(--space-2)]">
                <span className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]`}>{g.label}</span>
                <ul className="m-0 flex list-none flex-wrap gap-[var(--space-2)] p-0">
                  {CALCULATORS.filter((c) => c.group === g.id).map((c) => (
                    <li key={c.id}>
                      <Link
                        href={calculatorHref(c.id)}
                        replace
                        scroll={false}
                        aria-current={c.id === def.id ? "page" : undefined}
                        className={`inline-flex min-h-8 items-center rounded-[var(--radius-pill)] border px-3 py-1 text-[12.5px] transition-colors ${
                          c.id === def.id ? "border-[rgba(34,211,238,0.5)] bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "border-[var(--border)] text-[var(--muted)] hover:border-[#2a3550] hover:text-[var(--fg)]"
                        }`}
                      >
                        {c.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </nav>
      </WorkspaceBody>
    </AppShell>
  );
}
