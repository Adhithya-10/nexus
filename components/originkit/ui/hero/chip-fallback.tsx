// The NX-01 as a static SVG, drawn with the same projection as the 3D scene's hero angle (spun 30° about its normal,
// tilted 0.9 rad toward the viewer). Server-renderable: the poster before WebGL, and the visual when WebGL fails.
// `exploded` lifts its layers apart with a CSS transform transition.

const C30 = Math.cos(Math.PI / 6);
const S30 = 0.5;
const PHI = 0.9;
const SP = Math.sin(PHI);
const CP = Math.cos(PHI);
const K = 84;
const CX = 200;
const CY = 196;

const r = (n: number) => Math.round(n * 10) / 10;

function P(x: number, y: number, z: number): [number, number] {
  const x1 = x * C30 + z * S30;
  const z1 = -x * S30 + z * C30;
  const y2 = y * CP - z1 * SP;
  return [r(CX + x1 * K), r(CY - y2 * K)];
}

const poly = (pts: [number, number][]) => pts.map((p) => p.join(",")).join(" ");

function box(hx: number, hz: number, y0: number, y1: number) {
  return {
    top: poly([P(-hx, y1, -hz), P(hx, y1, -hz), P(hx, y1, hz), P(-hx, y1, hz)]),
    front: poly([P(-hx, y0, hz), P(hx, y0, hz), P(hx, y1, hz), P(-hx, y1, hz)]),
    left: poly([P(-hx, y0, -hz), P(-hx, y0, hz), P(-hx, y1, hz), P(-hx, y1, -hz)]),
  };
}

// A plane at height y mapped to screen, in hundredths of a chip unit (u along x, v along z).
function plane(y: number) {
  const k = K / 100;
  return `matrix(${r(k * C30 * 100) / 100} ${r(-k * S30 * SP * 100) / 100} ${r(k * S30 * 100) / 100} ${r(k * C30 * SP * 100) / 100} ${CX} ${r(CY - y * CP * K)})`;
}

const SUB = box(1.25, 1.25, -0.07, 0.07);
const DIE = box(0.55, 0.55, 0.07, 0.12);
const TIM = box(0.55, 0.55, 0.12, 0.132);
const LID = box(0.9, 0.9, 0.07, 0.242);

const FINGERS: string[] = [];
for (let i = 0; i < 16; i++) {
  const t = -1.0 + (2.0 * i) / 15;
  const w = 0.03;
  const y = 0.072;
  FINGERS.push(poly([P(t - w, y, 1.1), P(t + w, y, 1.1), P(t + w, y, 1.26), P(t - w, y, 1.26)]));
  FINGERS.push(poly([P(t - w, y, -1.26), P(t + w, y, -1.26), P(t + w, y, -1.1), P(t - w, y, -1.1)]));
  FINGERS.push(poly([P(1.1, y, t - w), P(1.26, y, t - w), P(1.26, y, t + w), P(1.1, y, t + w)]));
  FINGERS.push(poly([P(-1.26, y, t - w), P(-1.1, y, t - w), P(-1.1, y, t + w), P(-1.26, y, t + w)]));
}

const BALLS: [number, number][] = [];
for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) BALLS.push(P(-0.99 + i * 0.18, -0.115, -0.99 + j * 0.18));

// Screen lift per layer when exploded (the scene's lifts, projected).
const lift = (u: number) => r(u * K * CP);
const LIFTS = { contacts: lift(-0.42), substrate: 0, die: lift(0.68), tim: lift(1.2), lid: lift(1.75) };

const layer = (dy: number, exploded: boolean) => ({
  transform: exploded ? `translate(0px, ${-dy}px)` : "translate(0px, 0px)",
  transition: "transform 900ms var(--ease-out)",
});

export default function ChipFallback({ exploded = false }: { exploded?: boolean }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 400 400" className="h-full w-full" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="nxf-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#000" stopOpacity="0.7" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nxf-lid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e4e7eb" />
          <stop offset="0.45" stopColor="#b9bdc4" />
          <stop offset="1" stopColor="#8a9098" />
        </linearGradient>
        <linearGradient id="nxf-lid-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6b7078" />
          <stop offset="1" stopColor="#9ca1a8" />
        </linearGradient>
        <linearGradient id="nxf-die" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a2f5c" />
          <stop offset="0.6" stopColor="#141a35" />
          <stop offset="1" stopColor="#1d3a48" />
        </linearGradient>
      </defs>

      <g
        style={{
          transform: exploded ? "translate(0px, 52px) scale(0.76)" : "none",
          transformOrigin: "200px 200px",
          transition: "transform 900ms var(--ease-out)",
        }}
      >
        <g style={layer(LIFTS.contacts, exploded)}>
          <ellipse cx={CX} cy={CY + 30} rx="190" ry="96" fill="url(#nxf-shadow)" />
          <g fill="#b9bec6" opacity="0.75">
            {BALLS.map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="2.3" />
            ))}
          </g>
        </g>

        <g style={layer(LIFTS.substrate, exploded)}>
          <polygon points={SUB.left} fill="#08110d" />
          <polygon points={SUB.front} fill="#0b1712" />
          <polygon points={SUB.top} fill="#0f1d17" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
          <g fill="#d4a64a">
            {FINGERS.map((f) => (
              <polygon key={f} points={f} />
            ))}
          </g>
        </g>

        <g style={layer(LIFTS.die, exploded)}>
          <polygon points={DIE.left} fill="#0e1228" />
          <polygon points={DIE.front} fill="#131938" />
          <polygon points={DIE.top} fill="url(#nxf-die)" />
          <g transform={plane(0.121)} stroke="#22d3ee" strokeOpacity="0.4" strokeWidth="1.2" fill="none">
            <rect x="-44" y="-44" width="88" height="88" />
            {[-30, -10, 10, 30].map((x) => (
              <rect key={x} x={x - 7} y="-36" width="14" height="30" />
            ))}
            <path d="M-40 4 H40 M-40 14 H40 M-20 22 V40 M0 22 V40 M20 22 V40" />
          </g>
        </g>

        <g style={layer(LIFTS.tim, exploded)}>
          <polygon points={TIM.top} fill="#8d939c" fillOpacity="0.4" />
        </g>

        <g style={layer(LIFTS.lid, exploded)}>
          <polygon points={LID.left} fill="url(#nxf-lid-side)" />
          <polygon points={LID.front} fill="#8f949c" />
          <polygon points={LID.top} fill="url(#nxf-lid)" />
          <polyline points={poly([P(-0.9, 0.242, 0.9), P(-0.9, 0.242, -0.9), P(0.9, 0.242, -0.9)])} stroke="rgba(255,255,255,0.75)" strokeWidth="0.9" fill="none" />
          <g transform={plane(0.243)} fill="#5b6068" fontFamily="var(--font-display)" fontWeight="600" textAnchor="middle">
            <text x="0" y="-22" fontSize="13" letterSpacing="6">NEXUS</text>
            <text x="0" y="12" fontSize="34" letterSpacing="-1">NX-01</text>
            <rect x="-46" y="22" width="92" height="0.8" />
            <text x="0" y="34" fontSize="6.5" letterSpacing="1.4" fontFamily="var(--font-mono)" fontWeight="400">8 CORES · 1.2 GHZ · 64 PINS</text>
            <path d="M-80 70 L-68 70 L-80 58 Z" />
          </g>
        </g>
      </g>
    </svg>
  );
}
