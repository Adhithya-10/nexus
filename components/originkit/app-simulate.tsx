"use client";

// The /simulate workspace. Eight modes behind one switch:
//   circuit analysis  dc | ac | tran | analysis | digital   (solved from a circuit: badge "Circuit simulation")
//   instruments       scope | dsp | comms        (generated signals and educational models, as before)
// Deep links: /simulate?lab=<mode>[&example=<template id>|my-build] for the analyses, and the unchanged
// /simulate?lab=<scope|dsp|comms>&demo=<id> (lib/nexus/registry LABS, used by ⌘K search). No ?lab opens DC.
// Every display keeps its origin badge: circuit simulation, generated signal or educational model are never mixed.

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";

import { LABS, labHref, type LabId } from "@/lib/nexus/registry";
import AppShell, { InspectorSection } from "@/components/originkit/ui/shell/app-shell";
import { Segmented, WorkspaceBody, WorkspaceHeader } from "@/components/originkit/ui/shell/controls";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";
import CommsLab from "@/components/originkit/ui/instruments/labs/comms-lab";
import DspLab from "@/components/originkit/ui/instruments/labs/dsp-lab";
import ScopeLab from "@/components/originkit/ui/instruments/labs/scope-lab";
import AcPanel from "@/components/originkit/ui/simulate-app/ac-panel";
import DcPanel from "@/components/originkit/ui/simulate-app/dc-panel";
import TranPanel from "@/components/originkit/ui/simulate-app/tran-panel";

const DigitalLab = dynamic(() => import("@/components/originkit/ui/simulate/digital/DigitalLab"), {
  ssr: false,
  loading: () => <p className="m-0 text-[13px] text-[var(--muted)]">Loading the digital logic lab…</p>,
});

const AnalysisLab = dynamic(() => import("@/components/originkit/ui/simulate-app/analysis/analysis-lab"), {
  ssr: false,
  loading: () => <p className="m-0 text-[13px] text-[var(--muted)]">Loading the analysis lab…</p>,
});

type AnalysisId = "dc" | "ac" | "tran" | "analysis" | "digital";
type ModeId = AnalysisId | LabId;

const ANALYSES: ReadonlyArray<{ id: AnalysisId; title: string; short: string; lead: string }> = [
  { id: "dc", title: "DC operating point", short: "DC", lead: "Modified nodal analysis of the circuit at rest: node voltages, branch currents, power and transistor regions, with the solver's diagnostics instead of guesses." },
  { id: "ac", title: "AC sweep", short: "AC", lead: "Small-signal frequency response by complex MNA: a Bode plot of magnitude and phase on a decade grid, with −3 dB and resonance markers found from the solved curve." },
  { id: "tran", title: "Transient", short: "Transient", lead: "Time-domain simulation with companion models (backward Euler or trapezoidal), shown on a circuit-driven oscilloscope with cursors, measurements and CSV export." },
  { id: "analysis", title: "Advanced analysis", short: "Analysis", lead: "Parameter sweeps, tolerance corners, seeded Monte Carlo, sensitivity, standard-value optimisation and a power and thermal summary, each computed by re-solving the circuit with the DC, AC or transient solver." },
  { id: "digital", title: "Digital logic", short: "Digital", lead: "Event-driven simulation of ideal gates and flip-flops: toggle inputs, probe nets into a logic analyser and read the truth table." },
];
const LAB_SHORT: Record<LabId, string> = { scope: "Signal generator", dsp: "DSP lab", comms: "Comms lab" };
const LAB_LEAD: Record<LabId, string> = {
  scope: "A two-channel function generator feeding a dual-channel digital oscilloscope: trigger, cursors and automatic measurements computed from the acquired samples.",
  dsp: "Sampling, aliasing, quantization, the FFT and digital filters, each computed from real samples with the formulas beside the measured numbers.",
  comms: "Analog and digital modulation from AM to QPSK: message, carrier and output on one time axis, the spectrum by FFT, constellations recovered from the samples.",
};
const MODES: ReadonlyArray<{ v: ModeId; label: string }> = [...ANALYSES.map((a) => ({ v: a.id, label: a.short })), ...LABS.map((l) => ({ v: l.id, label: LAB_SHORT[l.id] }))];

const isAnalysis = (m: string | null): m is AnalysisId => ANALYSES.some((a) => a.id === m);
const analysisHref = (id: AnalysisId, example?: string | null) => `/simulate?lab=${id}${example ? `&example=${encodeURIComponent(example)}` : ""}`;

function resolveLab(labParam: string | null, demoParam: string | null) {
  const lab = LABS.find((l) => l.id === labParam) ?? LABS[0];
  const demo = lab.demos.find((d) => d.id === demoParam) ?? lab.demos[0];
  return { lab, demo };
}

const navLink = (active: boolean) =>
  `relative flex h-8 items-center rounded-[var(--radius-sm)] px-[var(--space-3)] text-[13px] ${active ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"}`;

function Sidebar({ mode, demo }: { mode: ModeId; demo?: string }) {
  return (
    <nav aria-label="Simulate modes" className="flex flex-col gap-[var(--space-4)]">
      <div className="flex flex-col gap-0.5">
        <span className="px-[var(--space-3)] pb-1 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--gold)]">Circuit analysis</span>
        {ANALYSES.map((a) => (
          <Link key={a.id} href={analysisHref(a.id)} aria-current={mode === a.id ? "page" : undefined} className={navLink(mode === a.id)}>
            {mode === a.id && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-px bg-[var(--accent)]" />}
            {a.title}
          </Link>
        ))}
      </div>
      <div className="flex flex-col gap-[var(--space-3)]">
        <span className="px-[var(--space-3)] font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--muted)]">Instruments and models</span>
        {LABS.map((l) => {
          const activeLab = l.id === mode;
          return (
            <div key={l.id} className="flex flex-col gap-0.5">
              <Link
                href={labHref(l.id)}
                aria-current={activeLab && l.demos.length === 0 ? "page" : undefined}
                className={`relative flex min-h-9 items-center rounded-[var(--radius-sm)] px-[var(--space-3)] text-[13px] leading-[1.3] ${activeLab ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
              >
                {activeLab && l.demos.length === 0 && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-px bg-[var(--accent)]" />}
                {l.title}
              </Link>
              {l.demos.map((d) => {
                const active = activeLab && d.id === demo;
                return (
                  <Link key={d.id} href={labHref(l.id, d.id)} aria-current={active ? "page" : undefined} className={`ml-[var(--space-3)] ${navLink(active)}`}>
                    {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-px bg-[var(--accent)]" />}
                    {d.title}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
    </nav>
  );
}

function SimulateWorkspace() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const labParam = params.get("lab");
  const mode: ModeId = isAnalysis(labParam) ? labParam : LABS.some((l) => l.id === labParam) ? (labParam as LabId) : "dc";
  const analysis = isAnalysis(mode) ? ANALYSES.find((a) => a.id === mode)! : null;
  const { lab, demo } = resolveLab(analysis ? "scope" : mode, params.get("demo"));
  const example = params.get("example");

  const nav = useCallback((href: string) => router.replace(href.replace("/simulate", pathname || "/simulate"), { scroll: false }), [router, pathname]);
  const goMode = (m: ModeId) => (isAnalysis(m) ? nav(analysisHref(m)) : nav(labHref(m, LABS.find((l) => l.id === m)?.demos[0]?.id)));
  const onExample = (id: string) => analysis && nav(analysisHref(analysis.id, id));

  const title = analysis ? analysis.title : demo ? demo.title : lab.title;
  const recentId = analysis ? `sim-${analysis.id}` : demo ? `${lab.id}-${demo.id}` : lab.id;
  const recentTitle = analysis ? `${analysis.title} · Simulate` : demo ? `${demo.title} · ${LAB_SHORT[lab.id]}` : lab.title;
  useTrackRecent({ kind: "instrument", id: recentId, title: recentTitle, href: analysis ? analysisHref(analysis.id) : labHref(lab.id, demo?.id) });

  return (
    <AppShell
      section="simulate"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Simulate", href: "/simulate" }, { label: title }]}
      sidebar={<Sidebar mode={mode} demo={analysis ? undefined : demo?.id} />}
      sidebarTitle="Modes"
      inspectorFallback={
        <InspectorSection title="Simulate">
          <p className="m-0 text-[13px] leading-[1.55] text-[var(--muted)]">
            DC, AC and transient results are solved from a circuit (an example or your Build circuit). The signal generator, DSP and comms labs show generated signals and educational models, and are badged that way.
          </p>
          <Link href="/build" className="text-[13px] text-[var(--accent)] hover:underline">Open Build →</Link>
        </InspectorSection>
      }
    >
      <WorkspaceBody wide>
        <WorkspaceHeader eyebrow={analysis ? "Simulate · circuit analysis" : "Simulate · instruments"} title={analysis ? analysis.title : lab.title} lead={analysis ? analysis.lead : LAB_LEAD[lab.id]} />
        <div className="-mt-[var(--space-4)] flex min-w-0 flex-col gap-[var(--space-3)]">
          <div className="-mx-[var(--space-4)] overflow-x-auto px-[var(--space-4)] md:mx-0 md:px-0">
            <Segmented label="Analysis mode" value={mode} onChange={goMode} options={MODES} />
          </div>
          {!analysis && lab.demos.length > 0 && (
            <div className="-mx-[var(--space-4)] overflow-x-auto px-[var(--space-4)] md:mx-0 md:px-0">
              <Segmented size="sm" label={`${lab.title} demos`} value={demo?.id ?? ""} onChange={(v) => nav(labHref(lab.id, v))} options={lab.demos.map((d) => ({ v: d.id, label: d.title }))} />
            </div>
          )}
        </div>
        {mode === "dc" ? (
          <DcPanel example={example} onExample={onExample} />
        ) : mode === "ac" ? (
          <AcPanel example={example} onExample={onExample} />
        ) : mode === "tran" ? (
          <TranPanel example={example} onExample={onExample} />
        ) : mode === "analysis" ? (
          <AnalysisLab example={example} onExample={onExample} />
        ) : mode === "digital" ? (
          <DigitalLab />
        ) : mode === "scope" ? (
          <ScopeLab />
        ) : mode === "dsp" ? (
          <DspLab key={demo?.id} demo={demo?.id ?? "sampling"} />
        ) : (
          <CommsLab key={demo?.id} demo={demo?.id ?? "am"} />
        )}
        <p className="m-0 border-t border-[var(--border)] pt-[var(--space-4)] text-[13px] leading-[1.6] text-[var(--muted)]">
          {analysis
            ? analysis.id === "digital"
              ? "Honest scope: ideal gates with integer tick delays; no analog behaviour, propagation spread or mixed-signal coupling."
              : "Honest scope: results are solved from the circuit's equations with the models listed in each panel. Transistors are linearised at the DC operating point in AC and run quasi-statically in transient (no junction or gate capacitance); ICs and boards have no circuit model and are rejected with a diagnostic; diodes have no junction capacitance. Nothing is shown when the solver reports an error."
            : "Honest scope: these instruments show generated signals and ideal educational models, computed sample by sample. They do not measure a circuit; circuit waveforms are in the Transient mode, badged Circuit simulation."}
        </p>
      </WorkspaceBody>
    </AppShell>
  );
}

export default function AppSimulate() {
  return (
    <Suspense
      fallback={
        <AppShell section="simulate" crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Simulate" }]}>
          <WorkspaceBody wide>
            <WorkspaceHeader eyebrow="Simulate" title="Simulate" lead="Loading the workspace." />
          </WorkspaceBody>
        </AppShell>
      }
    >
      <SimulateWorkspace />
    </Suspense>
  );
}
