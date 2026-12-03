"use client";
import { useId, useState } from "react";

/* Standard 4-band code: digit, digit, multiplier, tolerance (gold = ±5%). */
const COLORS = ["#1d1d1f", "#7b4a26", "#d1382b", "#ef8a25", "#f1cf2c", "#2e9d57", "#2f6ed8", "#8b5cf6", "#8d939c", "#f4f4f4"];
const NAMES = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];
const MULT = ["×1", "×10", "×100", "×1k", "×10k", "×100k"];
const GOLD = "#c9a43a";

// E12 picks: value = (d1·10 + d2) × 10^m
const VALUES: { label: string; d: [number, number]; m: number }[] = [
  { label: "100 Ω", d: [1, 0], m: 1 },
  { label: "220 Ω", d: [2, 2], m: 1 },
  { label: "330 Ω", d: [3, 3], m: 1 },
  { label: "470 Ω", d: [4, 7], m: 1 },
  { label: "1 kΩ", d: [1, 0], m: 2 },
  { label: "2.2 kΩ", d: [2, 2], m: 2 },
  { label: "4.7 kΩ", d: [4, 7], m: 2 },
  { label: "10 kΩ", d: [1, 0], m: 3 },
  { label: "47 kΩ", d: [4, 7], m: 3 },
  { label: "100 kΩ", d: [1, 0], m: 4 },
];

const BODY =
  "M88 25h30c6 0 8 5 14 5h96c6 0 8-5 14-5h30a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10h-30c-6 0-8-5-14-5h-96c-6 0-8 5-14 5h-30a10 10 0 0 1-10-10v-20a10 10 0 0 1 10-10Z";

export default function ResistorCode() {
  const [i, setI] = useState(6);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const v = VALUES[i];
  const bands = [
    { x: 98, c: COLORS[v.d[0]], name: NAMES[v.d[0]], role: String(v.d[0]) },
    { x: 140, c: COLORS[v.d[1]], name: NAMES[v.d[1]], role: String(v.d[1]) },
    { x: 166, c: COLORS[v.m], name: NAMES[v.m], role: MULT[v.m] },
    { x: 252, c: GOLD, name: "gold", role: "±5%" },
  ];

  const step = "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] text-[20px] leading-none text-[var(--fg)] hover:border-[var(--muted)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-[var(--border)]";

  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <svg
        viewBox="0 0 360 90"
        className="block h-auto w-full"
        role="img"
        aria-label={`Resistor, ${v.label}: bands ${bands.map((b) => b.name).join(", ")}`}
      >
        <defs>
          <clipPath id={`${uid}-body`}>
            <path d={BODY} />
          </clipPath>
        </defs>
        <path d="M2 45H80M280 45H358" stroke="var(--muted)" strokeWidth="3" strokeLinecap="round" />
        <path d={BODY} fill="#d6c19b" />
        <g clipPath={`url(#${uid}-body)`}>
          {bands.map((b) => (
            <rect key={b.x} x={b.x} y="20" width="12" height="50" fill={b.c} />
          ))}
          <rect x="78" y="25" width="204" height="8" fill="#fff" fillOpacity="0.14" />
          <rect x="78" y="58" width="204" height="8" fill="#000" fillOpacity="0.12" />
        </g>
      </svg>

      <div className="flex items-center gap-[var(--space-3)]">
        <button type="button" aria-label="Previous E12 value" className={step} disabled={i === 0} onClick={() => setI((n) => Math.max(0, n - 1))}>
          <span aria-hidden="true">−</span>
        </button>
        <output
          aria-live="polite"
          className="flex min-w-0 flex-1 items-baseline justify-center gap-2 font-[family-name:var(--font-mono)] tabular-nums"
        >
          <span className="text-[20px] text-[var(--fg)]">{v.label}</span>
          <span className="text-[13px] text-[var(--muted)]">±5%</span>
        </output>
        <button
          type="button"
          aria-label="Next E12 value"
          className={step}
          disabled={i === VALUES.length - 1}
          onClick={() => setI((n) => Math.min(VALUES.length - 1, n + 1))}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>

      <ol className="m-0 grid list-none grid-cols-2 gap-x-[var(--space-4)] gap-y-[var(--space-2)] p-0 font-[family-name:var(--font-mono)] text-[13px]">
        {bands.map((b, k) => (
          <li key={k} className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-[2px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]"
              style={{ background: b.c }}
            />
            <span className="truncate text-[var(--fg)]">{b.name}</span>
            <span className="text-[var(--muted)]">{b.role}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
