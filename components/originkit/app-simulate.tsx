"use client";

// The /simulate workspace: function generator & oscilloscope, the DSP laboratory and the communication laboratory.
// Deep-linked as /simulate?lab=<scope|dsp|comms>&demo=<id> (lib/nexus/registry LABS). Every display is a generated
// signal or an educational model, labelled as such. DC circuit simulation (MNA) lives in the Build workspace: the card
// at the bottom links to it. Circuit results are never fed to these instruments as fabricated waveforms.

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

const LAB_SHORT: Record<LabId, string> = { scope: "Scope", dsp: "DSP", comms: "Comms" };
const LAB_LEAD: Record<LabId, string> = {
  scope: "A two-channel function generator feeding a dual-channel digital oscilloscope: trigger, cursors and automatic measurements computed from the acquired samples.",
  dsp: "Sampling, aliasing, quantization, the FFT and digital filters, each computed from real samples with the formulas beside the measured numbers.",
  comms: "Analog and digital modulation from AM to QPSK: message, carrier and output on one time axis, the spectrum by FFT, constellations recovered from the samples.",
};

function resolve(labParam: string | null, demoParam: string | null) {
  const lab = LABS.find((l) => l.id === labParam) ?? LABS[0];
  const demo = lab.demos.find((d) => d.id === demoParam) ?? lab.demos[0];
  return { lab, demo };
}

function Sidebar({ lab, demo }: { lab: LabId; demo?: string }) {
  return (
    <nav aria-label="Labs" className="flex flex-col gap-[var(--space-3)]">
      {LABS.map((l) => {
        const activeLab = l.id === lab;
        return (
          <div key={l.id} className="flex flex-col gap-0.5">
            <Link
              href={labHref(l.id)}
              aria-current={activeLab && l.demos.length === 0 ? "page" : undefined}
              className={`flex min-h-9 items-center rounded-[var(--radius-sm)] px-[var(--space-3)] text-[13px] leading-[1.3] ${activeLab ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
            >
              {l.title}
            </Link>
            {l.demos.map((d) => {
              const active = activeLab && d.id === demo;
              return (
                <Link
                  key={d.id}
                  href={labHref(l.id, d.id)}
                  aria-current={active ? "page" : undefined}
                  className={`relative ml-[var(--space-3)] flex h-8 items-center rounded-[var(--radius-sm)] px-[var(--space-3)] text-[13px] ${active ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"}`}
                >
                  {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-px bg-[var(--accent)]" />}
                  {d.title}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function SimulateWorkspace() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { lab, demo } = resolve(params.get("lab"), params.get("demo"));

  const go = useCallback(
    (labId: LabId, demoId?: string) => {
      const href = labHref(labId, demoId);
      router.replace(href.replace("/simulate", pathname || "/simulate"), { scroll: false });
    },
    [router, pathname],
  );

  const title = demo ? `${demo.title}` : lab.title;
  useTrackRecent({ kind: "instrument", id: demo ? `${lab.id}-${demo.id}` : lab.id, title: demo ? `${demo.title} · ${LAB_SHORT[lab.id]}` : lab.title, href: labHref(lab.id, demo?.id) });

  return (
    <AppShell
      section="simulate"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Simulate", href: "/simulate" }, { label: title }]}
      sidebar={<Sidebar lab={lab.id} demo={demo?.id} />}
      sidebarTitle="Labs"
      inspectorFallback={
        <InspectorSection title="Simulate">
          <p className="m-0 text-[13px] leading-[1.55] text-[var(--muted)]">Generated signals and educational models. DC circuit simulation runs in the Build workspace; transient and AC analysis are planned.</p>
          <Link href="/build?tab=results" className="text-[13px] text-[var(--accent)] hover:underline">Open DC circuit analysis →</Link>
        </InspectorSection>
      }
    >
      <WorkspaceBody wide>
        <WorkspaceHeader eyebrow="Simulate" title={lab.title} lead={LAB_LEAD[lab.id]} />
        <div className="-mt-[var(--space-4)] flex flex-col gap-[var(--space-3)]">
          <div>
          <Segmented
            label="Laboratory"
            value={lab.id}
            onChange={(v) => go(v, LABS.find((l) => l.id === v)?.demos[0]?.id)}
            options={LABS.map((l) => ({ v: l.id, label: LAB_SHORT[l.id] }))}
          />
          </div>
          {lab.demos.length > 0 && (
            <div className="-mx-[var(--space-4)] overflow-x-auto px-[var(--space-4)] md:mx-0 md:px-0">
              <Segmented size="sm" label={`${lab.title} demos`} value={demo?.id ?? ""} onChange={(v) => go(lab.id, v)} options={lab.demos.map((d) => ({ v: d.id, label: d.title }))} />
            </div>
          )}
        </div>
        {lab.id === "scope" ? <ScopeLab /> : lab.id === "dsp" ? <DspLab key={demo?.id} demo={demo?.id ?? "sampling"} /> : <CommsLab key={demo?.id} demo={demo?.id ?? "am"} />}
        <section aria-labelledby="dc-entry" className="instrument grid gap-[var(--space-4)] p-[var(--space-5)] md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="flex flex-col gap-[var(--space-2)]">
            <span className="label">DC circuit analysis · available</span>
            <h2 id="dc-entry" className="m-0 text-[22px] tracking-[-0.02em]">Solve a real circuit, not a waveform.</h2>
            <p className="m-0 max-w-[68ch] text-[14px] leading-[1.6] text-[var(--muted)]">
              Build on the breadboard or in the schematic, then solve the DC operating point with Modified Nodal Analysis: node voltages, branch currents, power, LED and diode
              currents from the Shockley model, and a multimeter that can model its own loading. The solver reports floating nodes, source conflicts and non-convergence instead of guessing.
            </p>
          </div>
          <div className="flex flex-wrap gap-[var(--space-2)]">
            <Link href="/build?example=divider&tab=results" className="btn btn-primary h-10! px-4! text-[14px]!">
              Open a voltage divider
            </Link>
            <Link href="/build?tab=results" className="btn btn-ghost h-10! px-4! text-[14px]!">
              DC results
            </Link>
          </div>
        </section>
        <p className="m-0 border-t border-[var(--border)] pt-[var(--space-4)] text-[13px] leading-[1.6] text-[var(--muted)]">
          Honest scope: the instruments above show generated signals and ideal educational models, computed sample by sample. They do not measure a circuit. DC results from the Build workspace are not shown here as waveforms; transient analysis, which would produce real circuit waveforms, is planned.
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
            <WorkspaceHeader eyebrow="Simulate" title="Simulate" lead="Loading the instruments." />
          </WorkspaceBody>
        </AppShell>
      }
    >
      <SimulateWorkspace />
    </Suspense>
  );
}
