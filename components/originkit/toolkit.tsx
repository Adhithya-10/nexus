import Instrument from "@/components/originkit/ui/toolkit/instrument";

// Engineering Toolkit: the heading, then the bench (tool list + tabbed instrument, a client component).

export default function Toolkit() {
  return (
    <section id="toolkit" className="section overflow-x-clip" style={{ background: "var(--bg)", color: "var(--fg)" }}>
      <div aria-hidden="true" className="grid-bg pointer-events-none absolute inset-0" />
      <div className="container relative flex flex-col gap-[var(--space-7)] lg:gap-[var(--space-8)]">
        <div className="flex max-w-[44rem] flex-col gap-[var(--space-4)]" data-reveal>
          <span className="label">Engineering Toolkit</span>
          <h2 style={{ color: "var(--fg)" }}>Calculators that show their working.</h2>
          <p className="lead">Every result comes with the formula behind it, so the answer teaches something.</p>
        </div>
        <Instrument />
      </div>
    </section>
  );
}
