import Scope from "@/components/originkit/ui/signals-lean/scope";

export default function Signals() {
  return (
    <section id="signals" className="section overflow-x-clip bg-[var(--bg)] text-[var(--fg)]">
      <div className="container flex flex-col gap-[var(--space-7)] md:gap-[var(--space-8)]">
        <div className="grid w-full gap-[var(--space-5)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-[var(--space-8)]" data-reveal>
          <div className="flex flex-col gap-[var(--space-4)]">
            <span className="label">Signal Visualizer · live preview</span>
            <h2 className="max-w-[16ch] text-balance">See the signal, not just the formula.</h2>
          </div>
          <p className="lead">
            Change the waveform, frequency and amplitude, then set the time base and vertical scale like a real oscilloscope. Every reading is calculated, not faked.
          </p>
        </div>
        <div className="w-full" data-reveal data-reveal-delay="1">
          <Scope />
        </div>
      </div>
    </section>
  );
}
