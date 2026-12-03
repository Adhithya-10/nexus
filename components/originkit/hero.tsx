import type { CSSProperties } from "react";
import ScrambleWord from "@/components/originkit/ui/hero/scramble-word";
import ChipStage from "@/components/originkit/ui/hero/chip-stage";
import MagneticLink from "@/components/originkit/ui/hero/magnetic-link";
import HeroStyles from "@/components/originkit/ui/hero/hero-styles";

const LINES = ["Explore.", "Build.", "Innovate"];

const font = {
  fontFamily: "var(--font-display)",
  fontWeight: 600,
  fontSize: "var(--text-display)",
  lineHeight: "1em",
  textAlign: "left",
} as const;

const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

export default function Hero() {
  return (
    <section id="hero" className="nx-hero-pin relative overflow-x-clip" style={{ background: "var(--bg)", color: "var(--fg)" }}>
      <HeroStyles />
      <div className="grid-bg absolute inset-0" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(60% 55% at 72% 50%, rgba(99,102,241,0.08), rgba(34,211,238,0.025) 45%, transparent 75%)" }}
      />
      {/* On large screens the hero pins while the processor separates (the spacer below sets how long). */}
      <div className="nx-hero-sticky relative" style={{ paddingTop: "max(calc(88px + var(--space-7)), var(--section-y))", paddingBottom: "var(--space-7)" }}>
      <div className="container relative grid items-center gap-[var(--space-8)] lg:min-h-[min(72svh,720px)] lg:grid-cols-12 lg:gap-[var(--space-7)]">
        <div className="flex min-w-0 flex-col items-start gap-[var(--space-5)] lg:col-span-5">
          <span className="pill nx-hero-in" style={stagger(0)}>
            <span className="label rounded-full px-2 py-0.5" style={{ background: "var(--accent)", color: "var(--accent-fg)" }}>LAB</span>
            Electronics engineering workspace
          </span>
          <h1 className="flex flex-col" style={font}>
            {LINES.map((w, i) => (
              <span key={w} className="nx-hero-in block" style={{ ...stagger(i + 1), color: i === 2 ? "transparent" : "var(--fg)", backgroundImage: i === 2 ? "linear-gradient(90deg,var(--fg),var(--accent) 70%,var(--accent-2))" : undefined, WebkitBackgroundClip: i === 2 ? "text" : undefined, backgroundClip: i === 2 ? "text" : undefined, paddingBottom: "0.06em" }}>
                <ScrambleWord text={w} />
                {i === 2 && <span style={{ color: "var(--accent)" }}>.</span>}
              </span>
            ))}
          </h1>
          <p className="lead nx-hero-in" style={stagger(4)}>Learn electronics, build real circuits and simulate engineering systems — from your first LED to advanced professional designs.</p>
          <div className="nx-hero-in flex flex-wrap gap-[var(--space-3)]" style={stagger(5)}>
            <MagneticLink className="btn btn-primary" href="/workspace">Enter the Lab <span className="arrow" aria-hidden="true">→</span></MagneticLink>
            <a className="btn btn-ghost" href="/components">Explore Components</a>
          </div>
          <p className="label-muted nx-hero-in" style={stagger(6)}>Learn · Build · Simulate · No account needed</p>
        </div>

        <div className="nx-hero-visual relative min-w-0 lg:col-span-7">
          <ChipStage />
        </div>
      </div>
      </div>
      <div aria-hidden="true" className="nx-hero-spacer" />
    </section>
  );
}
