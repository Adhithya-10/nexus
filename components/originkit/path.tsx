import { StageBadge, type Stage } from "@/components/originkit/ui/shared/status";

// The learning progression, drawn as a quantised staircase (the shape of an ADC ramp): four levels, each a step up.
// Hovering or focusing a level lights the staircase up to it. CSS only; the staircase draws itself on scroll
// where the browser supports scroll-driven animations, and is simply drawn everywhere else.

type Level = {
  n: string;
  name: string;
  line: string;
  topics: string[];
  milestone: { label: string; href: string };
  stage: Stage;
};

const LEVELS: Level[] = [
  {
    n: "L1",
    name: "Beginner",
    line: "Your first circuit, and why it works.",
    topics: ["Voltage, current and resistance", "Ohm’s law", "LEDs, switches and breadboards", "Reading a datasheet"],
    milestone: { label: "Light an LED safely", href: "/toolkit?tool=led-resistor" },
    stage: "preview",
  },
  {
    n: "L2",
    name: "Intermediate",
    line: "Circuits that sense, switch and time.",
    topics: ["Transistors as switches", "Capacitors and RC timing", "Op-amp basics", "Arduino and ESP32 I/O"],
    milestone: { label: "Build a Wi-Fi sensor node", href: "#projects" },
    stage: "development",
  },
  {
    n: "L3",
    name: "Advanced",
    line: "Systems, signals and their limits.",
    topics: ["Filters and frequency response", "ADCs, DACs and sampling", "I²C, SPI and UART buses", "Power supplies and regulation"],
    milestone: { label: "Analyse a filter’s response", href: "/simulate" },
    stage: "development",
  },
  {
    n: "L4",
    name: "Professional",
    line: "Design that survives the real world.",
    topics: ["RF and transmission lines", "DSP and modulation", "VLSI and digital design", "PCB layout and EMC"],
    milestone: { label: "Take a schematic to PCB", href: "/build?tab=pcb" },
    stage: "planned",
  },
];

// Staircase geometry in a 1200 × 160 box: one step per column.
const STEP_Y = [136, 100, 64, 28];
const seg = (i: number) => {
  const x0 = i * 300;
  const rise = i === 0 ? `M${x0} 152 V${STEP_Y[0]}` : `M${x0} ${STEP_Y[i - 1]} V${STEP_Y[i]}`;
  return `${rise} H${x0 + 300}`;
};

const CSS = `
.nxp-step{stroke:var(--border);transition:stroke var(--dur-med) var(--ease-out)}
.nxp-lit{stroke:url(#nxp-grad);opacity:1;transition:opacity var(--dur-med) var(--ease-out)}
.nxp-node{fill:var(--bg);stroke:#2a3550;transition:stroke var(--dur-med) var(--ease-out),fill var(--dur-med) var(--ease-out)}
.nxp-path:has(.nxp-level:nth-child(1):is(:hover,:focus-within)) .nxp-lit:nth-of-type(n+2),
.nxp-path:has(.nxp-level:nth-child(2):is(:hover,:focus-within)) .nxp-lit:nth-of-type(n+3),
.nxp-path:has(.nxp-level:nth-child(3):is(:hover,:focus-within)) .nxp-lit:nth-of-type(n+4){opacity:.12}
.nxp-path:has(.nxp-level:nth-child(1):is(:hover,:focus-within)) .nxp-node:nth-of-type(1),
.nxp-path:has(.nxp-level:nth-child(2):is(:hover,:focus-within)) .nxp-node:nth-of-type(2),
.nxp-path:has(.nxp-level:nth-child(3):is(:hover,:focus-within)) .nxp-node:nth-of-type(3),
.nxp-path:has(.nxp-level:nth-child(4):is(:hover,:focus-within)) .nxp-node:nth-of-type(4){stroke:var(--gold);fill:var(--gold-soft)}
.nxp-level{transition:opacity var(--dur-med) var(--ease-out)}
@media (hover:hover){.nxp-path:has(.nxp-level:hover) .nxp-level:not(:hover){opacity:.55}}
@media (prefers-reduced-motion:no-preference){
  @supports (animation-timeline: view()){
    .nxp-draw{stroke-dasharray:1;stroke-dashoffset:1;animation:nxp-draw linear both;animation-timeline:view();animation-range:entry 20% cover 45%}
    @keyframes nxp-draw{to{stroke-dashoffset:0}}
  }
}`;

export default function Path() {
  return (
    <section id="path" className="section overflow-x-clip" style={{ background: "var(--bg)" }} aria-labelledby="path-title">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="nxp-path container flex flex-col gap-[var(--space-7)]">
        <div className="grid gap-[var(--space-5)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-[var(--space-8)]" data-reveal>
          <div className="flex flex-col gap-[var(--space-4)]">
            <span className="label">Learning path</span>
            <h2 id="path-title" className="max-w-[18ch] text-balance">From your first LED to professional designs.</h2>
          </div>
          <p className="lead">Four levels, one path. Each ends with something you build and measure, not a quiz.</p>
        </div>

        <div className="flex flex-col gap-[var(--space-5)]">
          {/* the staircase: tablet and up */}
          <svg aria-hidden="true" focusable="false" viewBox="0 0 1200 160" className="hidden h-auto w-full overflow-visible md:block" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <defs>
              <linearGradient id="nxp-grad" x1="0" x2="1200" y1="0" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#22d3ee" />
                <stop offset="0.62" stopColor="#6366f1" />
                <stop offset="1" stopColor="#d4a64a" />
              </linearGradient>
            </defs>
            <path d="M0 152 H1200" stroke="var(--border)" strokeDasharray="2 6" />
            {LEVELS.map((_, i) => (
              <path key={`b${i}`} className="nxp-step" d={seg(i)} strokeWidth="2" />
            ))}
            <g>
              {LEVELS.map((_, i) => (
                <path key={`l${i}`} className="nxp-lit nxp-draw" d={seg(i)} pathLength={1} strokeWidth="2" />
              ))}
            </g>
            <g>
              {LEVELS.map((_, i) => (
                <circle key={`n${i}`} className="nxp-node" cx={i * 300 + 2} cy={STEP_Y[i]} r="6" strokeWidth="2" />
              ))}
            </g>
          </svg>

          <ol className="m-0 grid list-none gap-0 p-0 md:grid-cols-4 md:gap-[var(--space-5)]">
            {LEVELS.map((l, i) => (
              <li
                key={l.n}
                className="nxp-level relative flex flex-col gap-[var(--space-4)] border-l border-[var(--border)] pb-[var(--space-7)] pl-[var(--space-5)] last:pb-0 md:border-l-0 md:pb-0 md:pl-0"
                data-reveal=""
                data-reveal-delay={String(i + 1)}
              >
                <span aria-hidden="true" className="absolute -left-[5px] top-1 size-[9px] rounded-full border border-[var(--gold)] bg-[var(--bg)] md:hidden" />
                <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
                  <span className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.14em] text-[var(--gold)]">{l.n}</span>
                  <StageBadge stage={l.stage} />
                </div>
                <div className="flex flex-col gap-[var(--space-2)]">
                  <h3>{l.name}</h3>
                  <p className="text-[16px] text-[var(--fg)]">{l.line}</p>
                </div>
                <ul className="m-0 flex list-none flex-col gap-[var(--space-2)] p-0">
                  {l.topics.map((t) => (
                    <li key={t} className="flex items-baseline gap-[var(--space-3)] text-[15px] leading-[1.45] text-[var(--muted)]">
                      <span aria-hidden="true" className="h-px w-3 shrink-0 translate-y-[-4px] bg-[var(--border)]" />
                      {t}
                    </li>
                  ))}
                </ul>
                <a
                  href={l.milestone.href}
                  className="group mt-auto flex min-h-11 items-center justify-between gap-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-3)] text-[15px] text-[var(--fg)] hover:text-[var(--fg)]"
                >
                  <span className="flex flex-col">
                    <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">Milestone</span>
                    <span className="transition-colors duration-[var(--dur-fast)] group-hover:text-[var(--accent)]">{l.milestone.label}</span>
                  </span>
                  <span aria-hidden="true" className="text-[var(--muted)] transition-transform duration-[var(--dur-fast)] motion-safe:group-hover:translate-x-1 group-hover:text-[var(--accent)]">
                    →
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
