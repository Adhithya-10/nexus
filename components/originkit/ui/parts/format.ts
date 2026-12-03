// Display formatting for component parameters: SI values with engineering prefixes, plain numbers with their own unit.

import type { ComponentCategory, ElectricalParameter } from "@/lib/nexus/models";
import { COMPONENT_CATEGORIES } from "@/lib/nexus/registry";
import { UNITS, formatSI } from "@/lib/nexus/units";

const minus = (s: string) => s.replace(/^-/, "−");

/** Formats one value of a parameter, e.g. 0.0714 A → "71.4 mA", 25 °C → "25 °C". */
export function formatValue(p: ElectricalParameter, v: number | undefined): string {
  if (v === undefined) return "";
  if (p.quantity === "temperature" || p.quantity === "other") {
    const n = Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(4)));
    let unit = p.unit ?? "";
    let sign = "";
    if (unit.startsWith("±")) {
      sign = "±";
      unit = unit.slice(1);
    }
    const tight = unit === "°";
    return minus(`${sign}${n}${unit ? `${tight ? "" : " "}${unit}` : ""}`);
  }
  const symbol = UNITS[p.quantity].symbol;
  if (symbol === "" || symbol === "dB" || symbol === "dBm") {
    const n = String(Number(v.toPrecision(4)));
    return minus(symbol ? `${n} ${symbol}` : n);
  }
  if (p.quantity === "length" && Math.abs(v) >= 0.01 && Math.abs(v) < 1) return minus(`${Number((v * 100).toPrecision(3))} cm`);
  // A small value beside a larger one in the same row reads in the larger one's unit: −0.3 V to 3.6 V, not −300 mV.
  const ref = Math.max(...[p.min, p.typ, p.max].filter((x): x is number => x !== undefined).map(Math.abs));
  if (Math.abs(v) < ref && ref >= 1 && ref < 1000 && Math.abs(v) >= 0.01) return minus(`${Number(v.toPrecision(3))} ${symbol}`);
  return minus(formatSI(v, symbol, 3, { trim: true }).text);
}

/** One-line summary: "1.8–2.2 V (typ 2 V)", "≤ 1.1 V", "≥ 300 MHz", or the note when there is no number. */
export function formatRange(p: ElectricalParameter): string {
  const { min, typ, max } = p;
  if (min !== undefined && max !== undefined) return `${formatValue(p, min)} to ${formatValue(p, max)}${typ !== undefined ? ` (typ ${formatValue(p, typ)})` : ""}`;
  if (typ !== undefined) return `${formatValue(p, typ)}${max !== undefined ? `, ≤ ${formatValue(p, max)}` : min !== undefined ? `, ≥ ${formatValue(p, min)}` : ""}`;
  if (max !== undefined) return `≤ ${formatValue(p, max)}`;
  if (min !== undefined) return `≥ ${formatValue(p, min)}`;
  return p.note ?? "—";
}

export const categoryLabel = (c: ComponentCategory) => COMPONENT_CATEGORIES.find((x) => x.id === c)?.label ?? c;

/** Singular category names for a part's eyebrow. */
export const CATEGORY_SINGULAR: Record<ComponentCategory, string> = {
  passive: "Passive",
  semiconductor: "Semiconductor",
  "integrated-circuit": "Integrated circuit",
  "development-board": "Development board",
  sensor: "Sensor module",
  display: "Display",
  electromechanical: "Electromechanical",
};
