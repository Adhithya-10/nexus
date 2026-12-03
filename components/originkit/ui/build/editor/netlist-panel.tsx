"use client";

// Netlist tab: derived nets with their terminals, the SPICE netlist text, and the full electrical rule check.

import { useMemo } from "react";

import { specOf } from "@/lib/nexus/circuit/parts";
import { exportSpice, validateSpice } from "@/lib/nexus/sim/spice";
import { CopyButton } from "@/components/originkit/ui/shell/controls";
import type { EditorState } from "./use-editor";
import { SevChip } from "./ui";

export function ErcList({ ed, compact = false }: { ed: EditorState; compact?: boolean }) {
  const groups = (["error", "warning", "info"] as const).map((s) => ({ s, items: ed.erc.filter((x) => x.severity === s) }));
  if (!ed.erc.length) return <p className="m-0 px-4 py-3 text-[13px] text-[var(--accent)]">All rule checks pass.</p>;
  return (
    <div className="flex flex-col">
      {groups.map(({ s, items }) =>
        items.length ? (
          <div key={s}>
            {!compact && (
              <div className="border-b border-[var(--border)] bg-[rgba(242,245,250,0.02)] px-4 py-1.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                {s === "error" ? "Errors" : s === "warning" ? "Warnings" : "Info"} · {items.length}
              </div>
            )}
            <ul className="m-0 list-none p-0">
              {items.map((d, i) => (
                <li key={`${d.code}-${i}`}>
                  <button
                    type="button"
                    disabled={!d.parts.length}
                    onClick={() => ed.setSelection({ parts: d.parts, links: [], nodes: [] })}
                    className="flex w-full cursor-pointer items-start gap-2.5 border-b border-[var(--border)] bg-transparent px-4 py-2 text-left transition-colors last:border-b-0 hover:bg-[rgba(242,245,250,0.03)] disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <SevChip severity={d.severity} />
                    <span className="min-w-0 text-[12.5px] leading-[1.5] text-[var(--fg)]">
                      {d.message}
                      <span className="ml-1.5 font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">
                        {d.code}
                        {d.certainty === "heuristic" ? " · heuristic" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </div>
  );
}

export default function NetlistPanel({ ed }: { ed: EditorState }) {
  const spice = useMemo(() => exportSpice(ed.doc, ed.meta.name), [ed.doc, ed.meta.name]);
  const check = useMemo(() => validateSpice(spice.text), [spice.text]);
  const refOf = (id: string) => ed.doc.parts.find((p) => p.id === id);
  return (
    <div className="mx-auto grid w-full max-w-[1280px] gap-4 p-4 md:p-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="instrument overflow-hidden" aria-labelledby="nl-nets">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
          <h2 id="nl-nets" className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">
            Nets
          </h2>
          <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
            {ed.netlist.nets.length} nets · {ed.doc.parts.length} parts
          </span>
        </div>
        {ed.netlist.nets.length === 0 ? (
          <p className="m-0 px-4 py-3 text-[13px] text-[var(--muted)]">No parts yet.</p>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
                <th className="px-4 py-1.5 font-normal">Net</th>
                <th className="px-2 py-1.5 font-normal">Terminals</th>
                <th className="px-4 py-1.5 text-right font-normal">V</th>
              </tr>
            </thead>
            <tbody>
              {ed.netlist.nets.map((n) => {
                const v = ed.fresh?.nodes.find((x) => x.key === n.key)?.v;
                const on = ed.highlightNet === n.key;
                return (
                  <tr
                    key={n.key}
                    onMouseEnter={() => ed.setHighlightNet(n.key)}
                    onMouseLeave={() => ed.setHighlightNet(null)}
                    onClick={() => ed.setHighlightNet(on ? null : n.key)}
                    className={`cursor-pointer border-t border-[var(--border)] align-top transition-colors ${on ? "bg-[rgba(34,211,238,0.06)]" : "hover:bg-[rgba(242,245,250,0.02)]"}`}
                  >
                    <td className={`whitespace-nowrap px-4 py-2 font-[family-name:var(--font-mono)] text-[12.5px] ${n.ground ? "text-[var(--muted)]" : "text-[var(--accent)]"}`}>{n.ground ? "0 · GND" : n.name}</td>
                    <td className="px-2 py-1.5">
                      <span className="flex flex-wrap gap-1">
                        {n.pins.map((e) => {
                          const p = refOf(e.part);
                          if (!p) return null;
                          const pin = specOf(p.kind)?.pins.find((x) => x.id === e.pin);
                          return (
                            <span key={`${e.part}.${e.pin}`} title={pin?.name} className="rounded-[4px] border border-[var(--border)] px-1.5 py-px font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--fg)]">
                              {p.ref}.{e.pin}
                            </span>
                          );
                        })}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--gold)]">{v === undefined ? "" : v === null ? "—" : `${Number(v.toPrecision(5))} V`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <div className="flex min-w-0 flex-col gap-4">
        <section className="instrument overflow-hidden" aria-labelledby="nl-erc">
          <div className="border-b border-[var(--border)] px-4 py-2.5">
            <h2 id="nl-erc" className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">
              Electrical rule check
            </h2>
          </div>
          <ErcList ed={ed} />
          <p className="m-0 border-t border-[var(--border)] px-4 py-2 text-[11.5px] leading-[1.5] text-[var(--muted)]">Errors and warnings follow from the model. Items marked heuristic are likely mistakes, not certain faults.</p>
        </section>

        <section className="instrument overflow-hidden" aria-labelledby="nl-spice">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2">
            <h2 id="nl-spice" className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">
              SPICE netlist
            </h2>
            <CopyButton text={spice.text} label="Copy" />
          </div>
          <pre className="m-0 max-h-[340px] overflow-auto bg-[#03060c] px-4 py-3 font-[family-name:var(--font-mono)] text-[12px] leading-[1.6] text-[#c9d2e0]">{spice.text}</pre>
          <div className="flex flex-col gap-1 border-t border-[var(--border)] px-4 py-2 text-[11.5px] leading-[1.5] text-[var(--muted)]">
            <span>
              {check.ok ? <span className="text-[var(--accent)]">Valid</span> : <span className="text-[#ff9aa2]">Invalid: {check.errors.join("; ")}</span>} against the documented SPICE3 subset (R, C, L, V, I, D, .model, .op). Compatibility with a specific simulator has not been tested here.
            </span>
            {check.warnings.length > 0 && <span className="text-[var(--gold)]">{check.warnings.join("; ")} (open ends; most simulators warn).</span>}
            {spice.skipped.length > 0 && <span className="text-[var(--gold)]">Not exported (design-only, no model): {spice.skipped.join(", ")}.</span>}
          </div>
        </section>
      </div>
    </div>
  );
}
