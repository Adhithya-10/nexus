"use client";

// /build — the Build workspace foundation. Honest scope: the breadboard/schematic editors are Phase 5. What works now:
// the series-loop design preview (from the homepage), and the shared netlist model with live electrical rule checks,
// a bill of materials and versioned JSON export, run on reference circuits and the 21-part component library.

import Link from "next/link";
import { useMemo, useState } from "react";

import AppShell, { InspectorSection } from "@/components/originkit/ui/shell/app-shell";
import { CopyButton, Segmented, WorkspaceBody, WorkspaceHeader } from "@/components/originkit/ui/shell/controls";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";
import { StageBadge, type Stage } from "@/components/originkit/ui/shared/status";
import SeriesLoop from "@/components/originkit/ui/build/workspace";
import { Symbol as PartSymbol } from "@/components/originkit/ui/parts/symbols";
import { bom, erc, exportProject, REFERENCE_CIRCUITS, type ErcFinding } from "@/lib/nexus/build/netlist";
import { COMPONENTS, lookup } from "@/lib/nexus/components";
import { COMPONENT_CATEGORIES } from "@/lib/nexus/registry";
import type { Project } from "@/lib/nexus/models";

const ROADMAP: { name: string; stage: Stage }[] = [
  { name: "Series-loop design preview", stage: "preview" },
  { name: "Netlist model, rule checks & BOM", stage: "preview" },
  { name: "Versioned project JSON export", stage: "available" },
  { name: "Schematic editor", stage: "development" },
  { name: "Drag-and-drop breadboard", stage: "development" },
  { name: "Code editor · Arduino, ESP32, Pico", stage: "planned" },
  { name: "PCB layout", stage: "planned" },
];

const SEVERITY: Record<ErcFinding["severity"], { label: string; cls: string }> = {
  error: { label: "Error", cls: "text-[#ff7a85] border-[#ff7a85]/40" },
  warning: { label: "Warning", cls: "text-[var(--gold)] border-[var(--gold)]/40" },
  info: { label: "Info", cls: "text-[var(--muted)] border-[var(--border)]" },
};

export default function AppBuild() {
  useTrackRecent({ kind: "page", id: "build", title: "Build workspace", href: "/build" });
  const [view, setView] = useState<"loop" | "netlist">("loop");
  const [circuitId, setCircuitId] = useState(REFERENCE_CIRCUITS[0].circuit.id);
  const ref = REFERENCE_CIRCUITS.find((r) => r.circuit.id === circuitId) ?? REFERENCE_CIRCUITS[0];
  const c = ref.circuit;
  const findings = useMemo(() => erc(c, lookup), [c]);
  const lines = useMemo(() => bom(c, lookup), [c]);
  const json = useMemo(() => {
    const p: Project = { schema: "nexus.project", version: 1, id: c.id, name: c.name, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", circuits: [c] };
    return exportProject(p);
  }, [c]);
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;

  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${c.id}.nexus.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const palette = (
    <div className="flex flex-col gap-[var(--space-3)] px-[var(--space-2)]">
      {COMPONENT_CATEGORIES.map((cat) => {
        const parts = COMPONENTS.filter((p) => p.category === cat.id);
        if (parts.length === 0) return null;
        return (
          <div key={cat.id} className="flex flex-col gap-0.5">
            <span className="px-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]/70">{cat.label}</span>
            {parts.map((p) => (
              <Link key={p.id} href={`/components/${p.id}`} className="flex h-8 items-center gap-2 rounded-[var(--radius-xs)] px-1 text-[13px] text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]">
                <span className="inline-flex w-6 shrink-0 justify-center text-[var(--fg)]">
                  <PartSymbol id={p.id} size={20} />
                </span>
                <span className="truncate">{p.name}</span>
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );

  return (
    <AppShell
      section="build"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Build" }]}
      sidebar={palette}
      sidebarTitle="Component palette"
      noInspector
      inspectorFallback={
        <InspectorSection title="Build status">
          {ROADMAP.map((r) => (
            <div key={r.name} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="text-[var(--fg)]">{r.name}</span>
              <StageBadge stage={r.stage} />
            </div>
          ))}
        </InspectorSection>
      }
    >
      <WorkspaceBody wide>
        <WorkspaceHeader
          eyebrow="Build · foundation"
          title={
            <>
              Design workspace, <span className="text-[var(--muted)]">built on a real netlist.</span>
            </>
          }
          lead="The breadboard and schematic editors arrive in Phase 5. Two things work now: a series-loop design preview, and the shared circuit model that every editor, simulator and exporter will use, with its live rule checks and bill of materials."
          actions={<StageBadge stage="development" />}
        />

        <Segmented
          label="Build view"
          value={view}
          onChange={setView}
          options={[
            { v: "loop", label: "Series loop" },
            { v: "netlist", label: "Netlist" },
          ]}
        />

        {view === "loop" ? (
          <section aria-label="Series-loop preview" className="flex flex-col gap-[var(--space-4)]">
            <SeriesLoop />
            <p className="max-w-[72ch] text-[14px] text-[var(--muted)]">
              DC operating point of one series loop, with LEDs modelled as constant voltage drops (an educational model). Wire-level editing,
              arbitrary topologies and nodal analysis come with the schematic editor and the circuit simulation engine.
            </p>
          </section>
        ) : (
          <section aria-label="Netlist inspector" className="grid gap-[var(--space-5)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-[var(--space-5)]">
              <div className="flex flex-col gap-[var(--space-2)]">
                <span className="label-muted">Reference circuit</span>
                <div className="flex flex-col gap-1" role="radiogroup" aria-label="Reference circuit">
                  {REFERENCE_CIRCUITS.map((r) => {
                    const on = r.circuit.id === circuitId;
                    return (
                      <button
                        key={r.circuit.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setCircuitId(r.circuit.id)}
                        className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-[var(--radius-md)] border px-[var(--space-4)] py-[var(--space-3)] text-left transition-colors ${
                          on ? "border-[var(--accent)]/60 bg-[rgba(34,211,238,0.05)]" : "border-[var(--border)] bg-transparent hover:border-[#2a3550]"
                        }`}
                      >
                        <span className="text-[15px] text-[var(--fg)]">{r.circuit.name}</span>
                        <span className="text-[13px] text-[var(--muted)]">{r.blurb}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="instrument overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
                  <span className="label-muted">Nets</span>
                  <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{c.nets.length} nets · {c.instances.length} parts</span>
                </div>
                <ul className="m-0 list-none p-0">
                  {c.nets.map((n) => (
                    <li key={n.id} className="flex flex-wrap items-baseline gap-x-[var(--space-3)] gap-y-1 border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] last:border-b-0">
                      <span className={`w-20 shrink-0 font-[family-name:var(--font-mono)] text-[13px] ${n.id === c.ground ? "text-[var(--muted)]" : "text-[var(--accent)]"}`}>{n.name ?? n.id}</span>
                      <span className="flex flex-wrap gap-1.5">
                        {n.nodes.map((node) => {
                          const inst = c.instances.find((i) => i.ref === node.ref);
                          const t = lookup(inst?.component ?? "")?.terminals.find((x) => x.id === node.terminal);
                          return (
                            <span key={`${node.ref}.${node.terminal}`} className="rounded-[var(--radius-xs)] border border-[var(--border)] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[12px] text-[var(--fg)]">
                              {node.ref}.{t?.name ?? node.terminal}
                            </span>
                          );
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-col gap-[var(--space-5)]">
              <div className="instrument overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
                  <span className="label-muted">Electrical rule check</span>
                  <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">
                    {errors} error{errors === 1 ? "" : "s"} · {warnings} warning{warnings === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="m-0 list-none p-0" aria-live="polite">
                  {findings.length === 0 && <li className="px-[var(--space-4)] py-[var(--space-3)] text-[14px] text-[var(--accent)]">All checks pass.</li>}
                  {findings.map((f, i) => (
                    <li key={i} className="flex items-start gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] last:border-b-0">
                      <span className={`mt-0.5 shrink-0 rounded-[var(--radius-xs)] border px-1.5 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.08em] ${SEVERITY[f.severity].cls}`}>{SEVERITY[f.severity].label}</span>
                      <span className="text-[14px] text-[var(--fg)]">
                        {f.message} <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{f.code}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="instrument overflow-x-auto">
                <div className="border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
                  <span className="label-muted">Bill of materials</span>
                </div>
                <table className="w-full border-collapse text-left text-[14px]">
                  <thead>
                    <tr className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
                      <th className="px-[var(--space-4)] py-2 font-normal">Qty</th>
                      <th className="px-2 py-2 font-normal">Refs</th>
                      <th className="px-2 py-2 font-normal">Part</th>
                      <th className="px-[var(--space-4)] py-2 font-normal">Parameters</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.refs.join()} className="border-t border-[var(--border)]">
                        <td className="px-[var(--space-4)] py-2 font-[family-name:var(--font-mono)] tabular-nums">{l.quantity}</td>
                        <td className="px-2 py-2 font-[family-name:var(--font-mono)] text-[var(--muted)]">{l.refs.join(", ")}</td>
                        <td className="px-2 py-2">
                          <Link href={`/components/${l.component}`} className="text-[var(--fg)] hover:text-[var(--accent)]">{l.name}</Link>
                        </td>
                        <td className="px-[var(--space-4)] py-2 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{l.value || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                <CopyButton text={json} label="Copy project JSON" />
                <button type="button" onClick={download} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-3 text-[13px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)]">
                  Download .nexus.json
                </button>
                <span className="text-[12px] text-[var(--muted)]">schema nexus.project · version 1</span>
              </div>
            </div>
          </section>
        )}

        <section aria-labelledby="build-roadmap" className="flex flex-col gap-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-5)]">
          <h2 id="build-roadmap" className="label-muted m-0 font-normal">Build roadmap</h2>
          <ul className="m-0 grid list-none gap-x-[var(--space-6)] p-0 sm:grid-cols-2 xl:grid-cols-3">
            {ROADMAP.map((r) => (
              <li key={r.name} className="flex min-h-11 items-center justify-between gap-3 border-b border-[var(--border)] py-2 text-[14px] text-[var(--fg)]">
                {r.name}
                <StageBadge stage={r.stage} />
              </li>
            ))}
          </ul>
        </section>
      </WorkspaceBody>
    </AppShell>
  );
}
