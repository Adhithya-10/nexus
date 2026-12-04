import AiDemo from "./ui/ai/demo";

export default function Ai() {
  return (
    <section id="ai" className="section overflow-x-clip bg-[var(--bg)] text-[var(--fg)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse 60% 50% at 70% 60%, var(--glow-indigo), transparent 70%)" }}
      />
      <div className="container relative flex flex-col gap-[var(--space-8)]">
        <header className="mx-auto flex max-w-[40rem] flex-col items-center gap-[var(--space-4)] text-center">
          <p className="label">NEXUS AI · Planned · illustrative preview</p>
          <h2>A lab partner that asks the right question.</h2>
          <p className="text-[16px] text-[var(--muted)]">
            Available today instead: a local, rule-based{" "}
            <a href="/build?tab=assist" className="text-[var(--accent)] underline-offset-4 hover:underline">
              circuit assistant in Build
            </a>{" "}
            that explains your circuit from the solver&rsquo;s results. It is not a language model and nothing leaves your browser.
          </p>
        </header>
        <AiDemo />
      </div>
    </section>
  );
}
