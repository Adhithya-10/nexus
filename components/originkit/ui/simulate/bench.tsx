"use client";

// The homepage Simulate bench: one instrument area that switches between the RC filter analyser and the signal
// generator's scope. Both stay mounted (hidden when not shown) so their settings survive the switch.

import { useState } from "react";

import Scope from "@/components/originkit/ui/signals-lean/scope";
import Analyser from "./analyser";

type Tab = "analyser" | "generator";

export default function Bench() {
  const [tab, setTab] = useState<Tab>("analyser");
  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
        <div className="nx-seg" role="tablist" aria-label="Instrument">
          {([
            ["analyser", "Filter analyser"],
            ["generator", "Signal generator"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" id={`sim-tab-${id}`} aria-controls={`sim-panel-${id}`} aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <span className="inline-flex h-6 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] px-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
          <span aria-hidden="true" className={`size-1.5 rounded-full ${tab === "analyser" ? "bg-[var(--gold)]" : "bg-[var(--accent)]"}`} />
          {tab === "analyser" ? "Analytic circuit model" : "Generated signal · not a circuit measurement"}
        </span>
      </div>
      <div role="tabpanel" id="sim-panel-analyser" aria-labelledby="sim-tab-analyser" hidden={tab !== "analyser"}>
        <Analyser />
      </div>
      <div role="tabpanel" id="sim-panel-generator" aria-labelledby="sim-tab-generator" hidden={tab !== "generator"}>
        <Scope />
      </div>
    </div>
  );
}
