"use client";
import { useId, useState, type CSSProperties } from "react";

const SUPPLY = 9; // V
const VF = 2.0; // LED forward drop, V
const VALUES = [220, 470, 1000] as const;
const REF_MA = ((SUPPLY - VF) / 220) * 1000; // brightest setting
const ohms = (r: number) => (r >= 1000 ? `${r / 1000}k` : `${r}`);

export default function Circuit() {
  const [on, setOn] = useState(false);
  const [r, setR] = useState<number>(220);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const mA = ((SUPPLY - VF) / r) * 1000;
  const mW = (((SUPPLY - VF) * (SUPPLY - VF)) / r) * 1000;
  const level = on ? Math.sqrt(mA / REF_MA) : 0; // perceived brightness, 0–1
  const flowDur = `${((0.5 * REF_MA) / mA).toFixed(2)}s`;

  return (
    <div className="flex flex-col">
      <div className="relative px-[var(--space-4)] pt-[var(--space-6)]">
        <span aria-hidden="true" className="label-muted absolute left-[var(--space-5)] top-[var(--space-4)] text-[11px] leading-none">
          FIG. 02
        </span>
        <svg
          viewBox="0 0 320 170"
          className="mx-auto block h-auto w-full max-w-[420px]"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          role="img"
          aria-label={`Schematic: 9 volt battery, switch S1 ${on ? "closed" : "open"}, ${ohms(r)} ohm resistor and LED in a series loop. LED ${on ? "lit" : "off"}.`}
        >
          <defs>
            <radialGradient id={`${uid}-glow`}>
              <stop offset="0" stopColor="var(--accent)" stopOpacity="0.55" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* LED glow */}
          <circle
            cx="272"
            cy="79"
            r="30"
            fill={`url(#${uid}-glow)`}
            style={{ opacity: level, transition: "opacity var(--dur-med) var(--ease-out)" }}
          />

          {/* wires */}
          <path
            d="M48 72V30H96M139 30H172M220 30H272V70M272 88V140H48V84"
            stroke="var(--muted)"
            strokeOpacity="0.5"
            strokeWidth="1.5"
          />

          {/* B1: battery */}
          <path d="M34 72H62" stroke="var(--fg)" strokeWidth="1.75" />
          <path d="M41 84H55" stroke="var(--fg)" strokeWidth="3.5" />
          <g fill="var(--muted)" style={{ fontFamily: "var(--font-mono)" }} fontSize="10">
            <text x="68" y="70">+</text>
            <text x="28" y="82" textAnchor="end">9 V</text>
            <text x="28" y="95" textAnchor="end" fontSize="8">B1</text>
            <text x="118" y="54" textAnchor="middle" fontSize="8">S1</text>
            <text x="196" y="56" textAnchor="middle">{ohms(r)} Ω</text>
            <text x="196" y="68" textAnchor="middle" fontSize="8">R1</text>
            <text x="252" y="82" textAnchor="end" fontSize="8">D1</text>
          </g>

          {/* S1: switch */}
          <circle cx="100" cy="30" r="3" stroke="var(--fg)" strokeWidth="1.5" />
          <circle cx="136" cy="30" r="3" stroke="var(--fg)" strokeWidth="1.5" />
          <line
            x1="100"
            y1="30"
            x2="134"
            y2="30"
            stroke="var(--fg)"
            strokeWidth="1.75"
            style={{
              transform: on ? "rotate(0deg)" : "rotate(-28deg)",
              transformOrigin: "100px 30px",
              transformBox: "view-box",
              transition: "transform var(--dur-med) var(--ease-out)",
            }}
          />

          {/* R1: resistor */}
          <path d="M172 30l4-8 8 16 8-16 8 16 8-16 8 16 4-8" stroke="var(--fg)" strokeWidth="1.75" />

          {/* D1: LED, anode on top */}
          <path
            d="M260 70H284L272 88Z"
            stroke="var(--accent)"
            strokeWidth="1.75"
            fill="var(--accent)"
            fillOpacity={level * 0.85}
            style={{ transition: "fill-opacity var(--dur-med) var(--ease-out)" }}
          />
          <path d="M260 88H284" stroke="var(--accent)" strokeWidth="1.75" />
          <path d="M285 74l9-6m0 0h-4m4 0v4M287 83l9-6m0 0h-4m4 0v4" stroke="var(--accent)" strokeWidth="1.25" strokeOpacity={0.35 + level * 0.65} />

          {/* conventional current: dots leave + and travel clockwise */}
          <path
            d="M48 72V30H96M139 30H172M220 30H272V70M272 88V140H48V84"
            className="nxm-flow"
            stroke="var(--accent)"
            strokeWidth="3"
            strokeDasharray="0 14"
            style={
              {
                "--nxm-dur": flowDur,
                opacity: on ? 1 : 0,
                transition: "opacity var(--dur-fast) linear",
              } as CSSProperties
            }
          />
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-[var(--space-3)] border-t border-[var(--border)] px-[var(--space-5)] py-[var(--space-4)]">
        <button
          type="button"
          aria-pressed={on}
          onClick={() => setOn((v) => !v)}
          className={`inline-flex h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border px-4 text-[15px] font-medium ${
            on
              ? "border-[color-mix(in_oklab,var(--accent)_55%,var(--border))] text-[var(--fg)]"
              : "border-[var(--border)] text-[var(--fg)] hover:border-[var(--muted)]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${on ? "bg-[var(--accent)]" : "border border-[var(--muted)]"}`}
          />
          Switch S1
          <span className="font-[family-name:var(--font-mono)] text-[12px] uppercase tracking-[0.08em] text-[var(--muted)]">
            {on ? "closed" : "open"}
          </span>
        </button>

        <div role="group" aria-label="Resistor R1 value" className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border)] p-0.5">
          {VALUES.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={r === v}
              onClick={() => setR(v)}
              className={`h-9 min-w-12 cursor-pointer rounded-[6px] px-2.5 font-[family-name:var(--font-mono)] text-[13px] ${
                r === v ? "bg-[var(--surface)] text-[var(--fg)] shadow-[inset_0_0_0_1px_var(--border)]" : "text-[var(--muted)] hover:text-[var(--fg)]"
              }`}
            >
              {ohms(v)} Ω
            </button>
          ))}
        </div>
      </div>

      <p
        aria-live="polite"
        className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-4)] gap-y-1 border-t border-[var(--border)] px-[var(--space-5)] py-[var(--space-4)] font-[family-name:var(--font-mono)] text-[13px] leading-[1.5]"
      >
        <span className="text-[var(--muted)]">
          I = (9 − 2.0) V ÷ {ohms(r)} Ω
        </span>
        <span className="tabular-nums text-[var(--fg)]">
          {on ? (
            <>
              <span className="text-[var(--accent)]">{mA.toFixed(1)} mA</span>
              <span className="text-[var(--muted)]"> · P(R1) {mW.toFixed(0)} mW</span>
            </>
          ) : (
            <span className="text-[var(--muted)]">0 mA · open circuit</span>
          )}
        </span>
      </p>
    </div>
  );
}
