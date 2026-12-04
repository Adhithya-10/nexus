import { StageDot, STAGE_LABEL, type Stage } from "@/components/originkit/ui/shared/status";

const SERVICES: { label: string; href: string; stage: Stage }[] = [
  { label: "Engineering Toolkit", href: "/toolkit", stage: "available" },
  { label: "Component Explorer", href: "/components", stage: "available" },
  { label: "Virtual Circuit Lab", href: "/build", stage: "available" },
  { label: "Signal Visualizer", href: "/simulate", stage: "available" },
  { label: "Project Hub", href: "/projects", stage: "available" },
  { label: "NEXUS AI", href: "#ai", stage: "planned" },
];

const WORKSPACES = [
  { label: "Learn", href: "/learn" },
  { label: "Build", href: "/build" },
  { label: "Simulate", href: "/simulate" },
  { label: "Learning path", href: "#path" },
  { label: "Instruments", href: "#modules" },
];

// A PCB trace across the top edge with one slow pulse. Height equals the viewBox's, so horizontal runs stay 1px.
const STYLE = `
.nxf-pulse{opacity:0;}
@media (prefers-reduced-motion: no-preference){
  .nxf-pulse{opacity:1;animation:nxf-run 9s linear infinite;}
}
@keyframes nxf-run{from{stroke-dashoffset:.07}to{stroke-dashoffset:-1}}
`;
const TRACE = "M0 20.5 H420 L436 4.5 H760 L776 20.5 H1440";

export default function Footer() {
  return (
    <section id="footer" className="relative overflow-x-clip pb-[var(--space-6)]" style={{ background: "var(--bg)", color: "var(--fg)" }}>
      <style>{STYLE}</style>
      <svg aria-hidden="true" focusable="false" viewBox="0 0 1440 24" preserveAspectRatio="none" className="block h-[24px] w-full">
        {/* joins the closing section's trace, which arrives at the centre */}
        <path d="M720 0 V4.5" fill="none" stroke="#1a2335" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={TRACE} fill="none" stroke="#1a2335" strokeWidth="1" />
        <path className="nxf-pulse" d={TRACE} pathLength={1} fill="none" stroke="#22d3ee" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="0.07 1.3" strokeDashoffset="0.07" />
      </svg>

      <footer className="container flex flex-col gap-[var(--space-8)] pt-[var(--space-8)] md:gap-[var(--space-9)] md:pt-[var(--space-9)]">
        <div className="grid grid-cols-1 gap-[var(--space-8)] lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:gap-[var(--space-9)]">
          <div className="flex flex-col items-start gap-[var(--space-5)]">
            <a
              href="#hero"
              aria-label="NEXUS, back to the top"
              className="font-[family-name:var(--font-display)] text-[clamp(44px,8vw,88px)] leading-[0.9] font-semibold tracking-[0.18em] text-[var(--fg)] hover:text-[var(--fg)]"
            >
              NE<span className="text-[var(--accent)]">X</span>US
            </a>
            <div className="flex flex-col gap-[var(--space-2)]">
              <p className="font-[family-name:var(--font-display)] text-[20px] leading-[1.3] font-medium tracking-[-0.01em] text-[var(--fg)]">
                Electronics Beyond Textbooks.
              </p>
              <p className="max-w-[44ch] text-[16px]">An electronics engineering workspace: learn, build and simulate, from your first LED to professional designs.</p>
            </div>
            <span className="pill font-[family-name:var(--font-mono)]" style={{ paddingLeft: "var(--space-3)", fontSize: "var(--text-label)", letterSpacing: "0.06em" }}>
              <span aria-hidden="true" className="size-[6px] rounded-full bg-[var(--accent)]" />
              Workspace · v0.2
            </span>
          </div>

          <div className="grid grid-cols-1 gap-[var(--space-7)] sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] sm:gap-[var(--space-6)]">
            <nav aria-label="Shared services" className="flex flex-col gap-[var(--space-3)]">
              <h2 className="label-muted m-0 font-normal" style={{ fontSize: "var(--text-label)", lineHeight: 1.6, letterSpacing: "var(--track-label)", textTransform: "uppercase" }}>
                Shared services
              </h2>
              <ul className="m-0 flex list-none flex-col p-0">
                {SERVICES.map((m) => (
                  <li key={m.label} className="border-t border-[var(--border)] last:border-b">
                    <a href={m.href} className="group flex min-h-[48px] items-center justify-between gap-[var(--space-4)] py-[var(--space-2)] text-[16px] text-[var(--fg)]">
                      <span className="transition-colors duration-[var(--dur-fast)] group-hover:text-[var(--accent)]">{m.label}</span>
                      <span className="inline-flex shrink-0 items-center gap-2 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.06em] text-[var(--muted)]">
                        <StageDot stage={m.stage} />
                        {STAGE_LABEL[m.stage]}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label="Workspaces" className="flex flex-col gap-[var(--space-3)]">
              <h2 className="label-muted m-0 font-normal" style={{ fontSize: "var(--text-label)", lineHeight: 1.6, letterSpacing: "var(--track-label)", textTransform: "uppercase" }}>
                Workspaces
              </h2>
              <ul className="m-0 flex list-none flex-col p-0">
                {WORKSPACES.map((l) => (
                  <li key={l.label}>
                    <a href={l.href} className="flex min-h-[44px] items-center text-[16px] text-[var(--muted)] hover:text-[var(--fg)]">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-5)]">
          <p className="label-muted">© 2026 NEXUS</p>
          <a href="#hero" className="label-muted inline-flex min-h-[44px] items-center gap-[var(--space-2)] hover:text-[var(--fg)]">
            Back to top <span aria-hidden="true">↑</span>
          </a>
        </div>
      </footer>
    </section>
  );
}
