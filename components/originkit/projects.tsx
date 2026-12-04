import ProjectShowcase from "./ui/projects/project-showcase";
import { PROJECTS } from "./ui/projects/data";

export default function Projects() {
  return (
    <section id="projects" className="section overflow-x-clip bg-[var(--bg)] text-[color:var(--fg)]">
      <div className="container">
        <ProjectShowcase
          items={PROJECTS}
          intro={
            <div className="flex flex-col gap-[var(--space-4)]" data-reveal>
              <p className="label">Project Hub</p>
              <h2 className="text-balance">From breadboard to finished build.</h2>
              <p className="lead">
                Step-by-step Arduino, ESP32, Raspberry Pi and IoT tutorials, each with a parts list, wiring and code. The first three are being written now.
              </p>
            </div>
          }
          outro={
            <p className="flex items-center gap-[var(--space-2)] font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--muted)]">
              <span aria-hidden="true" className="size-[6px] rounded-full bg-[var(--accent-2)]" />
              Guided tutorials · in development
            </p>
          }
        />
      </div>
    </section>
  );
}
