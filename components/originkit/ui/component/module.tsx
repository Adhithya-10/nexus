import { useId } from "react";
import { MOD, PINS, padCenter, type Kind } from "./pins";

// Fixed 7×7 etched mark on the shield (decorative, deterministic).
const MARK = [
  "1110111",
  "1000101",
  "1011101",
  "0010010",
  "1101011",
  "1001001",
  "1110111",
];

type Props = {
  viewBox: string;
  x?: number;
  y?: number;
  hl: Record<number, Kind>;
  active: number | null;
  leaders?: boolean;
  className?: string;
};

export default function Module({ viewBox, x = 0, y = 0, hl, active, leaders = false, className }: Props) {
  const raw = useId();
  const uid = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `${uid}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;
  const any = Object.keys(hl).length > 0;

  const { w, h } = MOD;
  const shield = { x: 22, y: 110, w: 244, h: 274 };

  return (
    <svg
      viewBox={viewBox}
      role="img"
      aria-label="Top-down view of an ESP32-WROOM-32 module: PCB antenna at the top, metal RF shield below, 38 castellated pads (14 down each side, 10 along the bottom)."
      className={className}
    >
      <defs>
        <linearGradient id={id("pcb")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f1a2d" />
          <stop offset="1" stopColor="#0a1120" />
        </linearGradient>
        <linearGradient id={id("shield")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d7dbe1" />
          <stop offset="0.34" stopColor="#a8aeb8" />
          <stop offset="0.58" stopColor="#c5c9d0" />
          <stop offset="1" stopColor="#8a909b" />
        </linearGradient>
        <linearGradient id={id("sheen")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.35" />
          <stop offset="0.22" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.12" />
        </linearGradient>
        <pattern id={id("brush")} width="6" height="2" patternUnits="userSpaceOnUse">
          <rect width="6" height="1" fill="#ffffff" fillOpacity="0.07" />
          <rect y="1" width="6" height="1" fill="#000000" fillOpacity="0.035" />
        </pattern>
        <linearGradient id={id("gold")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ecd08a" />
          <stop offset="0.5" stopColor="#b8913f" />
          <stop offset="1" stopColor="#d9b86a" />
        </linearGradient>
        <linearGradient id={id("lit")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7ae6f7" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>

      <g transform={`translate(${x} ${y})`}>
        {/* Board */}
        <rect x="0" y="0" width={w} height={h} rx="7" fill={url("pcb")} stroke="#22304a" strokeWidth="1" />
        <rect x="0.5" y="0.5" width={w - 1} height={h - 1} rx="6.5" fill="none" stroke="#ffffff" strokeOpacity="0.04" />

        {/* PCB meander antenna, under soldermask */}
        <g fill="none" strokeLinejoin="miter" strokeLinecap="square" aria-hidden="true">
          <path
            d="M40 102 V28 H64 V66 H88 V28 H112 V66 H136 V28 H160 V66 H184 V28 H208 V66 H232 V28 H256 V80"
            stroke="#1f3554"
            strokeWidth="6"
          />
          <path
            d="M40 102 V28 H64 V66 H88 V28 H112 V66 H136 V28 H160 V66 H184 V28 H208 V66 H232 V28 H256 V80"
            stroke="#3a5a84"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
          <path d="M26 104 V44" stroke="#1f3554" strokeWidth="6" />
          <circle cx="11" cy="106" r="2.2" fill="#c9d1dc" fillOpacity="0.55" />
        </g>

        {/* RF shield can */}
        <rect x={shield.x + 1} y={shield.y + 2} width={shield.w} height={shield.h} rx="6" fill="#000000" fillOpacity="0.45" />
        <rect x={shield.x} y={shield.y} width={shield.w} height={shield.h} rx="6" fill={url("shield")} />
        <rect x={shield.x} y={shield.y} width={shield.w} height={shield.h} rx="6" fill={url("brush")} />
        <rect x={shield.x} y={shield.y} width={shield.w} height={shield.h} rx="6" fill={url("sheen")} />
        <rect
          x={shield.x + 1.5}
          y={shield.y + 1.5}
          width={shield.w - 3}
          height={shield.h - 3}
          rx="5"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.35"
        />
        <rect x={shield.x} y={shield.y} width={shield.w} height={shield.h} rx="6" fill="none" stroke="#5d636e" strokeWidth="1" />

        {/* Etched marking */}
        <g fontFamily="ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace" textAnchor="middle" aria-hidden="true">
          <text x={w / 2} y="226.8" fontSize="17" fontWeight="600" letterSpacing="1.4" fill="#ffffff" fillOpacity="0.35">
            ESP32-WROOM-32
          </text>
          <text x={w / 2} y="226" fontSize="17" fontWeight="600" letterSpacing="1.4" fill="#4b515c">
            ESP32-WROOM-32
          </text>
          <text x={w / 2} y="250" fontSize="7.5" letterSpacing="4.5" fill="#575d68">
            NEXUS · ELECTRONICS LAB
          </text>
          <text x={w / 2} y="264" fontSize="6.5" letterSpacing="1.6" fill="#646a75">
            2.4 GHz · 802.11 b/g/n · BT 4.2
          </text>
        </g>
        <g transform={`translate(${shield.x + shield.w - 46} ${shield.y + shield.h - 46})`} aria-hidden="true">
          {MARK.flatMap((row, r) =>
            row.split("").map((b, c) =>
              b === "1" ? <rect key={`${r}-${c}`} x={c * 4} y={r * 4} width="4" height="4" fill="#4b515c" fillOpacity="0.75" /> : null,
            ),
          )}
        </g>

        {/* Pads */}
        {PINS.map((p) => {
          const { x: cx, y: cy } = padCenter(p);
          const kind = hl[p.pad];
          const fill = kind === "hardware" ? url("lit") : url("gold");
          const dim = any && !kind;
          const vertical = p.side === "bottom";
          const pw = vertical ? 11 : 17;
          const ph = vertical ? 17 : 11;
          const px = p.side === "left" ? 0 : p.side === "right" ? w - pw : cx - pw / 2;
          const py = vertical ? h - ph : cy - ph / 2;
          // Half-moon castellation on the board edge
          const r = 3.6;
          const hole =
            p.side === "left"
              ? `M0 ${cy - r} A${r} ${r} 0 0 1 0 ${cy + r} Z`
              : p.side === "right"
                ? `M${w} ${cy - r} A${r} ${r} 0 0 0 ${w} ${cy + r} Z`
                : `M${cx - r} ${h} A${r} ${r} 0 0 1 ${cx + r} ${h} Z`;
          const ring = (pad: number) => ({ x: px - pad, y: py - pad, width: pw + pad * 2, height: ph + pad * 2 });
          return (
            <g key={p.pad} opacity={dim ? 0.42 : 1} className="motion-safe:transition-opacity motion-safe:duration-300">
              <rect x={px} y={py} width={pw} height={ph} rx="1.6" fill={fill} />
              <path d={hole} fill="#03060c" stroke={kind === "hardware" ? "#22d3ee" : "#c9a75a"} strokeWidth="1" />
              {kind === "software" && (
                <rect {...ring(3)} rx="3" fill="none" stroke="#818cf8" strokeWidth="1.4" strokeDasharray="3 2" />
              )}
              {active === p.pad && <rect {...ring(5)} rx="4" fill="none" stroke="#f2f5fa" strokeWidth="1.5" />}
            </g>
          );
        })}

        {/* Leader lines to the labels (desktop) */}
        {leaders &&
          PINS.map((p) => {
            const { x: cx, y: cy } = padCenter(p);
            const kind = hl[p.pad];
            const stroke =
              active === p.pad ? "#f2f5fa" : kind === "hardware" ? "#22d3ee" : kind === "software" ? "#818cf8" : "#26324a";
            const dash = kind === "software" && active !== p.pad ? "3 2" : undefined;
            const [x1, y1, x2, y2] =
              p.side === "left"
                ? [-6, cy, -24, cy]
                : p.side === "right"
                  ? [w + 6, cy, w + 24, cy]
                  : [cx, h + 6, cx, h + 24];
            return <line key={p.pad} x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth="1" strokeDasharray={dash} />;
          })}
      </g>
    </svg>
  );
}
