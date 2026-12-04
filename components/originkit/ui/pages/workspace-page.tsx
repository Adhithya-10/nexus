"use client";

// /workspace — the Enter Workspace destination: continue learning, the three modes with honest status, recent work and
// quick launch. Every number here is the visitor's own saved state; nothing is invented.

import Link from "next/link";

import AppShell, { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { WorkspaceBody } from "@/components/originkit/ui/shell/controls";
import { IconArrow, IconBuild, IconLearn, IconSimulate } from "@/components/originkit/ui/shell/icons";
import FirstRunGuide from "@/components/originkit/ui/shell/first-run";
import { usePrefs, useProgress, useRecent } from "@/components/originkit/ui/shell/store";
import { StageBadge } from "@/components/originkit/ui/shared/status";
import { NEXUS_FORMATS, NEXUS_VERSION } from "@/lib/nexus/version";
import { CALCULATORS, CAPABILITIES, LABS, LESSONS, calculatorHref, labHref, type Mode } from "@/lib/nexus/registry";

const MODES: { id: Mode; title: string; line: string; href: string; Icon: typeof IconLearn }[] = [
  { id: "learn", title: "Learn", line: "Interactive lessons and the component library.", href: "/learn", Icon: IconLearn },
  { id: "simulate", title: "Simulate", line: "DC, AC, transient and logic simulation, advanced analysis, scope, DSP and comms labs.", href: "/simulate", Icon: IconSimulate },
  { id: "build", title: "Build", line: "Breadboard and schematic editors, rule checks, a circuit assistant and two-layer PCB layout.", href: "/build", Icon: IconBuild },
];

const QUICK_TOOLS = ["ohms-law", "voltage-divider", "led-resistor", "rc-low-pass", "colour-code-decoder", "dbm-watts"];

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(s) || s < 0) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};

export default function AppWorkspace() {
  const [progress] = useProgress();
  const [recent] = useRecent();
  const [prefs] = usePrefs();
  const available = LESSONS.filter((l) => l.stage === "available");
  const done = available.filter((l) => progress.lessons[l.slug]?.completed).length;
  const started = available.filter((l) => progress.lessons[l.slug]?.visited).length;
  const next =
    available
      .filter((l) => progress.lessons[l.slug]?.visited && !progress.lessons[l.slug]?.completed)
      .sort((a, b) => (progress.lessons[b.slug]?.updatedAt ?? "").localeCompare(progress.lessons[a.slug]?.updatedAt ?? ""))[0] ??
    available.find((l) => !progress.lessons[l.slug]?.completed);
  const pct = Math.round((done / available.length) * 100);

  return (
    <AppShell
      section="workspace"
      crumbs={[{ label: "Workspace" }, { label: "Overview" }]}
      inspectorFallback={null}
    >
      <WorkspaceBody wide>
        {/* ---------- Header with a live trace across it ---------- */}
        <header className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-[var(--space-5)] py-[var(--space-7)] md:px-[var(--space-7)]">
          <div aria-hidden="true" className="nx-canvas-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:linear-gradient(90deg,transparent,#000_40%,#000)]" />
          <svg aria-hidden="true" viewBox="0 0 600 120" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 hidden h-[70%] w-[48%] opacity-60 md:block">
            <path d="M0 80 H120 V40 H200 V80 H260 C290 80 300 20 330 20 S370 100 400 100 S440 40 470 40 S510 80 540 80 H600" fill="none" stroke="var(--accent)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <path d="M0 96 H600" stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="relative flex max-w-[60ch] flex-col gap-[var(--space-3)]">
            <span className="label">NEXUS workspace</span>
            <h1 className="text-[clamp(30px,4vw,48px)] leading-[1.05] tracking-[-0.035em]">
              Learn it. Build it. <span className="text-[var(--accent)]">Measure it.</span>
            </h1>
            <p className="text-[16px] leading-[1.6] text-[var(--muted)]">
              One workspace for lessons, parts, calculators and instruments. Your progress and settings stay in this browser.
            </p>
          </div>
        </header>

        <FirstRunGuide />

        {/* ---------- Continue + modes ---------- */}
        <div className="grid grid-cols-1 gap-[var(--space-5)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-labelledby="ws-continue" className="instrument flex min-w-0 flex-col gap-[var(--space-5)] p-[var(--space-5)]">
            <div className="flex items-center justify-between">
              <h2 id="ws-continue" className="label-muted m-0 font-normal">{started > 0 ? "Continue learning" : "Start here"}</h2>
              <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{done}/{available.length} lessons</span>
            </div>
            {next ? (
              <Link href={`/learn/${next.slug}`} className="group flex flex-col gap-[var(--space-2)] text-[var(--fg)] hover:text-[var(--fg)]">
                <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--accent)]">{next.level} · {next.minutes} min</span>
                <span className="font-[family-name:var(--font-display)] text-[26px] leading-[1.15] tracking-[-0.02em]">{next.title}</span>
                <span className="text-[15px] text-[var(--muted)]">{next.summary}</span>
                <span className="mt-[var(--space-2)] inline-flex items-center gap-2 text-[14px] text-[var(--accent)]">
                  {progress.lessons[next.slug]?.visited ? "Resume lesson" : "Open lesson"} <IconArrow width={15} height={15} className="transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            ) : (
              <p className="text-[15px] text-[var(--fg)]">All ten lessons complete. The advanced tracks are next on the roadmap.</p>
            )}
            <div className="flex flex-col gap-2">
              <div className="h-1 overflow-hidden rounded-full bg-[var(--border)]" role="progressbar" aria-label="Lessons completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                <div className="h-full bg-[var(--accent)] transition-[width] duration-[var(--dur-slow)]" style={{ width: `${pct}%` }} />
              </div>
              <Link href="/learn" className="text-[13px] text-[var(--muted)] hover:text-[var(--fg)]">Open the learning library →</Link>
            </div>
          </section>

          <section aria-label="Modes" className="flex min-w-0 flex-col divide-y divide-[var(--border)] rounded-[var(--radius-lg)] border border-[var(--border)]">
            {MODES.map(({ id, title, line, href, Icon }) => (
              <div key={id} className="flex flex-col gap-[var(--space-4)] p-[var(--space-5)] 2xl:flex-row 2xl:items-start 2xl:gap-[var(--space-5)]">
                <Link href={href} className="group flex min-w-0 flex-1 items-start gap-[var(--space-4)] text-[var(--fg)] hover:text-[var(--fg)]">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] text-[var(--accent)]">
                    <Icon />
                  </span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-2 text-[18px] font-medium">
                      {title} <IconArrow width={15} height={15} className="text-[var(--muted)] transition-transform group-hover:translate-x-1 group-hover:text-[var(--accent)]" />
                    </span>
                    <span className="text-[14px] text-[var(--muted)]">{line}</span>
                  </span>
                </Link>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0 sm:pl-[56px] 2xl:w-[52%] 2xl:pl-0">
                  {CAPABILITIES.filter((c) => c.mode === id).map((c) => (
                    <li key={c.name} className="flex items-center justify-between gap-3 text-[13px]">
                      {c.href ? <Link href={c.href} className="truncate text-[var(--fg)] hover:text-[var(--accent)]">{c.name}</Link> : <span className="truncate text-[var(--muted)]">{c.name}</span>}
                      <StageBadge stage={c.stage} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </div>

        {/* ---------- Recent + quick launch ---------- */}
        <div className="grid grid-cols-1 gap-[var(--space-5)] md:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <section aria-labelledby="ws-recent" className="flex flex-col gap-[var(--space-3)]">
            <h2 id="ws-recent" className="label-muted m-0 font-normal">Recent</h2>
            {recent.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-[var(--space-4)] py-[var(--space-5)] text-[14px] text-[var(--muted)]">
                Nothing yet. Lessons, parts, calculators and instruments you open appear here.
              </p>
            ) : (
              <ul className="m-0 list-none border-t border-[var(--border)] p-0">
                {recent.slice(0, 7).map((r) => (
                  <li key={`${r.kind}-${r.id}`} className="border-b border-[var(--border)]">
                    <Link href={r.href} className="flex min-h-11 items-center gap-3 py-2 text-[14px] text-[var(--fg)] hover:text-[var(--accent)]">
                      <span className="w-[84px] shrink-0 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">{r.kind}</span>
                      <span className="min-w-0 flex-1 truncate">{r.title}</span>
                      <span className="shrink-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{ago(r.at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="ws-tools" className="flex flex-col gap-[var(--space-3)]">
            <h2 id="ws-tools" className="label-muted m-0 font-normal">Calculators</h2>
            <ul className="m-0 list-none border-t border-[var(--border)] p-0">
              {QUICK_TOOLS.map((id) => (
                <li key={id} className="border-b border-[var(--border)]">
                  <Link href={calculatorHref(id)} className="flex min-h-11 items-center justify-between py-2 text-[14px] text-[var(--fg)] hover:text-[var(--accent)]">
                    {CALCULATORS.find((c) => c.id === id)?.title}
                    <span aria-hidden="true" className="text-[var(--muted)]">→</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/toolkit" className="text-[13px] text-[var(--muted)] hover:text-[var(--fg)]">All {CALCULATORS.length} calculators →</Link>
          </section>

          <section aria-labelledby="ws-labs" className="flex flex-col gap-[var(--space-3)]">
            <h2 id="ws-labs" className="label-muted m-0 font-normal">Instruments & labs</h2>
            <ul className="m-0 list-none border-t border-[var(--border)] p-0">
              {LABS.map((lab) => (
                <li key={lab.id} className="border-b border-[var(--border)]">
                  <Link href={labHref(lab.id)} className="flex min-h-11 items-center justify-between gap-3 py-2 text-[14px] text-[var(--fg)] hover:text-[var(--accent)]">
                    <span>{lab.title}</span>
                    <span className="shrink-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{lab.demos.length > 0 ? `${lab.demos.length} demos` : "2 ch"}</span>
                  </Link>
                </li>
              ))}
              <li className="border-b border-[var(--border)]">
                <Link href="/components" className="flex min-h-11 items-center justify-between py-2 text-[14px] text-[var(--fg)] hover:text-[var(--accent)]">
                  Component Explorer <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">21 parts</span>
                </Link>
              </li>
            </ul>
          </section>
        </div>

        <Inspector>
          <InspectorSection title="Your progress">
            <PropRow label="Lessons completed" value={`${done} / ${available.length}`} accent={done > 0} />
            <PropRow label="Lessons started" value={started} />
            <PropRow label="Recent items" value={recent.length} />
          </InspectorSection>
          <InspectorSection title="Settings">
            <PropRow label="Grid" value={prefs.showGrid ? "On" : "Off"} />
            <PropRow label="Reduced motion" value={prefs.reducedMotion} />
            <PropRow label="Density" value={prefs.density} />
            <PropRow label="Readout precision" value={`${prefs.digits} s.f.`} />
            <p className="text-[12px] text-[var(--muted)]">Saved locally (versioned). No account needed.</p>
          </InspectorSection>
          <InspectorSection title="About">
            <PropRow label="Version" value={NEXUS_VERSION} />
            <PropRow label="Project format" value={`v${NEXUS_FORMATS.project}`} />
            <p className="text-[12px] text-[var(--muted)]">Beta: features marked preview or experimental are not validated for production or manufacturing.</p>
          </InspectorSection>
        </Inspector>
      </WorkspaceBody>
    </AppShell>
  );
}
