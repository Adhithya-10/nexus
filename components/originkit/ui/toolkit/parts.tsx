"use client";

import { useState, type ReactNode } from "react";
import type { SI } from "@/components/originkit/ui/toolkit/units";

// The instruments' shared parts: fields, readouts, the formula strip and the diagram's hoverable parts.

const MONO = "var(--font-mono)";

export function Field({
  id,
  label,
  unit,
  value,
  onChange,
  error,
  hint,
  wide,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  wide?: boolean;
}) {
  const describedBy = [error ? `${id}-err` : "", hint ? `${id}-hint` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`flex min-w-0 flex-col gap-[var(--space-2)] ${wide ? "sm:col-span-2" : ""}`}>
      <label htmlFor={id} className="label-muted">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="nx-field"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-[14px] top-1/2 -translate-y-1/2 text-[var(--muted)]"
          style={{ fontFamily: MONO, fontSize: 15 }}
        >
          {unit}
        </span>
      </div>
      {hint && !error && (
        <span id={`${id}-hint`} className="text-[length:var(--text-small)] text-[var(--muted)]">
          {hint}
        </span>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="m-0 flex gap-2 text-[length:var(--text-body)] leading-snug text-[var(--fg)]">
          <span aria-hidden="true" className="mt-[7px] inline-block size-1.5 shrink-0 rounded-full bg-[var(--gold)]" />
          {error}
        </p>
      )}
    </div>
  );
}

export function Readout({ label, out, primary, note }: { label: string; out: SI | null; primary?: boolean; note?: ReactNode }) {
  return (
    <div
      className={`flex min-w-0 flex-col gap-[var(--space-1)] rounded-[var(--radius-md)] border p-[var(--space-4)] ${
        primary ? "border-[rgba(34,211,238,0.28)] bg-[rgba(34,211,238,0.04)]" : "border-[var(--border)] bg-[#03060c]"
      }`}
    >
      <dt className="label-muted">{label}</dt>
      <dd
        className="m-0 whitespace-nowrap text-[var(--fg)]"
        style={{
          fontFamily: "var(--font-display)",
          fontSize: primary ? "clamp(28px,3.2vw,38px)" : "clamp(22px,2.2vw,26px)",
          fontWeight: 600,
          letterSpacing: "var(--track-heading)",
          lineHeight: 1.15,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {out ? (
          <>
            {out.value} <span className={primary ? "accent" : "text-[var(--muted)]"}>{out.unit}</span>
          </>
        ) : (
          <span className="text-[var(--muted)]">—</span>
        )}
      </dd>
      {note && <dd className="m-0 text-[length:var(--text-small)] text-[var(--muted)]">{note}</dd>}
    </div>
  );
}

/** The working: the general formula, then the same line with the numbers substituted. */
export function Formula({ lines }: { lines: { general: string; worked?: string | null }[] }) {
  return (
    <div className="flex flex-col gap-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-4)]" style={{ fontFamily: MONO, fontSize: 15, lineHeight: 1.55 }}>
      <span className="label-muted" style={{ fontSize: "var(--text-label)" }}>
        WORKING
      </span>
      {lines.map((l) => (
        <div key={l.general} className="flex min-w-0 flex-col gap-0.5 break-words">
          <span className="text-[var(--fg)]">{l.general}</span>
          {l.worked && <span className="text-[var(--muted)]">{l.worked}</span>}
        </div>
      ))}
    </div>
  );
}

// ---------- Diagram ----------

export type PartInfo = { name: string; text: string };

/** Which part of a diagram is hovered or focused; parts that aren't dim back. */
export function useHotPart() {
  return useState<string | null>(null);
}

export function Part({
  id,
  hot,
  setHot,
  info,
  children,
}: {
  id: string;
  hot: string | null;
  setHot: (id: string | null) => void;
  info: PartInfo;
  children: ReactNode;
}) {
  const dim = hot !== null && hot !== id;
  return (
    <g
      tabIndex={0}
      role="img"
      aria-label={`${info.name}: ${info.text}`}
      onMouseEnter={() => setHot(id)}
      onMouseLeave={() => setHot(null)}
      onFocus={() => setHot(id)}
      onBlur={() => setHot(null)}
      className="tk-part cursor-default outline-none"
      style={{ opacity: dim ? 0.38 : 1 }}
      data-hot={hot === id ? "true" : undefined}
    >
      {children}
    </g>
  );
}

/** The caption under a diagram: what the hovered part does and what it's at. */
export function Caption({ info, idle }: { info: PartInfo | null; idle: string }) {
  return (
    <p
      aria-live="polite"
      className="m-0 min-h-[3.2em] border-t border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-body)] leading-snug"
    >
      {info ? (
        <>
          <span className="text-[var(--accent)]" style={{ fontFamily: MONO, fontSize: 14, letterSpacing: "0.06em", textTransform: "uppercase" }}>
            {info.name}
          </span>
          <span className="text-[var(--muted)]"> — </span>
          <span className="text-[var(--fg)]">{info.text}</span>
        </>
      ) : (
        <span className="text-[var(--muted)]">{idle}</span>
      )}
    </p>
  );
}

/** The dark screen a diagram sits on. */
export function Screen({ title, readout, children, caption }: { title: string; readout?: ReactNode; children: ReactNode; caption: ReactNode }) {
  return (
    <figure className="screen m-0 flex min-w-0 flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-2)]">
        <figcaption className="label-muted truncate">{title}</figcaption>
        {readout && (
          <span className="shrink-0 text-[var(--muted)]" style={{ fontFamily: MONO, fontSize: 12, letterSpacing: "0.08em" }}>
            {readout}
          </span>
        )}
      </div>
      <div className="relative px-[var(--space-2)] py-[var(--space-3)]">
        <div aria-hidden="true" className="tk-graticule pointer-events-none absolute inset-0" />
        {children}
      </div>
      {caption}
    </figure>
  );
}

// SVG drawing helpers shared by the diagrams.
export const INK = {
  wire: "#3a4864",
  live: "#22d3ee",
  part: "#f2f5fa",
  muted: "#9aa4b6",
  gold: "#d4a64a",
  indigo: "#6366f1",
  ground: "#03060c",
};

export const svgText = { fontFamily: MONO, fill: INK.muted } as const;

/** A battery: long plate (+) above short plate (−), centred on (x, y), on a vertical wire. */
export function Battery({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <line x1={x - 18} x2={x + 18} y1={y - 6} y2={y - 6} stroke={INK.part} strokeWidth={2.5} />
      <line x1={x - 10} x2={x + 10} y1={y + 6} y2={y + 6} stroke={INK.part} strokeWidth={5} />
      <text x={x - 24} y={y - 10} textAnchor="end" style={{ ...svgText, fontSize: 14 }} fill={INK.muted}>
        +
      </text>
    </g>
  );
}

/** A small chevron pointing along dir. */
export function Arrow({ x, y, dir, color = INK.live }: { x: number; y: number; dir: "right" | "left" | "down" | "up"; color?: string }) {
  const r = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return <path d="M -5 -5 L 2 0 L -5 5" transform={`translate(${x} ${y}) rotate(${r})`} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />;
}

/** The style block for the diagrams: hover highlight and the current-flow dashes. */
export function ToolkitStyles() {
  return (
    <style>{`
.tk-part{transition:opacity var(--dur-fast) var(--ease-std);}
.tk-part .tk-halo{opacity:0;transition:opacity var(--dur-fast) var(--ease-std);}
.tk-part[data-hot="true"] .tk-halo{opacity:1;}
.tk-part:focus-visible .tk-halo{opacity:1;}
.tk-fade{transition:opacity var(--dur-med) var(--ease-out);}
.tk-bar{transform-box:fill-box;transform-origin:50% 100%;transition:transform var(--dur-med) var(--ease-out);}
.tk-graticule{background-image:radial-gradient(circle,rgba(154,164,182,0.12) 1px,transparent 1.2px);background-size:20px 20px;}
@keyframes tk-flow{to{stroke-dashoffset:-32;}}
@media (prefers-reduced-motion:no-preference){.tk-flow{animation:tk-flow var(--tk-dur,1.6s) linear infinite;}}
@media (prefers-reduced-motion:reduce){.tk-part,.tk-part .tk-halo,.tk-fade,.tk-bar{transition:none!important;}.tk-flow{animation:none!important;}}
`}</style>
  );
}
