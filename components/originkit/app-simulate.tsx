"use client";

// The /simulate workspace: function generator & oscilloscope, the DSP laboratory and the communication laboratory.
// Deep-linked as /simulate?lab=<scope|dsp|comms>&demo=<id> (lib/nexus/registry LABS). Every display is a generated
// signal or an educational model, labelled as such; there is no circuit simulation engine behind these yet.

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
          <p className="m-0 text-[13px] leading-[1.55] text-[var(--muted)]">Generated signals and educational models. Circuit simulation (MNA / SPICE) is in development.</p>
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
        <p className="m-0 border-t border-[var(--border)] pt-[var(--space-4)] text-[13px] leading-[1.6] text-[var(--muted)]">
          Honest scope: these instruments show generated signals and ideal educational models, computed sample by sample. They do not measure a circuit. Circuit-driven probing arrives with the circuit simulation engine, which is in development.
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
