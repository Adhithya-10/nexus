"use client";

import { useId, useRef, useState, type ComponentType, type KeyboardEvent } from "react";
import GemStage from "@/components/originkit/ui/toolkit/gem-stage";
import OhmCalculator from "@/components/originkit/ui/toolkit/ohm-calculator";
import DividerCalculator from "@/components/originkit/ui/toolkit/divider-calculator";
import LedCalculator from "@/components/originkit/ui/toolkit/led-calculator";
import { ToolkitStyles } from "@/components/originkit/ui/toolkit/parts";
import { StageBadge, type Stage } from "@/components/originkit/ui/shared/status";

// The toolkit's bench: the tool list on the left, and one instrument with a tab per calculator.
// The list's available tools switch the instrument's tab, so the state lives here.

type TabKey = "ohm" | "divider" | "led";

const TABS: { key: TabKey; label: string; Panel: ComponentType }[] = [
  { key: "ohm", label: "Ohm's law", Panel: OhmCalculator },
  { key: "divider", label: "Voltage divider", Panel: DividerCalculator },
  { key: "led", label: "LED resistor", Panel: LedCalculator },
];

const TOOLS: { name: string; stage: Stage; tab?: TabKey; href?: string; note: string }[] = [
  { name: "Ohm's law", stage: "available", tab: "ohm", note: "Current and power from V and R" },
  { name: "Voltage divider", stage: "available", tab: "divider", note: "Vout, loaded or not" },
  { name: "LED series resistor", stage: "available", tab: "led", note: "E12 value, colour code, rating" },
  { name: "Resistor colour code", stage: "available", href: "/toolkit?tool=colour-code-decoder", note: "Decode and encode 4, 5 and 6 bands" },
  { name: "RC time constant", stage: "available", href: "/toolkit?tool=rc-time-constant", note: "τ = R × C, charge curves" },
  { name: "Capacitive reactance", stage: "available", href: "/toolkit?tool=capacitive-reactance", note: "Xc = 1 / (2πfC)" },
];

export default function Instrument() {
  const id = useId();
  const [tab, setTab] = useState<TabKey>("ohm");
  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({ ohm: null, divider: null, led: null });
  const benchRef = useRef<HTMLDivElement>(null);

  const tabId = (k: TabKey) => `${id}-tab-${k}`;
  const panelId = (k: TabKey) => `${id}-panel-${k}`;

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.key === tab);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const k = TABS[next].key;
    setTab(k);
    tabRefs.current[k]?.focus();
  }

  function openFromList(k: TabKey) {
    setTab(k);
    // Stacked (below lg) the bench sits under the list: bring it into view.
    const el = benchRef.current;
    if (!el || window.matchMedia("(min-width: 1024px)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  return (
    <div className="grid gap-[var(--space-7)] lg:grid-cols-12 lg:gap-[var(--space-6)]">
      <ToolkitStyles />

      {/* Tool list */}
      <nav aria-label="Toolkit calculators" className="lg:col-span-4" data-reveal>
        <ol className="m-0 list-none border-t border-[var(--border)] p-0">
          {TOOLS.map((t, n) => {
            const active = t.tab === tab;
            const inner = (
              <>
                <span className="label-muted w-6 shrink-0 pt-[3px]" aria-hidden="true">
                  {String(n + 1).padStart(2, "0")}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={`text-[length:var(--text-body)] ${active ? "text-[var(--fg)]" : t.stage === "available" ? "text-[var(--fg)]" : "text-[var(--muted)]"}`} style={{ fontWeight: active ? 500 : 400 }}>
                    {t.name}
                  </span>
                  <span className="text-[length:var(--text-small)] text-[var(--muted)]">{t.note}</span>
                </span>
                <StageBadge stage={t.stage} className="mt-0.5" />
              </>
            );
            const row = "relative flex w-full items-start gap-[var(--space-3)] py-[var(--space-3)] pl-[var(--space-3)] pr-[var(--space-1)] text-left";
            return (
              <li key={t.name} className="border-b border-[var(--border)]">
                {t.tab ? (
                  <button
                    type="button"
                    onClick={() => openFromList(t.tab as TabKey)}
                    aria-controls={panelId(t.tab)}
                    aria-current={active ? "true" : undefined}
                    className={`${row} min-h-12 cursor-pointer rounded-[var(--radius-xs)] border-0 bg-transparent transition-colors duration-[var(--dur-fast)] hover:bg-[rgba(242,245,250,0.03)] ${
                      active ? "bg-[rgba(34,211,238,0.04)]" : ""
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-[var(--space-3)] bottom-[var(--space-3)] w-[2px] origin-top rounded-full bg-[var(--accent)] transition-transform duration-[var(--dur-med)] ease-[var(--ease-out)] motion-reduce:transition-none"
                      style={{ transform: `scaleY(${active ? 1 : 0})` }}
                    />
                    {inner}
                  </button>
                ) : t.href ? (
                  <a href={t.href} className={`${row} min-h-12 hover:text-[var(--fg)]`}>
                    {inner}
                  </a>
                ) : (
                  <div className={row}>{inner}</div>
                )}
              </li>
            );
          })}
        </ol>
        <p className="mt-[var(--space-4)] text-[length:var(--text-small)] text-[var(--muted)]">
          Results to three significant figures. Resistances accept k and M, so 4.7k is 4700 Ω.
        </p>
      </nav>

      {/* The bench instrument */}
      <div ref={benchRef} className="instrument min-w-0 scroll-mt-[var(--space-8)] lg:col-span-8" data-reveal data-reveal-delay="1">
        <div className="flex flex-col gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] sm:flex-row sm:items-center sm:justify-between sm:px-[var(--space-5)]">
          <div className="flex items-center gap-[var(--space-3)]">
            <span className="grid size-10 place-items-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c]">
              <GemStage size={40} />
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-gold" style={{ fontFamily: "var(--font-mono)", fontSize: 12, letterSpacing: "0.14em" }}>
                NEXUS · BENCH
              </span>
              <span className="label-muted">Model TK-3 · 3 instruments</span>
            </span>
          </div>

          <div className="-mx-[var(--space-4)] overflow-x-auto px-[var(--space-4)] sm:mx-0 sm:px-0 [scrollbar-width:none]">
            <div role="tablist" aria-label="Calculator" aria-orientation="horizontal" onKeyDown={onTabKey} className="nx-seg w-max">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  ref={(el) => {
                    tabRefs.current[t.key] = el;
                  }}
                  id={tabId(t.key)}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  aria-controls={panelId(t.key)}
                  tabIndex={tab === t.key ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  className="h-11 whitespace-nowrap sm:h-10"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {TABS.map(({ key, Panel }) => (
          <div
            key={key}
            id={panelId(key)}
            role="tabpanel"
            aria-labelledby={tabId(key)}
            hidden={tab !== key}
            className="p-[var(--space-4)] sm:p-[var(--space-5)] lg:p-[var(--space-6)]"
          >
            <Panel />
          </div>
        ))}

        <div aria-hidden="true" className="flex items-center justify-between gap-[var(--space-3)] border-t border-[var(--border)] px-[var(--space-4)] py-[var(--space-2)] sm:px-[var(--space-5)]" style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em" }}>
          <span className="text-[var(--muted)]">3 S.F. · SI PREFIXES</span>
          <span className="text-[var(--muted)]">E12 ±5 %</span>
        </div>
      </div>
    </div>
  );
}
