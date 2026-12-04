"use client";

// A part's page (/components/<id>): symbol and package, working principle, interactive pinout with a synced pin
// table, the three rating tables kept apart, applications, cautions, verify flags, sources and cross-links.

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import AppShell, { Inspector } from "@/components/originkit/ui/shell/app-shell";
import { Segmented, WorkspaceBody } from "@/components/originkit/ui/shell/controls";
import { IconArrow } from "@/components/originkit/ui/shell/icons";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";
import { COMPONENTS, getComponent, keySpecOf, layoutOf } from "@/lib/nexus/components";
import type { ComponentDefinition, ElectricalParameter } from "@/lib/nexus/models";
import { LESSONS } from "@/lib/nexus/registry";
import { CATEGORY_SINGULAR, formatValue } from "./format";
import { PartInspector, PinInspector } from "./part-inspector";
import PinoutView, { TONE_COLOUR, TONE_LABEL, pinTone, type PinTone } from "./pinout-view";
import { Symbol } from "./symbols";

function Section({ id, eyebrow, title, children, aside }: { id: string; eyebrow?: string; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-[var(--space-4)]">
      <div className="flex flex-wrap items-end justify-between gap-[var(--space-3)]">
        <div className="flex flex-col gap-1.5">
          {eyebrow && <span className="label">{eyebrow}</span>}
          <h2 id={id} className="text-[clamp(20px,2.2vw,26px)] leading-[1.2] tracking-[-0.02em]">
            {title}
          </h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function ParamTable({ caption, rows, tone = "default" }: { caption: string; rows: ReadonlyArray<ElectricalParameter>; tone?: "default" | "gold" }) {
  if (rows.length === 0)
    return <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] text-[14px]">No manufacturer figures are published for this part. Treat vendor values as guidance and check the module you have.</p>;
  return (
    <div className={`overflow-x-auto rounded-[var(--radius-md)] border ${tone === "gold" ? "border-[rgba(212,166,74,0.35)]" : "border-[var(--border)]"}`}>
      <table className="w-full min-w-[520px] border-collapse text-left text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-[rgba(3,6,12,0.6)] font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
            <th scope="col" className="px-[var(--space-4)] py-2.5 font-normal">Parameter</th>
            <th scope="col" className="w-[17%] px-[var(--space-3)] py-2.5 text-right font-normal">Min</th>
            <th scope="col" className="w-[17%] px-[var(--space-3)] py-2.5 text-right font-normal">Typ</th>
            <th scope="col" className="w-[17%] px-[var(--space-4)] py-2.5 text-right font-normal">Max</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const empty = p.min === undefined && p.typ === undefined && p.max === undefined;
            return (
              <tr key={p.id} className="border-t border-[var(--border)] align-top">
                <th scope="row" className="px-[var(--space-4)] py-3 font-normal">
                  <span className="text-[var(--fg)]">{p.label}</span>
                  {(p.conditions || (p.note && !empty)) && (
                    <span className="mt-0.5 block text-[12.5px] leading-[1.45] text-[var(--muted)]">
                      {p.conditions}
                      {p.conditions && p.note && !empty ? " · " : ""}
                      {!empty && p.note}
                    </span>
                  )}
                </th>
                {empty ? (
                  <td colSpan={3} className="px-[var(--space-4)] py-3 text-right font-[family-name:var(--font-mono)] text-[13px] text-[var(--fg)]/90">
                    {p.note}
                  </td>
                ) : (
                  (["min", "typ", "max"] as const).map((k, i) => (
                    <td key={k} className={`py-3 text-right font-[family-name:var(--font-mono)] text-[13.5px] tabular-nums ${i === 2 ? "px-[var(--space-4)]" : "px-[var(--space-3)]"} ${p[k] === undefined ? "text-[var(--muted)]/50" : tone === "gold" ? "text-[var(--gold)]" : "text-[var(--fg)]"}`}>
                      {p[k] === undefined ? "—" : formatValue(p, p[k])}
                    </td>
                  ))
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PinTable({ def, active, onActive, onPin }: { def: ComponentDefinition; active: string | null; onActive: (id: string | null) => void; onPin: (id: string) => void }) {
  const [filter, setFilter] = useState("");
  const many = def.terminals.length > 12;
  const q = filter.trim().toLowerCase();
  const rows = q ? def.terminals.filter((t) => [t.id, t.name, String(t.pin ?? ""), ...(t.functions ?? [])].some((x) => x.toLowerCase().includes(q))) : def.terminals;
  return (
    <div className="flex min-h-0 flex-col gap-[var(--space-3)]">
      {many && (
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter pins (ADC, PWM, GND…)"
          aria-label="Filter pins"
          className="nx-field h-10! px-3! font-[family-name:var(--font-body)]! text-[14px]!"
        />
      )}
      <div className={`overflow-auto rounded-[var(--radius-md)] border border-[var(--border)] ${many ? "max-h-[560px]" : ""}`}>
        <table className="w-full border-collapse text-left text-[13.5px]">
          <caption className="sr-only">Pins of {def.name}</caption>
          <thead className="sticky top-0 z-[1] bg-[#070b14]">
            <tr className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--muted)]">
              <th scope="col" className="px-3 py-2 font-normal">Pin</th>
              <th scope="col" className="px-3 py-2 font-normal">Name</th>
              <th scope="col" className="px-3 py-2 font-normal">Functions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const on = active === t.id;
              const tone = pinTone(t);
              return (
                <tr
                  key={t.id}
                  tabIndex={0}
                  aria-selected={on}
                  onMouseEnter={() => onActive(t.id)}
                  onMouseLeave={() => onActive(null)}
                  onFocus={() => onActive(t.id)}
                  onBlur={() => onActive(null)}
                  onClick={() => onPin(t.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onPin(t.id);
                    }
                  }}
                  className={`cursor-pointer border-t border-[var(--border)] align-top outline-none transition-colors focus-visible:bg-[rgba(34,211,238,0.08)] ${on ? "bg-[rgba(34,211,238,0.07)]" : "hover:bg-[rgba(242,245,250,0.03)]"}`}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{t.pin ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-[2px]" style={{ background: TONE_COLOUR[tone] }} />
                      <span className={`font-[family-name:var(--font-mono)] ${on ? "text-[var(--accent)]" : "text-[var(--fg)]"}`}>{t.name}</span>
                    </span>
                  </td>
                  <td className={`px-3 py-2 text-[12.5px] leading-[1.45] ${tone === "danger" ? "text-[var(--gold)]" : "text-[var(--muted)]"}`}>
                    {t.functions?.length ? t.functions.join(" · ") : (t.description ?? TONE_LABEL[tone])}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-4 text-[13px] text-[var(--muted)]">
                  No pin matches “{filter}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Legend({ def }: { def: ComponentDefinition }) {
  const tones = Array.from(new Set(def.terminals.map(pinTone))) as PinTone[];
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-[var(--space-4)] gap-y-1.5 p-0 text-[12px] text-[var(--muted)]">
      {tones.map((t) => (
        <li key={t} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] border" style={{ borderColor: TONE_COLOUR[t], background: `${TONE_COLOUR[t]}33` }} />
          {TONE_LABEL[t]}
        </li>
      ))}
    </ul>
  );
}

function BulletList({ items, tone = "default" }: { items: ReadonlyArray<string>; tone?: "default" | "gold" }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {items.map((a) => (
        <li key={a} className="flex gap-3 text-[15px] leading-[1.6] text-[rgba(242,245,250,0.86)]">
          <span aria-hidden="true" className={`mt-[0.62em] size-1.5 shrink-0 rounded-full ${tone === "gold" ? "bg-[var(--gold)]" : "bg-[var(--accent)]"}`} />
          <span>{a}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ComponentDetail({ id }: { id: string }) {
  const def = getComponent(id)!;
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [symbolMode, setSymbolMode] = useState<"a" | "b">("a");
  const active = hover ?? pinned;
  const activeTerminal = active ? def.terminals.find((t) => t.id === active) : undefined;
  const layout = layoutOf(def.id);

  useTrackRecent({ kind: "component", id: def.id, title: def.name, href: `/components/${def.id}` });

  const lessons = useMemo(() => (def.lessons ?? []).map((s) => LESSONS.find((l) => l.slug === s)).filter((l): l is NonNullable<typeof l> => Boolean(l)), [def]);
  const related = (def.related ?? []).map((r) => getComponent(r)).filter((d): d is ComponentDefinition => Boolean(d));
  const togglePin = (pid: string) => setPinned((p) => (p === pid ? null : pid));
  const symbolChoice =
    def.id === "resistor"
      ? { label: "Symbol standard", options: [{ v: "a" as const, label: "ANSI" }, { v: "b" as const, label: "IEC" }] }
      : def.id === "capacitor"
        ? { label: "Capacitor type", options: [{ v: "a" as const, label: "Non-polarised" }, { v: "b" as const, label: "Polarised" }] }
        : null;
  const siblings = COMPONENTS.filter((c) => c.category === def.category);

  return (
    <AppShell
      standalone
      section="components"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Components", href: "/components" }, { label: def.name }]}
      sidebarTitle={CATEGORY_SINGULAR[def.category]}
      sidebar={
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {siblings.map((s) => (
            <li key={s.id}>
              <Link
                href={`/components/${s.id}`}
                aria-current={s.id === def.id ? "page" : undefined}
                className={`flex h-9 items-center rounded-[var(--radius-sm)] px-[var(--space-3)] text-[14px] ${s.id === def.id ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"}`}
              >
                <span className="truncate">{s.name}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href="/components" className="mt-1 flex h-9 items-center gap-2 px-[var(--space-3)] text-[13px] text-[var(--accent)] hover:text-[var(--fg)]">
              All components <IconArrow width={14} height={14} />
            </Link>
          </li>
        </ul>
      }
    >
      <WorkspaceBody wide>
        {/* ---------- Header ---------- */}
        <header className="flex flex-col gap-[var(--space-3)]">
          <div className="flex flex-wrap items-center gap-x-[var(--space-3)] gap-y-1">
            <span className="label">{CATEGORY_SINGULAR[def.category]}</span>
            <span aria-hidden="true" className="text-[var(--border)]">/</span>
            <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{keySpecOf(def.id)}</span>
          </div>
          <h1 className="text-[clamp(30px,4vw,46px)] leading-[1.05] tracking-[-0.03em]">{def.name}</h1>
          <p className="max-w-[70ch] text-[17px] leading-[1.6]">{def.summary}</p>
          {def.variant && (
            <p className="max-w-[86ch] rounded-[var(--radius-sm)] border-l-2 border-[var(--accent-2)] bg-[rgba(99,102,241,0.06)] px-[var(--space-4)] py-2 text-[13.5px] leading-[1.55] text-[rgba(242,245,250,0.82)]">
              <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[#a5a8ff]">Documented variant · </span>
              {def.variant}
            </p>
          )}
        </header>

        {/* ---------- Symbol + principle ---------- */}
        <div className="grid gap-[var(--space-5)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <figure className="instrument m-0 flex flex-col gap-[var(--space-4)] p-[var(--space-5)]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Schematic symbol</span>
              {symbolChoice && <Segmented size="sm" label={symbolChoice.label} value={symbolMode} options={symbolChoice.options} onChange={setSymbolMode} />}
            </div>
            <div className="screen nx-canvas-grid relative flex min-h-[220px] flex-1 items-center justify-center p-[var(--space-5)] text-[var(--accent)]">
              <Symbol id={def.id} size={def.spice || ["op-amp-lm358", "logic-74hc00", "relay-srd-05vdc", "servo-sg90"].includes(def.id) ? 180 : 300} detailed iec={symbolMode === "b"} polarised={symbolMode === "b"} title={`${def.name} schematic symbol`} className="max-w-full drop-shadow-[0_0_18px_rgba(34,211,238,0.25)]" />
            </div>
            <figcaption className="text-[12.5px] leading-[1.5]">
              {def.spice ? (
                <>
                  SPICE: <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{def.spice.prefix}</span> element, nodes{" "}
                  <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{def.spice.nodes.join(" ")}</span>
                  {def.spice.model && (
                    <>
                      , model <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{def.spice.model}</span>
                    </>
                  )}
                  .
                </>
              ) : def.id === "op-amp-lm358" ? (
                "One of the two amplifiers; the package view below shows both."
              ) : def.id === "logic-74hc00" ? (
                "One of the four gates: Y = ¬(A·B)."
              ) : def.id === "relay-srd-05vdc" ? (
                "Coil (left) with its single-pole changeover contact: COM, NC and NO."
              ) : def.id === "servo-sg90" ? (
                "Motor symbol; the three-wire lead is drawn below."
              ) : def.terminals.length > 16 ? (
                "Simplified block symbol; every header pin is drawn and listed below."
              ) : (
                "Block symbol with the module's pins."
              )}
            </figcaption>
          </figure>
          <Section id="principle" eyebrow="How it works" title="Working principle">
            <div className="nx-prose flex flex-col gap-[var(--space-3)]">
              {def.principle.map((p) => (
                <p key={p} className="m-0">
                  {p}
                </p>
              ))}
            </div>
          </Section>
        </div>

        {/* ---------- Pinout ---------- */}
        <Section
          id="pinout"
          eyebrow="Interactive"
          title={layout?.kind === "board" ? "Header pinout" : "Pinout"}
          aside={<span className="text-[13px] text-[var(--muted)]">Hover or focus a pin; Enter pins it to the properties panel.</span>}
        >
          <div className={`grid gap-[var(--space-5)] ${layout?.kind === "board" ? "" : def.terminals.length > 6 ? "xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]" : "lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]"}`}>
            <div className="instrument flex flex-col gap-[var(--space-4)] p-[var(--space-4)] md:p-[var(--space-5)]">
              <div className="screen nx-canvas-grid overflow-hidden p-[var(--space-3)] md:p-[var(--space-5)]">
                <PinoutView def={def} active={active} onActive={setHover} onPin={togglePin} pinned={pinned} className={`mx-auto w-full ${layout?.kind === "board" ? (layout.width > 40 ? "max-w-[920px]" : "max-w-[600px]") : "max-w-[640px]"}`} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
                <Legend def={def} />
                {pinned && (
                  <button type="button" onClick={() => setPinned(null)} className="cursor-pointer border-0 bg-transparent p-0 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.1em] text-[var(--accent)] hover:text-[var(--fg)]">
                    Unpin {def.terminals.find((t) => t.id === pinned)?.name}
                  </button>
                )}
              </div>
              <p aria-live="polite" className="min-h-[1.5em] text-[13px] leading-[1.5] text-[var(--fg)]/85">
                {activeTerminal ? (
                  <>
                    <span className="font-[family-name:var(--font-mono)] text-[var(--accent)]">{activeTerminal.name}</span>
                    {activeTerminal.pin !== undefined && <span className="text-[var(--muted)]"> · pin {activeTerminal.pin}</span>}
                    {activeTerminal.description ? ` · ${activeTerminal.description}` : activeTerminal.functions?.length ? ` · ${activeTerminal.functions.join(", ")}` : ""}
                  </>
                ) : (
                  <span className="text-[var(--muted)]">{def.terminals.length} terminals. Select a pin for its functions.</span>
                )}
              </p>
            </div>
            <PinTable def={def} active={active} onActive={setHover} onPin={togglePin} />
          </div>
        </Section>

        {/* ---------- Ratings ---------- */}
        <Section id="typical" eyebrow="Electrical characteristics" title="Typical values">
          <ParamTable caption={`Typical characteristics of ${def.name}`} rows={def.typical} />
        </Section>
        <Section id="recommended" eyebrow="Design within" title="Recommended operating conditions">
          <ParamTable caption={`Recommended operating conditions of ${def.name}`} rows={def.recommended} />
        </Section>
        <Section id="absmax" eyebrow="Never exceed" title="Absolute maximum ratings">
          <div role="note" className="flex gap-[var(--space-3)] rounded-[var(--radius-md)] border border-[rgba(212,166,74,0.35)] bg-[var(--gold-soft)] px-[var(--space-4)] py-[var(--space-3)] text-[14px] leading-[1.55] text-[rgba(242,245,250,0.88)]">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="var(--gold)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
              <path d="M10 3 2.5 16.5h15z" />
              <path d="M10 8.5v3.5M10 14.4v.1" />
            </svg>
            <span>
              <strong className="font-medium text-[var(--gold)]">Stress ratings, not operating conditions.</strong> Exceeding any of them may permanently damage the part; operating at or near them is not implied and reduces reliability. Design to the recommended conditions above.
            </span>
          </div>
          <ParamTable caption={`Absolute maximum ratings of ${def.name}`} rows={def.absoluteMax} tone="gold" />
        </Section>

        {/* ---------- Applications / cautions ---------- */}
        <div className="grid gap-[var(--space-6)] lg:grid-cols-2">
          <Section id="applications" eyebrow="Where it is used" title="Applications">
            <BulletList items={def.applications} />
          </Section>
          {def.cautions && def.cautions.length > 0 && (
            <Section id="cautions" eyebrow="Before you wire it" title="Cautions">
              <BulletList items={def.cautions} tone="gold" />
            </Section>
          )}
        </div>

        {/* ---------- Verify + sources ---------- */}
        <div className="grid gap-[var(--space-6)] lg:grid-cols-2">
          {def.verify && def.verify.length > 0 && (
            <Section id="verify" eyebrow="Honesty" title="Verify against the datasheet">
              <div className="rounded-[var(--radius-md)] border border-dashed border-[rgba(212,166,74,0.45)] px-[var(--space-4)] py-[var(--space-4)]">
                <p className="mb-[var(--space-3)] text-[13.5px]">These figures vary by manufacturer, revision or module vendor, or could not be confirmed from a primary source. Check them for the exact part you use.</p>
                <BulletList items={def.verify} tone="gold" />
              </div>
            </Section>
          )}
          <Section id="sources" eyebrow="References" title="Sources">
            <ol className="m-0 flex list-none flex-col gap-[var(--space-3)] p-0">
              {def.sources.map((s, i) => (
                <li key={s.title} className="flex gap-3 text-[14px] leading-[1.5]">
                  <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">[{i + 1}]</span>
                  <span className="min-w-0">
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer noopener" className="text-[var(--fg)] underline decoration-[var(--border)] underline-offset-4 hover:text-[var(--accent)] hover:decoration-[var(--accent)]">
                        {s.title}
                      </a>
                    ) : (
                      <span className="text-[var(--fg)]">{s.title}</span>
                    )}
                    <span className="text-[var(--muted)]"> · {s.publisher}</span>
                    {s.note && <span className="block text-[12.5px] text-[var(--muted)]">{s.note}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        {/* ---------- Related ---------- */}
        {(related.length > 0 || lessons.length > 0) && (
          <div className="grid gap-[var(--space-6)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            {related.length > 0 && (
              <Section id="related" eyebrow="Works with" title="Related components">
                <ul className="m-0 grid list-none grid-cols-1 gap-[var(--space-3)] p-0 sm:grid-cols-2">
                  {related.map((r) => (
                    <li key={r.id}>
                      <Link href={`/components/${r.id}`} className="instrument group flex items-center gap-[var(--space-3)] p-[var(--space-3)] text-[var(--fg)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)]">
                        <span className="screen flex size-12 shrink-0 items-center justify-center text-[var(--muted)] group-hover:text-[var(--accent)]">
                          <Symbol id={r.id} size={34} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px]">{r.name}</span>
                          <span className="block truncate font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">{keySpecOf(r.id)}</span>
                        </span>
                        <IconArrow width={15} height={15} className="shrink-0 text-[var(--muted)] group-hover:text-[var(--accent)]" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {lessons.length > 0 && (
              <Section id="lessons" eyebrow="Learn" title="Related lessons">
                <ul className="m-0 flex list-none flex-col gap-[var(--space-2)] p-0">
                  {lessons.map((l) => (
                    <li key={l.slug}>
                      {l.stage === "available" ? (
                        <Link href={`/learn/${l.slug}`} className="group flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] text-[var(--fg)] hover:border-[#2a3550] hover:text-[var(--fg)]">
                          <span className="min-w-0">
                            <span className="block text-[14.5px]">{l.title}</span>
                            <span className="block font-[family-name:var(--font-mono)] text-[11.5px] capitalize text-[var(--muted)]">
                              {l.level} · {l.minutes} min
                            </span>
                          </span>
                          <IconArrow width={15} height={15} className="shrink-0 text-[var(--muted)] group-hover:text-[var(--accent)]" />
                        </Link>
                      ) : (
                        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
                          <span className="text-[14.5px] text-[var(--muted)]">{l.title}</span>
                          <span className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]">Planned</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )}
      </WorkspaceBody>
      <Inspector>{activeTerminal ? <PinInspector def={def} terminal={activeTerminal} /> : <PartInspector def={def} link={false} />}</Inspector>
    </AppShell>
  );
}
