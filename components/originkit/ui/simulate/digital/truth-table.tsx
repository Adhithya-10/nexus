"use client";

// Truth table for a combinational example, computed by simulating every input combination to rest. The row that
// matches the current inputs is highlighted; each row's button applies that combination.

import type { Logic } from "@/lib/nexus/digital/logic";
import type { LogicTruthTable } from "@/lib/nexus/digital/sim";
import { logicColor } from "./style";

export default function TruthTablePanel({ table, inLabels, outLabels, current, onApply }: { table: LogicTruthTable; inLabels: ReadonlyArray<string>; outLabels: ReadonlyArray<string>; current: ReadonlyArray<Logic | undefined>; onApply: (bits: ReadonlyArray<0 | 1>) => void }) {
  const curKey = current.every((v) => v === 0 || v === 1) ? current.join("") : null;
  const th = "px-2 py-1 text-center font-[family-name:var(--font-mono)] text-[10.5px] font-normal uppercase tracking-[0.08em] text-[var(--muted)]";
  return (
    <div className="max-h-[320px] overflow-auto">
      <table className="w-full border-collapse font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums">
        <caption className="sr-only">Truth table: inputs {inLabels.join(", ")}; outputs {outLabels.join(", ")}. The current row is marked.</caption>
        <thead className="sticky top-0 bg-[var(--surface)]">
          <tr className="border-b border-[var(--border)]">
            <th scope="col" className={th}>
              <span className="sr-only">Apply</span>
            </th>
            {inLabels.map((l) => (
              <th key={`i-${l}`} scope="col" className={th}>
                {l}
              </th>
            ))}
            {outLabels.map((l, i) => (
              <th key={`o-${l}`} scope="col" className={`${th} text-[var(--accent)]! ${i === 0 ? "border-l border-[var(--border)]" : ""}`}>
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, k) => {
            const on = curKey === r.in.join("");
            return (
              <tr key={k} aria-current={on ? "true" : undefined} className={`border-b border-[var(--border)]/50 ${on ? "bg-[rgba(34,211,238,0.10)]" : "hover:bg-[rgba(242,245,250,0.03)]"}`}>
                <td className="w-8 px-1 py-0.5 text-center">
                  <button
                    type="button"
                    onClick={() => onApply(r.in)}
                    aria-label={`Set inputs to ${inLabels.map((l, i) => `${l} = ${r.in[i]}`).join(", ")}`}
                    className={`grid h-6 w-7 cursor-pointer place-items-center rounded-[4px] border bg-transparent p-0 text-[10px] ${on ? "border-[var(--accent)]/60 text-[var(--accent)]" : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]"}`}
                  >
                    {on ? "●" : k}
                  </button>
                </td>
                {r.in.map((b, i) => (
                  <td key={`i${i}`} className="px-2 py-0.5 text-center" style={{ color: b ? "var(--fg)" : "#9aa4b6" }}>
                    {b}
                  </td>
                ))}
                {r.out.map((v, i) => (
                  <td key={`o${i}`} className={`px-2 py-0.5 text-center ${i === 0 ? "border-l border-[var(--border)]" : ""}`} style={{ color: v === 0 ? "#9aa4b6" : logicColor(v) }}>
                    {String(v)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
