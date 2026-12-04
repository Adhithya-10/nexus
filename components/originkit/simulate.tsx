import Link from "next/link";

import FlagshipHead from "@/components/originkit/ui/shared/flagship-head";
import { Capabilities, type Stage } from "@/components/originkit/ui/shared/status";
import Bench from "@/components/originkit/ui/simulate/bench";

const ROADMAP: { name: string; stage: Stage }[] = [
  { name: "RC filter analyser", stage: "available" },
  { name: "Oscilloscope & waveform generator", stage: "available" },
  { name: "FFT & spectrum analysis", stage: "available" },
  { name: "Modulation & communication systems (educational models)", stage: "available" },
  { name: "DC circuit simulation (MNA, diodes & LEDs)", stage: "available" },
  { name: "AC, transient & frequency-response analysis", stage: "available" },
  { name: "Digital logic & advanced analysis (sweeps, Monte Carlo)", stage: "available" },
  { name: "Arduino Uno firmware emulation", stage: "preview" },
  { name: "Transmission lines & RF tools", stage: "planned" },
];

export default function Simulate() {
  return (
    <section id="simulate" className="section overflow-x-clip" style={{ background: "var(--bg)" }}>
      <div className="container flex flex-col gap-[var(--space-8)]">
        <FlagshipHead
          index="03"
          word="Simulate"
          title="Real models. Measured, not animated."
          lead="Probe a circuit like a bench instrument: live traces, automatic measurements and the frequency response behind them."
        />

        <div data-reveal>
          <Bench />
        </div>

        <div className="grid gap-[var(--space-6)] lg:grid-cols-12" data-reveal>
          <div className="flex flex-col gap-[var(--space-3)] lg:col-span-4">
            <p className="text-[16px] leading-[1.6] text-[var(--muted)]">
              Every trace above is solved, not keyframed: the same closed-form response a textbook derives, evaluated
              as you turn the controls. The signal generator draws generated waveforms, not circuit measurements. The full
              simulator grows from here, one verified model at a time.
            </p>
            <Link href="/simulate" className="btn btn-ghost self-start">
              Open the Simulate workspace <span aria-hidden="true" className="arrow">→</span>
            </Link>
          </div>
          <div className="min-w-0 lg:col-span-8 [&_li]:break-inside-avoid md:[&_ul]:columns-2 md:[&_ul]:gap-x-[var(--space-7)]">
            <Capabilities label="Simulate roadmap" items={ROADMAP} />
          </div>
        </div>
      </div>
    </section>
  );
}
