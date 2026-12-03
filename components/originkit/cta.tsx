// The closing scene: PCB traces run in from every edge and converge on the NEXUS die, which lights as the
// section scrolls into view. One trace leaves the buttons and runs down into the footer's own trace.
// Pure SVG + CSS: pulses only for visitors who allow motion, the lit state is the default everywhere else.

const LEFT = ["M0 110 H300 L400 210 H540", "M0 250 H540", "M0 400 H250 L380 270 H540", "M0 330 H160 L200 290 H300"];
const mirror = (d: string) => d.replace(/([MHL])(\d+)/g, (_, c, x) => `${c}${1200 - Number(x)}`);
const TOP = ["M440 0 V40 L570 170 V190", "M600 0 V190", "M760 0 V40 L630 170 V190"];
const TRACES = [...LEFT, ...LEFT.map(mirror), ...TOP];
// Pulses: which traces carry one, its colour and delay. Gold is kept to two.
const PULSES: [number, string, number][] = [
  [0, "#22d3ee", 0],
  [1, "#22d3ee", 1.4],
  [2, "#6366f1", 2.6],
  [4, "#22d3ee", 0.7],
  [5, "#d4a64a", 2.1],
  [6, "#6366f1", 3.2],
  [8, "#22d3ee", 1.8],
  [9, "#d4a64a", 3.8],
  [10, "#22d3ee", 2.9],
];
const PADS: [number, number, boolean][] = [
  [534, 204, false], [534, 244, false], [534, 264, false],
  [654, 204, false], [654, 244, false], [654, 264, false],
  [564, 184, true], [594, 184, true], [624, 184, true],
];
const VIAS: [number, number][] = [[300, 330], [900, 330], [120, 180], [1080, 180], [210, 470], [990, 470]];

const CSS = `
.nxc-pulse{opacity:0;stroke-dasharray:4 200;stroke-dashoffset:4}
.nxc-core{opacity:.9}
.nxc-halo{opacity:.55}
@media (prefers-reduced-motion:no-preference){
  .nxc-pulse{opacity:1;animation:nxc-run 4.4s cubic-bezier(.5,0,.9,.6) infinite}
  @keyframes nxc-run{0%{stroke-dashoffset:4}75%,100%{stroke-dashoffset:-100}}
  .nxc-halo{animation:nxc-breathe 4.4s ease-in-out infinite}
  @keyframes nxc-breathe{0%,100%{opacity:.4}60%{opacity:.7}}
  .nxc-down{stroke-dasharray:6 200;stroke-dashoffset:6;animation:nxc-down 3.2s linear infinite 1.2s}
  @keyframes nxc-down{0%{stroke-dashoffset:6}80%,100%{stroke-dashoffset:-100}}
  @supports (animation-timeline: view()){
    .nxc-scene{animation:nxc-light linear both;animation-timeline:view();animation-range:entry 10% cover 50%}
    @keyframes nxc-light{from{opacity:.25;transform:scale(.96)}to{opacity:1;transform:none}}
  }
}
@media (prefers-reduced-motion:reduce){.nxc-down{display:none}}
`;

const buttons = [
  { label: "Enter the Lab", href: "/workspace", className: "btn btn-primary", arrow: true },
  { label: "Explore Components", href: "/components", className: "btn btn-ghost", arrow: false },
];

export default function Cta() {
  return (
    <section id="cta" className="relative overflow-x-clip pt-[var(--section-y)]" style={{ background: "var(--bg)" }} aria-labelledby="cta-title">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {/* atmosphere: a low indigo floor of light under the die, nothing more */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[70%]"
        style={{ background: "radial-gradient(50% 60% at 50% 42%, rgba(99,102,241,0.10), rgba(34,211,238,0.03) 50%, transparent 80%)" }}
      />

      <div className="relative mx-auto h-[clamp(320px,36vw,440px)] w-full max-w-[1440px]">
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 1200 500"
          preserveAspectRatio="xMidYMid slice"
          className="nxc-scene absolute inset-0 h-full w-full origin-center"
          fill="none"
          style={{
            maskImage: "radial-gradient(ellipse 60% 70% at 50% 50%, #000 45%, transparent 100%)",
            WebkitMaskImage: "radial-gradient(ellipse 60% 70% at 50% 50%, #000 45%, transparent 100%)",
          }}
        >
          <defs>
            <radialGradient id="nxc-halo">
              <stop offset="0" stopColor="#22d3ee" stopOpacity="0.32" />
              <stop offset="0.45" stopColor="#6366f1" stopOpacity="0.12" />
              <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="nxc-lid" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#1a2335" />
              <stop offset="0.5" stopColor="#0c1220" />
              <stop offset="1" stopColor="#141c2c" />
            </linearGradient>
            <linearGradient id="nxc-edge" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#d4a64a" stopOpacity="0.9" />
              <stop offset="0.5" stopColor="#d4a64a" stopOpacity="0.15" />
              <stop offset="1" stopColor="#d4a64a" stopOpacity="0.6" />
            </linearGradient>
          </defs>

          <circle className="nxc-halo" cx="600" cy="250" r="230" fill="url(#nxc-halo)" />

          <g stroke="#1f2a3e" strokeWidth="2" strokeLinejoin="round">
            {TRACES.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
          <g stroke="#26324a" strokeWidth="2" fill="#05080f">
            {VIAS.map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="5" />
            ))}
          </g>
          <g strokeWidth="2.5" strokeLinecap="round">
            {PULSES.map(([i, c, delay]) => (
              <path key={i} className="nxc-pulse" d={TRACES[i]} stroke={c} pathLength={100} style={{ animationDelay: `${delay}s` }} />
            ))}
          </g>

          {/* pads where the traces land */}
          <g fill="#d4a64a" opacity="0.75">
            {PADS.map(([x, y, v]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={v ? 12 : 12} height={v ? 12 : 12} rx="2" />
            ))}
          </g>

          {/* the NEXUS die: lid, gold edge, the X and its core */}
          <rect x="540" y="190" width="120" height="120" rx="18" fill="url(#nxc-lid)" stroke="url(#nxc-edge)" strokeWidth="1.5" />
          <rect x="556" y="206" width="88" height="88" rx="10" stroke="#26324a" strokeWidth="1" />
          <g className="nxc-core" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round">
            <path d="M576 226 L624 274 M624 226 L576 274" />
          </g>
          <circle cx="600" cy="250" r="7" fill="#f2f5fa" />
          <circle cx="600" cy="250" r="16" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="1" />
          <path d="M548 300 l10 0 l-10 -10 z" fill="#d4a64a" opacity="0.85" />
        </svg>
      </div>

      <div className="container relative">
        <div className="mx-auto flex max-w-[680px] flex-col items-center gap-[var(--space-5)] text-center" data-reveal>
          <p className="label">NEXUS · Learn · Build · Simulate</p>
          <h2 id="cta-title" className="text-balance">Your next breakthrough starts here.</h2>
          <p className="lead mx-auto">Explore the science. Understand the signals. Build something extraordinary.</p>
          <div className="flex w-full flex-col gap-[var(--space-3)] pt-[var(--space-2)] sm:w-auto sm:flex-row">
            {buttons.map((b) => (
              <a key={b.label} href={b.href} className={`${b.className} w-full sm:w-auto`}>
                {b.label}
                {b.arrow && (
                  <span className="arrow" aria-hidden="true">
                    →
                  </span>
                )}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* the trace that carries on into the footer */}
      <svg aria-hidden="true" focusable="false" className="mx-auto mt-[var(--space-7)] block h-[var(--space-9)] w-[2px] overflow-visible" viewBox="0 0 2 96" preserveAspectRatio="none">
        <path d="M1 0 V96" stroke="#1a2335" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path className="nxc-down" d="M1 0 V96" pathLength={100} stroke="#22d3ee" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </section>
  );
}
