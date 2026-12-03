// LEARN flagship: the opening, an interactive capacitor lab and the Learn roadmap. Server component;
// only the lab itself runs on the client.

import FlagshipHead from "@/components/originkit/ui/shared/flagship-head";
import { Capabilities, StageBadge, type Stage } from "@/components/originkit/ui/shared/status";
import CapacitorLab from "@/components/originkit/ui/learn/capacitor-lab";

const ROADMAP: { name: string; stage: Stage }[] = [
  { name: "Capacitor lab", stage: "available" },
  { name: "Component library & pinouts", stage: "preview" },
  { name: "Guided experiments", stage: "development" },
  { name: "Structured learning paths", stage: "development" },
  { name: "Analog, digital & embedded tracks", stage: "planned" },
  { name: "Signal processing & communications", stage: "planned" },
  { name: "RF, microwave & VLSI", stage: "planned" },
  { name: "Engineering mathematics", stage: "planned" },
];

const TOPICS = ["Passives", "Semiconductors", "Op-amps", "Logic", "Microcontrollers", "Filters", "Antennas", "Transistor layout"];

export default function Learn() {
  return (
    <section id="learn" className="section overflow-x-clip" style={{ background: "var(--bg)", paddingTop: "var(--space-8)" }}>
      <div className="container flex flex-col gap-[var(--space-8)]">
        <FlagshipHead
          index="01"
          word="Learn"
          title="Understand every part, from the physics up."
          lead="Interactive components and diagrams that answer every change you make, from your first resistor to RF and VLSI."
          aside={<p className="label-muted">Every number below comes from the equation on screen.</p>}
        />

        <div className="flex flex-col gap-[var(--space-8)]">
          <article className="instrument flex min-w-0 flex-col gap-[var(--space-5)] p-[var(--space-4)] sm:p-[var(--space-6)]" data-reveal>
            <header className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
              <div className="flex flex-col gap-1">
                <span className="label">Lab · Electrostatics</span>
                <h3>Capacitor lab</h3>
              </div>
              <StageBadge stage="available" />
            </header>
            <p className="text-[16px] leading-[1.6] text-[var(--muted)]">
              A parallel-plate capacitor. Change the plates, the gap, the material between them or the voltage, and watch the charge, the field and the stored energy follow.
            </p>
            <CapacitorLab />
          </article>

          <aside className="grid min-w-0 gap-[var(--space-7)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-[var(--space-8)]" data-reveal data-reveal-delay="1">
            <Capabilities label="Learn roadmap" items={ROADMAP} />
            <div className="flex flex-col gap-[var(--space-3)]">
              <h3 className="label-muted m-0 font-normal uppercase" style={{ fontSize: "var(--text-label)", letterSpacing: "var(--track-label)" }}>
                Topics it will cover
              </h3>
              <ul className="m-0 flex list-none flex-wrap gap-[var(--space-2)] p-0">
                {TOPICS.map((t) => (
                  <li key={t} className="inline-flex h-8 items-center rounded-[var(--radius-pill)] border border-[var(--border)] px-3 text-[14px] text-[var(--fg)]">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
