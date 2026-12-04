"use client";

// Component Explorer (/components): search by name, part number, tag or pin function; filter by category; each row
// links to the part's page (/components/<id>). Hover or focus a row to see it in the properties panel.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { PartInspector } from "@/components/originkit/ui/parts/part-inspector";
import { Symbol } from "@/components/originkit/ui/parts/symbols";
import AppShell, { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { WorkspaceBody, WorkspaceHeader } from "@/components/originkit/ui/shell/controls";
import { IconArrow, IconClose, IconSearch } from "@/components/originkit/ui/shell/icons";
import { COMPONENTS, keySpecOf, searchComponents, type ComponentMatch } from "@/lib/nexus/components";
import type { ComponentCategory } from "@/lib/nexus/models";
import { COMPONENT_CATEGORIES } from "@/lib/nexus/registry";

type Filter = ComponentCategory | "all";

const COUNTS: Record<string, number> = Object.fromEntries(COMPONENT_CATEGORIES.map((c) => [c.id, COMPONENTS.filter((d) => d.category === c.id).length]));
const VERIFY_TOTAL = COMPONENTS.filter((c) => (c.verify?.length ?? 0) > 0).length;

function readCategory(): Filter {
  if (typeof window === "undefined") return "all";
  const c = new URLSearchParams(window.location.search).get("category");
  return COMPONENT_CATEGORIES.some((x) => x.id === c) ? (c as ComponentCategory) : "all";
}

function CategoryNav({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const items: { id: Filter; label: string; count: number }[] = [{ id: "all", label: "All parts", count: COMPONENTS.length }, ...COMPONENT_CATEGORIES.map((c) => ({ id: c.id, label: c.label, count: COUNTS[c.id] }))];
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <li key={it.id}>
            <a
              href={it.id === "all" ? "/components" : `/components?category=${it.id}`}
              aria-current={on ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                onChange(it.id);
              }}
              className={`flex h-9 items-center justify-between gap-2 rounded-[var(--radius-sm)] px-[var(--space-3)] text-[14px] transition-colors ${
                on ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"
              }`}
            >
              <span className="truncate">{it.label}</span>
              <span className={`font-[family-name:var(--font-mono)] text-[11px] tabular-nums ${on ? "text-[var(--accent)]" : "text-[var(--muted)]/70"}`}>{it.count}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function Overview() {
  return (
    <>
      <InspectorSection title="Component Explorer">
        <p className="text-[13px] leading-[1.55]">Hover or focus a part to preview it here. Open it for the interactive pinout, rating tables and sources.</p>
      </InspectorSection>
      <InspectorSection title="Library">
        {COMPONENT_CATEGORIES.map((c) => (
          <PropRow key={c.id} label={c.label} value={COUNTS[c.id]} />
        ))}
        <PropRow label="Parts with verify flags" value={<span className="text-[var(--gold)]">{VERIFY_TOTAL}</span>} />
      </InspectorSection>
      <InspectorSection title="Keyboard">
        <PropRow label="Move between parts" value="↑ ↓" />
        <PropRow label="Open part" value="Enter" />
        <PropRow label="Global search" value="⌘K" />
      </InspectorSection>
    </>
  );
}

function Row({ m, onPreview }: { m: ComponentMatch; onPreview: (id: string | null) => void }) {
  const d = m.def;
  const flags = d.verify?.length ?? 0;
  return (
    <li>
      <Link
        href={`/components/${d.id}`}
        data-row
        onMouseEnter={() => onPreview(d.id)}
        onFocus={() => onPreview(d.id)}
        className="group grid grid-cols-[52px_minmax(0,1fr)_20px] items-center gap-x-[var(--space-4)] gap-y-1 border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-3)] text-[var(--fg)] transition-colors hover:bg-[rgba(242,245,250,0.03)] hover:text-[var(--fg)] focus-visible:bg-[rgba(34,211,238,0.05)] focus-visible:outline-offset-[-2px] md:grid-cols-[52px_minmax(0,1.5fr)_minmax(0,1fr)_92px_20px] md:px-[var(--space-4)]"
      >
        <span className="screen row-span-2 flex size-[52px] items-center justify-center text-[var(--muted)] transition-colors group-hover:text-[var(--accent)] group-focus-visible:text-[var(--accent)] md:row-span-1">
          <Symbol id={d.id} size={36} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-medium">{d.name}</span>
          <span className="block truncate text-[12.5px] text-[var(--muted)]">
            {m.pin ? (
              <>
                Pin <span className="font-[family-name:var(--font-mono)] text-[var(--accent)]">{m.pin.terminal.name}</span>
                {m.pin.text !== m.pin.terminal.name && m.pin.text !== m.pin.terminal.id && <> · {m.pin.text}</>}
              </>
            ) : (
              d.variant ?? d.summary
            )}
          </span>
        </span>
        <span className="col-start-2 row-start-2 min-w-0 truncate font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)] md:col-start-auto md:row-start-auto md:text-[12.5px] md:text-[var(--fg)]/85">{keySpecOf(d.id)}</span>
        <span className="hidden items-center justify-end gap-2 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)] md:flex">
          <span title={`${d.terminals.length} terminals`}>{d.terminals.length} pins</span>
          {flags > 0 && <span aria-label={`${flags} fields to verify`} title={`${flags} fields to verify against the datasheet`} className="size-1.5 rounded-full bg-[var(--gold)]" />}
        </span>
        <IconArrow width={16} height={16} className="col-start-3 row-span-2 row-start-1 text-[var(--muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)] md:col-start-auto md:row-span-1 md:row-start-auto" />
      </Link>
    </li>
  );
}

export default function AppComponents() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Filter>("all");
  const [preview, setPreview] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setCategory(readCategory()), []);

  const changeCategory = useCallback((f: Filter) => {
    setCategory(f);
    const url = f === "all" ? "/components" : `/components?category=${f}`;
    window.history.replaceState(window.history.state, "", url);
  }, []);

  const matches = useMemo(() => searchComponents(query).filter((m) => category === "all" || m.def.category === category), [query, category]);
  const grouped = query.trim() === "";
  const groups = useMemo(
    () => (grouped ? COMPONENT_CATEGORIES.map((c) => ({ ...c, items: matches.filter((m) => m.def.category === c.id) })).filter((g) => g.items.length > 0) : [{ id: "results", label: "Results", items: matches }]),
    [grouped, matches],
  );
  const previewDef = preview ? COMPONENTS.find((c) => c.id === preview) : undefined;

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []);
    if (rows.length === 0) return;
    const i = rows.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
    e.preventDefault();
    rows[next]?.focus();
  };

  const catLabel = category === "all" ? "all categories" : COMPONENT_CATEGORIES.find((c) => c.id === category)?.label;

  return (
    <AppShell
      section="components"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Components" }]}
      sidebar={<CategoryNav value={category} onChange={changeCategory} />}
      sidebarTitle="Categories"
      inspectorFallback={<Overview />}
    >
      <WorkspaceBody wide>
        <WorkspaceHeader
          eyebrow="Component Explorer"
          title="Parts, pinouts and ratings"
          lead="Twenty-one parts, each with its working principle, an interactive pinout for the exact variant, and typical, recommended and absolute maximum figures kept apart. Anything we could not confirm is flagged to check against the datasheet."
        />

        <div className="flex flex-col gap-[var(--space-4)]">
          <div className="flex flex-col gap-[var(--space-3)] lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <label htmlFor="nx-part-search" className="sr-only">
                Search components
              </label>
              <IconSearch width={17} height={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                id="nx-part-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    listRef.current?.querySelector<HTMLElement>("[data-row]")?.focus();
                  }
                  if (e.key === "Escape" && query) {
                    e.stopPropagation();
                    setQuery("");
                  }
                }}
                placeholder="Name, part number, tag or pin function (SDA, ADC1, PWM…)"
                autoComplete="off"
                spellCheck={false}
                className="nx-field h-11! pl-10! pr-10! font-[family-name:var(--font-body)]! text-[15px]! [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-2 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border-0 bg-transparent text-[var(--muted)] hover:text-[var(--fg)]">
                  <IconClose width={15} height={15} />
                </button>
              )}
            </div>
            {/* Category chips: the sidebar holds them on desktop; here for tablets and phones. */}
            <div className="-mx-[var(--space-4)] overflow-x-auto px-[var(--space-4)] lg:hidden">
              <div className="nx-seg" role="group" aria-label="Category">
                {[{ id: "all" as Filter, label: "All" }, ...COMPONENT_CATEGORIES.map((c) => ({ id: c.id as Filter, label: c.label }))].map((c) => (
                  <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => changeCategory(c.id)} className="h-9! whitespace-nowrap px-3! text-[11px]!">
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p aria-live="polite" className="font-[family-name:var(--font-mono)] text-[11.5px] uppercase tracking-[0.12em] text-[var(--muted)]">
            {matches.length} {matches.length === 1 ? "part" : "parts"} · {catLabel}
            {query.trim() && <> · “{query.trim()}”</>}
          </p>

          <div ref={listRef} onKeyDown={onListKey} onMouseLeave={() => setPreview(null)} className="instrument overflow-hidden">
            {matches.length === 0 ? (
              <div className="flex flex-col items-start gap-[var(--space-3)] px-[var(--space-5)] py-[var(--space-7)]">
                <p className="text-[15px] text-[var(--fg)]">No part matches “{query.trim()}”{category !== "all" ? ` in ${catLabel}` : ""}.</p>
                <p className="text-[14px]">Try a part number (2N3904), a function (I²C, PWM, ADC) or a pin name (GPIO21, VSYS).</p>
                <button type="button" className="btn btn-ghost h-10!" onClick={() => { setQuery(""); changeCategory("all"); }}>
                  Clear search and filters
                </button>
              </div>
            ) : (
              groups.map((g) => (
                <section key={g.id} aria-labelledby={`nx-cat-${g.id}`}>
                  <div className="flex items-center justify-between border-b border-[var(--border)] bg-[rgba(3,6,12,0.55)] px-[var(--space-4)] py-2">
                    <h2 id={`nx-cat-${g.id}`} className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">
                      {g.label}
                    </h2>
                    <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]/70">{g.items.length}</span>
                  </div>
                  <ul className="m-0 list-none p-0 [&>li:last-child>a]:border-b-0">
                    {g.items.map((m) => (
                      <Row key={m.def.id} m={m} onPreview={setPreview} />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
          <p className="flex items-center gap-2 text-[12.5px]">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--gold)]" /> Gold dot: some fields need checking against the datasheet of the exact part you use.
          </p>
        </div>
      </WorkspaceBody>
      {previewDef && (
        <Inspector>
          <PartInspector def={previewDef} />
        </Inspector>
      )}
    </AppShell>
  );
}
