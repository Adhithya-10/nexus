import Mark from "@/components/originkit/ui/nav/mark";
import Menu from "@/components/originkit/ui/nav/menu";
import MagneticLink from "@/components/originkit/ui/hero/magnetic-link";
import PageMotion from "@/components/originkit/ui/nav/page-motion";

const links = [
  { label: "Learn", href: "/learn" },
  { label: "Build", href: "/build" },
  { label: "Simulate", href: "/simulate" },
  { label: "Projects", href: "/projects" },
  { label: "Toolkit", href: "/toolkit" },
];
const cta = { label: "Enter Workspace", href: "/workspace" };

export default function Nav() {
  return (
    <section id="nav">
      <PageMotion />
      {/* phone only: keeps the hero's first line clear of the fixed bar */}
      <div aria-hidden="true" className="h-6 min-[860px]:hidden" />
      <header className="fixed inset-x-0 top-4 z-50 px-[var(--gutter)] font-[family-name:var(--font-body)]">
        <div className="relative isolate mx-auto flex h-14 max-w-[1200px] items-center justify-between py-[var(--space-2)] pl-[var(--space-4)] pr-[var(--space-2)] min-[860px]:grid min-[860px]:grid-cols-[1fr_auto_1fr]">
          {/* glass lives on its own layer so the mobile sheet can blur the page by itself */}
          <span aria-hidden="true" className="absolute inset-0 -z-10 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--glass)] shadow-[0_12px_40px_-16px_rgba(0,0,0,0.6)] backdrop-blur-[16px] backdrop-saturate-[1.2]" />

          <a href="#hero" aria-label="NEXUS, back to the top" className="flex items-center gap-[var(--space-3)] justify-self-start text-[var(--fg)] hover:text-[var(--fg)]">
            <Mark />
            <span className="font-[family-name:var(--font-display)] text-[16px] font-semibold tracking-[0.32em]">
              NEXUS
              <span aria-hidden="true" className="ml-[0.1em] inline-block h-px w-[0.7em] bg-[var(--accent)] motion-safe:animate-pulse" />
            </span>
          </a>

          <nav aria-label="Primary" className="hidden min-[860px]:block">
            <ul className="m-0 flex list-none items-center gap-[var(--space-6)] p-0">
              {links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} data-navlink className="nav-link relative text-[length:var(--text-small)] text-[var(--muted)] hover:text-[var(--fg)] aria-[current]:text-[var(--fg)]">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <MagneticLink href={cta.href} className="btn btn-primary hidden h-10! justify-self-end rounded-[var(--radius-pill)]! px-[var(--space-5)]! min-[860px]:inline-flex">
            {cta.label} <span aria-hidden="true" className="arrow">→</span>
          </MagneticLink>
          <Menu links={links} cta={cta} />
        </div>
      </header>
    </section>
  );
}
