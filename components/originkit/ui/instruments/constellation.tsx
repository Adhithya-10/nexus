"use client";

// Constellation (I/Q) diagram for PSK. Ideal points are drawn with their bit labels; received points are the I/Q
// values recovered from the modulated samples by a correlation receiver (lib/nexus/signal/modulation demodulateIQ).

import type { ConstellationPoint } from "@/lib/nexus/signal/modulation";
import { TRACE } from "./core";

const S = 300;
const C = S / 2;
const R = 100; // unit radius in px

export default function Constellation({
  ideal,
  received = [],
  active,
  title = "Constellation",
}: {
  ideal: ReadonlyArray<ConstellationPoint>;
  received?: ReadonlyArray<{ i: number; q: number }>;
  /** Index into `ideal` to highlight (the current symbol). */
  active?: number;
  title?: string;
}) {
  const x = (i: number) => C + i * R;
  const y = (q: number) => C - q * R;
  return (
    <div className="screen flex min-w-0 flex-col gap-[var(--space-2)] p-[var(--space-3)]">
      <span className="font-[family-name:var(--font-mono)] text-[11px] tracking-[0.12em] text-[var(--muted)] uppercase">{title}</span>
      <svg
        viewBox={`0 0 ${S} ${S}`}
        className="mx-auto block h-auto w-full max-w-[320px]"
        role="img"
        aria-label={`${title}: ${ideal.map((p) => `${p.bits} at ${Math.round(p.phaseDeg)}°`).join(", ")}. ${received.length} received symbols.`}
      >
        <g className="nx-graticule">
          {[-1, -0.5, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={x(v)} x2={x(v)} y1={10} y2={S - 10} stroke={TRACE.grid} />
              <line y1={y(v)} y2={y(v)} x1={10} x2={S - 10} stroke={TRACE.grid} />
            </g>
          ))}
        </g>
        <line x1={10} x2={S - 10} y1={C} y2={C} stroke={TRACE.axis} />
        <line y1={10} y2={S - 10} x1={C} x2={C} stroke={TRACE.axis} />
        <circle cx={C} cy={C} r={R} fill="none" stroke="rgba(154,164,182,0.25)" strokeDasharray="3 4" />
        <text x={S - 12} y={C - 6} textAnchor="end" fill={TRACE.muted} fontSize="11" fontFamily="ui-monospace,monospace">I</text>
        <text x={C + 6} y={20} fill={TRACE.muted} fontSize="11" fontFamily="ui-monospace,monospace">Q</text>
        {received.map((p, k) => (
          <circle key={k} cx={x(p.i)} cy={y(p.q)} r="9" fill="none" stroke={TRACE.ch2} strokeOpacity="0.55" strokeWidth="1.5" />
        ))}
        {ideal.map((p, k) => (
          <g key={p.bits}>
            {active === k && <circle cx={x(p.i)} cy={y(p.q)} r="13" fill="none" stroke={TRACE.ch1} strokeWidth="1.5" />}
            <circle cx={x(p.i)} cy={y(p.q)} r="5" fill={active === k ? TRACE.ch1 : TRACE.fg} />
            <text x={x(p.i)} y={y(p.q) + (p.q >= 0 ? -16 : 24)} textAnchor="middle" fill={TRACE.fg} fontSize="13" fontFamily="ui-monospace,monospace">{p.bits}</text>
            <text x={x(p.i)} y={y(p.q) + (p.q >= 0 ? -30 : 38)} textAnchor="middle" fill={TRACE.muted} fontSize="10" fontFamily="ui-monospace,monospace">{Math.round(p.phaseDeg)}°</text>
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap justify-center gap-x-[var(--space-4)] font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">
        <span><span aria-hidden="true" className="mr-1 inline-block size-2 rounded-full bg-[var(--fg)] align-middle" />ideal</span>
        <span><span aria-hidden="true" className="mr-1 inline-block size-2.5 rounded-full border-[1.5px] align-middle" style={{ borderColor: TRACE.ch2 }} />recovered from samples ({received.length})</span>
      </div>
    </div>
  );
}
