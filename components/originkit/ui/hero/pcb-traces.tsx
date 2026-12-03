// Right-angled PCB traces (45° corners) running in from the stage's edges toward the processor, with vias at
// their inner ends and a few slow cyan pulses travelling inward. Pure SVG + CSS: no JS, paused for reduced motion.

const TRACES: { d: string; via: [number, number]; pulse?: number }[] = [
  // left bus
  { d: "M-10 300 H140 L200 360 H300", via: [300, 360], pulse: 0 },
  { d: "M-10 340 H120 L180 400 H290", via: [290, 400] },
  { d: "M-10 380 H100 L160 440 H300", via: [300, 440], pulse: 2.6 },
  { d: "M-10 620 H180 L240 560 H330", via: [330, 560] },
  // top
  { d: "M560 -10 V90 L620 150 V230", via: [620, 230], pulse: 1.3 },
  { d: "M600 -10 V70 L660 130 V240", via: [660, 240] },
  { d: "M380 -10 V120 L330 170 V250", via: [330, 250] },
  // right bus
  { d: "M1010 260 H900 L840 320 H720", via: [720, 320] },
  { d: "M1010 460 H860 L800 400 H700", via: [700, 400], pulse: 3.4 },
  { d: "M1010 500 H840 L780 440 H710", via: [710, 440] },
  // bottom
  { d: "M420 810 V700 L470 650 V560", via: [470, 560], pulse: 4.2 },
  { d: "M460 810 V720 L510 670 V570", via: [510, 570] },
  { d: "M760 810 V690 L700 630 V560", via: [700, 560], pulse: 5.1 },
];

// Stray vias and a couple of two-pad footprints, for a board that reads as real.
const VIAS: [number, number][] = [
  [90, 180], [110, 180], [880, 640], [900, 640], [880, 660], [230, 700], [820, 130], [160, 520],
];
const PADS: [number, number, boolean][] = [
  [120, 120, false], [860, 560, true], [260, 720, false], [900, 140, true],
];

// When the stack separates (the stage gets [data-charged]), the board powers up: the copper brightens, every trace
// carries a pulse and they run faster, so the scroll and the buttons read as one event.
const CSS = `
.nx-trace-base{transition:stroke var(--dur-slow) var(--ease-out)}
.nx-stage[data-charged] .nx-trace-base{stroke:#2a3a58}
.nx-trace-via{transition:stroke var(--dur-slow) var(--ease-out)}
.nx-stage[data-charged] .nx-trace-via{stroke:#3a4a6a}
.nx-trace-pulse,.nx-trace-surge{opacity:0;stroke-dasharray:5 200;stroke-dashoffset:5}
@media (prefers-reduced-motion:no-preference){
  .nx-trace-pulse{opacity:.9;animation:nx-trace-pulse 5.6s linear infinite}
  .nx-trace-surge{transition:opacity var(--dur-med) var(--ease-out)}
  .nx-stage[data-charged] .nx-trace-pulse{animation-duration:3.2s}
  .nx-stage[data-charged] .nx-trace-surge{opacity:.75;animation:nx-trace-pulse 3.2s linear infinite}
  @keyframes nx-trace-pulse{0%{stroke-dashoffset:5}70%,100%{stroke-dashoffset:-100}}
}`;

export default function PcbTraces() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 1000 800"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      style={{
        maskImage: "radial-gradient(ellipse at center,#000 40%,transparent 80%)",
        WebkitMaskImage: "radial-gradient(ellipse at center,#000 40%,transparent 80%)",
      }}
    >
      <style>{CSS}</style>
      <g className="nx-trace-base" stroke="#1f2a3e" strokeWidth="2" strokeLinejoin="round">
        {TRACES.map((t) => (
          <path key={t.d} d={t.d} />
        ))}
      </g>
      <g className="nx-trace-via" stroke="#26324a" strokeWidth="2" fill="#05080f">
        {TRACES.map((t) => (
          <circle key={`v${t.d}`} cx={t.via[0]} cy={t.via[1]} r="6" />
        ))}
        {VIAS.map(([x, y]) => (
          <circle key={`s${x}-${y}`} cx={x} cy={y} r="5" />
        ))}
      </g>
      <g fill="#141c2c" stroke="#1f2a3e" strokeWidth="1.5">
        {PADS.map(([x, y, v]) => (
          <g key={`p${x}-${y}`}>
            <rect x={x} y={y} width={v ? 12 : 16} height={v ? 16 : 12} rx="2" />
            <rect x={v ? x : x + 26} y={v ? y + 26 : y} width={v ? 12 : 16} height={v ? 16 : 12} rx="2" />
          </g>
        ))}
      </g>
      <g stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round">
        {TRACES.filter((t) => t.pulse !== undefined).map((t) => (
          <path key={`pulse${t.d}`} className="nx-trace-pulse" d={t.d} pathLength={100} style={{ animationDelay: `${t.pulse}s` }} />
        ))}
      </g>
      <g stroke="#d4a64a" strokeWidth="2" strokeLinecap="round">
        {TRACES.filter((t) => t.pulse === undefined).map((t, i) => (
          <path key={`surge${t.d}`} className="nx-trace-surge" d={t.d} pathLength={100} style={{ animationDelay: `${(i * 0.45).toFixed(2)}s` }} />
        ))}
      </g>
    </svg>
  );
}
