"use client";

// /projects — the Project Hub inside the workspace: the three reference builds with their wiring diagrams, each part
// linked to its datasheet page in the Component Explorer and to the lessons and calculators that explain it.
// Honest status: tutorials (step-by-step wiring and firmware) are being written; saving your own projects arrives with Build.

import Link from "next/link";
import { useState } from "react";

import AppShell, { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { WorkspaceBody, WorkspaceHeader } from "@/components/originkit/ui/shell/controls";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";
import { StageBadge } from "@/components/originkit/ui/shared/status";
import WiringDiagram from "@/components/originkit/ui/projects/diagram";
import { PROJECTS } from "@/components/originkit/ui/projects/data";
import { getComponent } from "@/lib/nexus/components";
import { CALCULATORS, calculatorHref, lessonBySlug } from "@/lib/nexus/registry";

/** Parts each project uses, by stable component id, plus the lessons and tools behind it. */
const LINKS: Record<string, { parts: string[]; lessons: string[]; tools: string[]; notes: string[] }> = {
  "project-gps-tracker": {
    parts: ["esp32-devkitc-v4", "neo-6m-gps", "ssd1306-oled"],
    lessons: ["voltage-current-resistance"],
    tools: ["frequency-wavelength", "fspl"],
    notes: ["NEO-6M breakouts talk UART at 9600 baud by default; cross TX→RX.", "Power the OLED and GPS from 3.3 V to keep the ESP32's pins within their ratings."],
  },
  "project-env-monitor": {
    parts: ["esp32-devkitc-v4", "dht11", "mq-2"],
    lessons: ["series-parallel", "ohms-law"],
    tools: ["voltage-divider"],
    notes: ["An MQ-2 module powered at 5 V can output up to 5 V on AO: divide it down before an ESP32 ADC pin.", "The MQ-2 heater needs a long warm-up before readings settle (see its datasheet)."],
  },
  "project-smart-automation": {
    parts: ["arduino-uno-r3", "hc-sr04", "servo-sg90", "led", "resistor"],
    lessons: ["diodes-leds", "ohms-law"],
    tools: ["led-resistor", "power"],
    notes: ["Power the servo from a separate 5 V supply with a shared ground; stall current can brown out the Uno.", "Each LED needs its own series resistor (use the LED calculator)."],
  },
};

export default function AppProjects() {
  useTrackRecent({ kind: "page", id: "projects", title: "Project Hub", href: "/projects" });
  const [id, setId] = useState(PROJECTS[0].id);
  const p = PROJECTS.find((x) => x.id === id) ?? PROJECTS[0];
  const links = LINKS[p.id] ?? { parts: [], lessons: [], tools: [], notes: [] };

  return (
    <AppShell
      section="projects"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Projects", href: "/projects" }, { label: p.title }]}
      sidebarTitle="Reference builds"
      sidebar={
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0" role="listbox" aria-label="Projects">
          {PROJECTS.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                role="option"
                aria-selected={x.id === p.id}
                onClick={() => setId(x.id)}
                className={`flex w-full cursor-pointer items-baseline gap-2 rounded-[var(--radius-sm)] border-0 px-[var(--space-3)] py-2 text-left text-[13px] ${
                  x.id === p.id ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "bg-transparent text-[var(--muted)] hover:text-[var(--fg)]"
                }`}
              >
                <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--accent)]">{x.num}</span>
                <span>{x.title}</span>
              </button>
            </li>
          ))}
        </ul>
      }
    >
      <WorkspaceBody wide>
        <WorkspaceHeader
          eyebrow="Project Hub"
          title="Reference builds, wired to the library."
          lead="Each build links every part to its pinout and ratings, and to the lessons and calculators behind the design. Step-by-step tutorials and saving your own projects are still to come."
          actions={<StageBadge stage="preview" />}
        />

        <div className="flex gap-[var(--space-2)] overflow-x-auto lg:hidden" role="tablist" aria-label="Projects">
          {PROJECTS.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={x.id === p.id} onClick={() => setId(x.id)} className={`shrink-0 cursor-pointer rounded-[var(--radius-pill)] border px-3 py-1.5 text-[13px] ${x.id === p.id ? "border-[var(--accent)] text-[var(--fg)]" : "border-[var(--border)] text-[var(--muted)]"}`}>
              {x.num} · {x.title}
            </button>
          ))}
        </div>

        <article aria-labelledby="pj-title" className="grid gap-[var(--space-7)] xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="instrument min-w-0 p-[var(--space-4)] md:p-[var(--space-5)]">
            <div className="mx-auto w-full max-w-[480px] nx-canvas-grid rounded-[var(--radius-md)]">
              <WiringDiagram diagram={p.diagram} id={`hub-${p.id}`} />
            </div>
            <p className="mt-[var(--space-3)] text-[12px] text-[var(--muted)]">Block-level wiring: buses and signals, not a pin-accurate schematic.</p>
          </div>

          <div className="flex min-w-0 flex-col gap-[var(--space-5)]">
            <div className="flex flex-wrap items-center gap-[var(--space-3)]">
              <span className="font-[family-name:var(--font-mono)] text-[13px] text-[var(--accent)]">{p.num}</span>
              <span className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--muted)]">Tutorial in development</span>
              {p.illustrative && <span className="rounded-[var(--radius-pill)] border border-[var(--border)] px-2.5 py-0.5 font-[family-name:var(--font-mono)] text-[11px] text-[var(--fg)]">Illustrative project</span>}
            </div>
            <h2 id="pj-title" className="text-[clamp(24px,2.6vw,32px)] leading-[1.12]">{p.title}</h2>
            <p className="text-[16px] leading-[1.65]">{p.description}</p>

            <div className="flex flex-col gap-[var(--space-2)]">
              <span className="label-muted">Parts in the library</span>
              <ul className="m-0 list-none border-t border-[var(--border)] p-0">
                {links.parts.map((cid) => {
                  const d = getComponent(cid);
                  return (
                    <li key={cid} className="border-b border-[var(--border)]">
                      <Link href={`/components/${cid}`} className="flex min-h-11 flex-col justify-center gap-0.5 py-2 text-[15px] text-[var(--fg)] hover:text-[var(--accent)]">
                        <span>{d?.name ?? cid} <span aria-hidden="true" className="text-[var(--muted)]">→</span></span>
                        {d?.variant && <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{d.variant}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[13px] text-[var(--muted)]">Also in the build: {p.hardware.filter((h) => !/ESP32|Arduino Uno|NEO-6M|SSD1306|DHT11|MQ-2|HC-SR04|Servo|LEDs/.test(h)).join(", ") || "nothing else"}. Those parts aren&apos;t in the library yet.</p>
            </div>

            {links.notes.length > 0 && (
              <div className="rounded-[var(--radius-md)] border border-[var(--gold)]/30 bg-[var(--gold-soft)] px-[var(--space-4)] py-[var(--space-3)]">
                <div className="mb-1 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--gold)]">Design notes</div>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-[14px] text-[var(--fg)]">
                  {links.notes.map((n) => <li key={n}>{n}</li>)}
                </ul>
              </div>
            )}
          </div>
        </article>

        <Inspector>
          <InspectorSection title="Project">
            <PropRow label="Board" value={p.diagram.board.name} />
            <PropRow label="Modules" value={p.diagram.links.length} />
            <PropRow label="Library parts" value={links.parts.length} />
          </InspectorSection>
          <InspectorSection title="Learn the theory">
            {links.lessons.map((s) => {
              const l = lessonBySlug(s);
              return l ? (
                <Link key={s} href={`/learn/${s}`} className="text-[14px] text-[var(--fg)] hover:text-[var(--accent)]">{l.title} →</Link>
              ) : null;
            })}
          </InspectorSection>
          <InspectorSection title="Calculators">
            {links.tools.map((t) => (
              <Link key={t} href={calculatorHref(t)} className="text-[14px] text-[var(--fg)] hover:text-[var(--accent)]">{CALCULATORS.find((c) => c.id === t)?.title ?? t} →</Link>
            ))}
          </InspectorSection>
        </Inspector>
      </WorkspaceBody>
    </AppShell>
  );
}
