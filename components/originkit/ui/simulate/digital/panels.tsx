"use client";

// Side panels of the Digital Logic lab: input switches, output LEDs, the diagnostics list and the logic-state legend.

import type { Logic } from "@/lib/nexus/digital/logic";
import type { DigitalDiagnostic } from "@/lib/nexus/digital/netlist";
import { SevChip } from "@/components/originkit/ui/build/editor/ui";
import { LOGIC_COLOR, logicColor, logicName, monoLabel } from "./style";

export type IoItem = { readonly id: string; readonly label: string; readonly value: Logic | undefined };

export function InputSwitches({ items, onToggle }: { items: ReadonlyArray<IoItem>; onToggle: (id: string) => void }) {
  if (!items.length) return <p className="m-0 text-[13px] text-[var(--muted)]">No switches: this circuit is driven by its clock.</p>;
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
      {items.map((it) => {
        const on = it.value === 1;
        return (
          <li key={it.id}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={`Input ${it.label}: ${logicName(it.value)}. Toggle`}
              onClick={() => onToggle(it.id)}
              className={`flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-2.5 transition-colors ${on ? "border-[var(--accent)]/55 bg-[rgba(34,211,238,0.08)]" : "border-[var(--border)] bg-[#03060c] hover:border-[#2a3550]"}`}
            >
              <span className="truncate font-[family-name:var(--font-mono)] text-[13px] text-[var(--fg)]">{it.label}</span>
              <span aria-hidden="true" className={`relative h-[18px] w-[32px] shrink-0 rounded-full border ${on ? "border-[var(--accent)]/70 bg-[rgba(34,211,238,0.25)]" : "border-[var(--border)] bg-[#0a1120]"}`}>
                <span className={`absolute top-[2px] size-3 rounded-full transition-[left] ${on ? "left-[16px] bg-[var(--accent)]" : "left-[2px] bg-[#4b5a73]"}`} style={it.value === "X" || it.value === "Z" ? { background: LOGIC_COLOR.X } : undefined} />
              </span>
              <span aria-hidden="true" className="w-3 font-[family-name:var(--font-mono)] text-[13px] tabular-nums" style={{ color: it.value === 0 ? "#9aa4b6" : logicColor(it.value) }}>
                {it.value ?? "—"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function OutputLeds({ items }: { items: ReadonlyArray<IoItem> }) {
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0" aria-live="polite">
      {items.map((it) => {
        const v = it.value;
        return (
          <li key={it.id} className="flex h-10 items-center gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5">
            <span
              aria-hidden="true"
              className="size-3.5 shrink-0 rounded-full border"
              style={{
                background: v === 1 ? LOGIC_COLOR["1"] : v === "X" ? "repeating-linear-gradient(45deg,#d4a64a 0 2px,rgba(212,166,74,0.15) 2px 4px)" : "#111a2b",
                borderColor: v === 1 ? "#a5f3fc" : v === "X" ? LOGIC_COLOR.X : "#4b5a73",
                borderStyle: v === "Z" || v === undefined ? "dashed" : "solid",
                boxShadow: v === 1 ? "0 0 12px rgba(34,211,238,0.6)" : undefined,
              }}
            />
            <span className="min-w-0 flex-1 truncate font-[family-name:var(--font-mono)] text-[13px] text-[var(--fg)]">{it.label}</span>
            <span className="font-[family-name:var(--font-mono)] text-[13px] tabular-nums" style={{ color: v === 0 ? "#9aa4b6" : logicColor(v) }}>
              <span className="sr-only">{it.label} = </span>
              {v ?? "—"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function Diagnostics({ items }: { items: ReadonlyArray<DigitalDiagnostic> }) {
  if (!items.length)
    return (
      <p className="m-0 flex items-center gap-2 text-[13px] text-[var(--muted)]">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--accent)]" />
        No problems found: every input is driven, each net has one driver.
      </p>
    );
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {items.map((d, i) => (
        <li key={`${d.code}-${i}`} className="flex items-start gap-2 text-[13px] leading-[1.5] text-[var(--fg)]">
          <SevChip severity={d.severity} />
          <span className="min-w-0">
            <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{d.code} · </span>
            {d.message}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Legend() {
  const item = (v: Logic, text: string) => (
    <li className="flex items-center gap-1.5">
      <svg width={22} height={10} aria-hidden="true">
        {v === "X" ? (
          <rect x={1} y={1} width={20} height={8} fill="rgba(212,166,74,0.18)" stroke={LOGIC_COLOR.X} strokeWidth={1} />
        ) : (
          <line x1={1} x2={21} y1={5} y2={5} stroke={logicColor(v)} strokeWidth={2} strokeDasharray={v === "Z" ? "4 3" : undefined} />
        )}
      </svg>
      <span>{text}</span>
    </li>
  );
  return (
    <ul className={`m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 ${monoLabel} normal-case! tracking-[0.02em]!`} aria-label="Wire colours">
      {item(1, "1 high")}
      {item(0, "0 low")}
      {item("X", "X unknown")}
      {item("Z", "Z undriven")}
    </ul>
  );
}
