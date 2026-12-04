// Logic-state colours and small shared class strings for the Digital Logic lab.

import type { Logic } from "@/lib/nexus/digital/logic";

/** 1 = cyan, 0 = dim slate, X = gold, Z = muted (drawn dashed). */
export const LOGIC_COLOR: Readonly<Record<string, string>> = {
  "1": "#22d3ee",
  "0": "#4b5a73",
  X: "#d4a64a",
  Z: "#7d8799",
};

export const logicColor = (v: Logic | undefined) => (v === undefined ? LOGIC_COLOR.Z : LOGIC_COLOR[String(v)]);

export const logicName = (v: Logic | undefined) => (v === 1 ? "1 (HIGH)" : v === 0 ? "0 (LOW)" : v === "X" ? "X (unknown)" : v === "Z" ? "Z (undriven)" : "no value");

export const monoLabel = "font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)]";

/** Panel shell used by every block of the lab. */
export const panelCls = "instrument flex min-w-0 flex-col";
export const panelHead = "flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-1.5";
