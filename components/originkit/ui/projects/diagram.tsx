import type { CSSProperties } from "react";
import type { Diagram, Slot } from "./data";

// Server-rendered wiring diagram. Draw-in and the travelling pulse are CSS, switched on by <DrawIn>.
// Sheet: 320 × 340 user units, drawn 1:1 on a 320px phone, so 11-unit labels stay ≥ 11px.

const CX = { l: 52, c: 160, r: 268 } as const;
const TOP = 12, BOT = 280, MOD_W = 96, MOD_H = 48;

const GEO: Record<Slot, { cx: number; y: number; d: string; end: [number, number]; label: [number, number, "start" | "end"] }> = {
  tl: { cx: CX.l, y: TOP, d: "M52 60 V100 L92 140", end: [92, 140], label: [58, 78, "start"] },
  tc: { cx: CX.c, y: TOP, d: "M160 60 V140", end: [160, 140], label: [166, 92, "start"] },
  tr: { cx: CX.r, y: TOP, d: "M268 60 V100 L228 140", end: [228, 140], label: [262, 78, "end"] },
  bl: { cx: CX.l, y: BOT, d: "M52 280 V240 L92 200", end: [92, 200], label: [58, 256, "start"] },
  bc: { cx: CX.c, y: BOT, d: "M160 280 V200", end: [160, 200], label: [166, 236, "start"] },
  br: { cx: CX.r, y: BOT, d: "M268 280 V240 L228 200", end: [228, 200], label: [262, 256, "end"] },
};

const C = {
  surface: "#0c1220",
  board: "#0a1424",
  edge: "#2a3550",
  trace: "rgba(99,102,241,0.8)",
  accent: "#22d3ee",
  fg: "#f2f5fa",
  muted: "#9aa4b6",
};

const MONO: CSSProperties = { fontFamily: "var(--font-mono)" };
const DISPLAY: CSSProperties = { fontFamily: "var(--font-display)" };

export default function WiringDiagram({ diagram, id }: { diagram: Diagram; id: string }) {
  const { board, links } = diagram;
  const uno = board.kind === "uno";
  const headerFrom = uno ? 104 : 96, headerTo = uno ? 232 : 206;
  const pins: number[] = [];
  for (let x = headerFrom; x <= headerTo; x += 8) pins.push(x);

  return (
    <svg viewBox="0 0 320 340" role="img" aria-labelledby={`${id}-title`} className="block h-auto w-full">
      <title id={`${id}-title`}>{diagram.caption}</title>

      {/* board */}
      <g>
        {uno && (
          <g className="nxp-fade" style={{ ["--d" as string]: "0s" }}>
            <rect x="68" y="148" width="26" height="22" rx="2" fill={C.surface} stroke={C.edge} strokeWidth="1.5" />
            <rect x="70" y="176" width="22" height="16" rx="2" fill={C.surface} stroke={C.edge} strokeWidth="1.5" />
          </g>
        )}
        <rect x="80" y="140" width="160" height="60" rx="6" fill={C.board} stroke={C.edge} strokeWidth="1.5" />
        <g fill="none" stroke={C.muted} strokeOpacity="0.45" strokeWidth="1">
          {pins.map((x) => (
            <rect key={`t${x}`} x={x - 1.5} y={145} width="3" height="3" />
          ))}
          {pins.map((x) => (
            <rect key={`b${x}`} x={x - 1.5} y={192} width="3" height="3" />
          ))}
        </g>
        {!uno && (
          // PCB antenna meander at the ESP32 module's end
          <polyline
            points="216,152 216,160 222,160 222,152 228,152 228,160 234,160 234,152"
            fill="none"
            stroke={C.muted}
            strokeOpacity="0.55"
            strokeWidth="1.25"
          />
        )}
        <text x={uno ? 168 : 152} y="170" textAnchor="middle" fontSize="15" fontWeight="600" fill={C.fg} style={DISPLAY}>
          {board.name}
        </text>
        <text x={uno ? 168 : 152} y="185" textAnchor="middle" fontSize="11" fill={C.muted} style={MONO}>
          {board.sub}
        </text>
      </g>

      {/* links */}
      {links.map((l, i) => {
        const g = GEO[l.slot];
        const [lx, ly, anchor] = g.label;
        const start: [number, number] = [g.cx, g.y === TOP ? TOP + MOD_H : BOT];
        const delay = { ["--d" as string]: `${0.15 + i * 0.18}s` } as CSSProperties;
        return (
          <g key={l.slot} style={delay}>
            {l.wireless ? (
              <path className="nxp-fade" d={g.d} fill="none" stroke={C.trace} strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
            ) : (
              <path className="nxp-trace" d={g.d} pathLength={1} fill="none" stroke={C.trace} strokeWidth="2" strokeLinejoin="round" />
            )}
            {l.pulse && (
              <path className="nxp-pulse" d={g.d} pathLength={1} fill="none" stroke={C.accent} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="0.1 1.4" strokeDashoffset="0.1" />
            )}
            <g className="nxp-fade">
              <circle cx={start[0]} cy={start[1]} r="3.5" fill={C.surface} stroke={C.accent} strokeWidth="1.5" />
              <circle cx={g.end[0]} cy={g.end[1]} r="3.5" fill={C.surface} stroke={C.accent} strokeWidth="1.5" />
              <text x={lx} y={ly} textAnchor={anchor} fontSize="11" style={MONO}>
                <tspan x={lx} fill={C.accent}>{l.bus[0]}</tspan>
                <tspan x={lx} dy="13" fill={C.muted}>{l.bus[1]}</tspan>
              </text>
            </g>
            <rect
              x={g.cx - MOD_W / 2}
              y={g.y}
              width={MOD_W}
              height={MOD_H}
              rx="6"
              fill={C.surface}
              stroke={C.edge}
              strokeWidth="1.5"
              strokeDasharray={l.wireless ? "4 3" : undefined}
            />
            <text x={g.cx} y={g.y + 21} textAnchor="middle" fontSize="12.5" fontWeight="600" fill={C.fg} style={DISPLAY}>
              {l.name}
            </text>
            <text x={g.cx} y={g.y + 37} textAnchor="middle" fontSize="11" fill={C.muted} style={MONO}>
              {l.sub}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
