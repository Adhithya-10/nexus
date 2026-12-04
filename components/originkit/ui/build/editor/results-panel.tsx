"use client";

// Results tab: the DC operating point in full, its self-checks, or the failure diagnostics. Never shows values for a
// circuit that has changed since the run, and never shows values when the solve failed.

import { specOf } from "@/lib/nexus/circuit/parts";
import { DEFAULTS } from "@/lib/nexus/sim/dc";
import type { EditorState } from "./use-editor";
import { IPlay, REGION_LABEL, SevChip, primaryBtn, si } from "./ui";

const th = "px-3 py-1.5 font-normal";
const td = "px-3 py-1.5 font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums";

function Assumptions() {
  return (
    <details className="instrument group overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)] hover:text-[var(--fg)]">
        Solver assumptions
        <span className="transition-transform group-open:rotate-90">›</span>
      </summary>
      <ul className="m-0 flex list-disc flex-col gap-1.5 border-t border-[var(--border)] py-3 pl-8 pr-4 text-[12.5px] leading-[1.55] text-[var(--fg)]">
        <li>Modified Nodal Analysis: node voltages plus one current per voltage-defined branch; dense LU with partial pivoting.</li>
        <li>DC steady state: capacitors are open circuits; ideal inductors are shorts (0 V branches, current reported).</li>
        <li>Ideal independent sources (no internal resistance, no limits); ideal switches (0 Ω closed, open = no connection); ideal wires.</li>
        <li>Diodes and LEDs: Shockley equation with series resistance, Vt at 27 °C. Newton–Raphson with SPICE pnjlim junction limiting; gmin = {DEFAULTS.gmin} S across each junction.</li>
        <li>Transistors: BJTs (NPN, PNP) with the transport Ebers–Moll model and forward Early effect; MOSFETs (NMOS, PMOS) with the level-1 square law. The operating region is reported for each.</li>
        <li>Convergence: reltol {DEFAULTS.reltol}, vntol {DEFAULTS.vntol * 1e6} µV, abstol {DEFAULTS.abstol} A, at most {DEFAULTS.maxIter} iterations; then gmin stepping and source stepping.</li>
        <li>Before solving: ground required; voltage-source loops, contradictory sources, current-source cut-sets and floating islands are detected. If anything fails, no values are shown.</li>
        <li>Not modelled here: temperature, tolerance, reverse breakdown, ICs and microcontrollers (design-only), device capacitances. AC sweeps and transient waveforms run in Simulate.</li>
        <li>Current arrows on the canvas show the calculated current's direction and relative size; they are not a simulation of electron motion.</li>
      </ul>
    </details>
  );
}

export default function ResultsPanel({ ed }: { ed: EditorState }) {
  const r = ed.fresh;
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col gap-1">
        <span className="label">DC operating point</span>
        <h2 className="m-0 text-[22px] tracking-[-0.02em]">{ed.meta.name}</h2>
      </div>
      <div className="flex items-center gap-2">
        {ed.result && (
          <button type="button" className="inline-flex h-8 cursor-pointer items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-3 text-[12.5px] text-[var(--muted)] hover:text-[var(--fg)]" onClick={ed.clearResults}>
            Clear results
          </button>
        )}
        <button type="button" className={primaryBtn} onClick={ed.run} disabled={ed.solving || ed.empty}>
          <IPlay /> {ed.solving ? "Solving…" : ed.result ? "Run again" : "Run"}
        </button>
      </div>
    </div>
  );

  let body;
  if (ed.empty) body = <p className="m-0 text-[14px] text-[var(--muted)]">Place a source, some parts and a ground, then run the DC analysis.</p>;
  else if (ed.stale)
    body = (
      <div role="status" className="rounded-[var(--radius-md)] border border-[var(--gold)]/35 bg-[var(--gold-soft)] px-4 py-3 text-[13.5px] text-[var(--fg)]">
        <strong className="font-medium text-[var(--gold)]">Out of date.</strong> The circuit changed since this run, so its numbers no longer apply and are hidden. Run again{ed.prefs.auto ? " (Auto is on: it re-runs as you edit)" : ""}.
      </div>
    );
  else if (ed.failed)
    body = (
      <div className="instrument overflow-hidden">
        <div className="border-b border-[var(--border)] px-4 py-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[#ff9aa2]">No solution: nothing to show</div>
        <ul className="m-0 list-none p-0">
          {ed.failed.diagnostics.map((d, i) => (
            <li key={i} className="flex items-start gap-2.5 border-b border-[var(--border)] px-4 py-2.5 last:border-b-0">
              <SevChip severity={d.severity} />
              <span className="text-[13px] leading-[1.55] text-[var(--fg)]">
                {d.message} <span className="font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">{d.code}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  else if (!r) body = <p className="m-0 text-[14px] text-[var(--muted)]">Not run yet. Press Run (⌘↵), or turn on Auto to solve as you edit.</p>;
  else {
    const sources = r.parts.filter((p) => p.p !== null && p.p < 0);
    const delivered = sources.reduce((s, p) => s - p.p!, 0);
    const absorbed = r.parts.filter((p) => p.p !== null && p.p > 0).reduce((s, p) => s + p.p!, 0);
    const balanceOk = Math.abs(r.stats.powerSum) <= 1e-9 * r.stats.powerScale + 1e-15;
    const transistors = r.parts.flatMap((p) => (p.transistor ? [{ p, t: p.transistor }] : []));
    body = (
      <>
        {r.diagnostics.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {r.diagnostics.map((d, i) => (
              <li key={i} className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2">
                <SevChip severity={d.severity} />
                <span className="text-[12.5px] leading-[1.5] text-[var(--fg)]">{d.message}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)]">
          <section className="instrument overflow-hidden" aria-label="Node voltages">
            <div className="border-b border-[var(--border)] px-4 py-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Node voltages (to ground)</div>
            <table className="w-full border-collapse text-left">
              <tbody>
                {r.nodes.map((n) => (
                  <tr key={n.key} className="border-t border-[var(--border)] first:border-t-0" onMouseEnter={() => ed.setHighlightNet(n.key)} onMouseLeave={() => ed.setHighlightNet(null)}>
                    <td className={`${td} ${n.net === "0" ? "text-[var(--muted)]" : "text-[var(--accent)]"}`}>{n.net === "0" ? "0 · GND" : n.net}</td>
                    <td className={`${td} text-right text-[var(--gold)]`}>{n.v === null ? "— floating" : si(n.v, "V", 5)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="instrument overflow-x-auto" aria-label="Parts">
            <table className="w-full min-w-[520px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border)] font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
                  <th className={th}>Part</th>
                  <th className={`${th} text-right`}>V (1→2)</th>
                  <th className={`${th} text-right`}>I (1→2)</th>
                  <th className={`${th} text-right`}>P</th>
                  <th className={th}>State</th>
                </tr>
              </thead>
              <tbody>
                {r.parts.map((p) => (
                  <tr key={p.id} className={`cursor-pointer border-t border-[var(--border)] hover:bg-[rgba(242,245,250,0.02)] ${ed.selection.parts.includes(p.id) ? "bg-[rgba(34,211,238,0.05)]" : ""}`} onClick={() => ed.setSelection({ parts: [p.id], links: [], nodes: [] })}>
                    <td className="px-3 py-1.5 text-[12.5px]">
                      <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{p.ref}</span> <span className="text-[var(--muted)]">{specOf(p.kind)?.name}</span>
                    </td>
                    <td className={`${td} text-right text-[var(--fg)]`}>{si(p.v, "V")}</td>
                    <td className={`${td} text-right text-[var(--fg)]`}>{si(p.i, "A")}</td>
                    <td className={`${td} text-right ${p.p !== null && p.p < 0 ? "text-[var(--accent)]" : "text-[var(--gold)]"}`}>{si(p.p, "W")}</td>
                    <td className={`px-3 py-1.5 text-[12px] ${p.transistor && p.transistor.region !== "cutoff" ? "text-[var(--accent)]" : "text-[var(--muted)]"}`}>{p.transistor ? REGION_LABEL[p.transistor.region] ?? p.state : p.state ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="m-0 border-t border-[var(--border)] px-3 py-2 text-[11.5px] leading-[1.5] text-[var(--muted)]">Sign convention: V and I from the part's first terminal to its second (passive convention). P &gt; 0 absorbs, P &lt; 0 delivers (sources).</p>
          </section>
        </div>
        {transistors.length > 0 && (
          <section className="instrument overflow-x-auto" aria-label="Transistor operating points">
            <div className="border-b border-[var(--border)] px-4 py-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Transistor operating points</div>
            <table className="w-full min-w-[620px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border)] font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
                  <th className={th}>Part</th>
                  <th className={th}>Region</th>
                  <th className={`${th} text-right`}>V_BE / V_GS</th>
                  <th className={`${th} text-right`}>V_CE / V_DS</th>
                  <th className={`${th} text-right`}>I_C / I_D</th>
                  <th className={`${th} text-right`}>I_B</th>
                  <th className={`${th} text-right`}>β</th>
                </tr>
              </thead>
              <tbody>
                {transistors.map(({ p, t }) => (
                  <tr key={p.id} className={`cursor-pointer border-t border-[var(--border)] hover:bg-[rgba(242,245,250,0.02)] ${ed.selection.parts.includes(p.id) ? "bg-[rgba(34,211,238,0.05)]" : ""}`} onClick={() => ed.setSelection({ parts: [p.id], links: [], nodes: [] })}>
                    <td className="px-3 py-1.5 text-[12.5px]">
                      <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{p.ref}</span> <span className="text-[var(--muted)]">{t.polarity.toUpperCase()}</span>
                    </td>
                    <td className={`px-3 py-1.5 text-[12px] ${t.region === "cutoff" ? "text-[var(--muted)]" : "text-[var(--accent)]"}`}>{REGION_LABEL[t.region] ?? t.region}</td>
                    <td className={`${td} text-right text-[var(--fg)]`}>{si(t.type === "bjt" ? t.vbe : t.vgs, "V")}</td>
                    <td className={`${td} text-right text-[var(--fg)]`}>{si(t.type === "bjt" ? t.vce : t.vds, "V")}</td>
                    <td className={`${td} text-right text-[var(--gold)]`}>{si(t.type === "bjt" ? t.ic : t.id, "A")}</td>
                    <td className={`${td} text-right text-[var(--fg)]`}>{t.type === "bjt" ? si(t.ib, "A") : "—"}</td>
                    <td className={`${td} text-right text-[var(--fg)]`}>{t.type === "bjt" && t.beta !== null ? t.beta.toFixed(1) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="m-0 border-t border-[var(--border)] px-3 py-2 text-[11.5px] leading-[1.5] text-[var(--muted)]">Voltages are actual terminal differences (negative for PNP and PMOS in normal use); currents flow into the device terminal. MOSFET gates draw no DC current.</p>
          </section>
        )}
        <section className="instrument grid gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Checks">
          {[
            ["Sources deliver", si(delivered, "W")],
            ["Parts absorb", si(absorbed, "W")],
            ["Power balance Σ P", `${r.stats.powerSum.toExponential(2)} W ${balanceOk ? "✓" : "✗"}`],
            ["Max KCL residual", `${r.stats.kclMax.toExponential(2)} A`],
            ["Unknowns", `${r.stats.unknowns}`],
            ["Method", r.stats.method],
            ["Iterations", `${r.stats.iterations}`],
            ["Linear residual", r.stats.residual.toExponential(2)],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] py-1 text-[12.5px] sm:border-b-0">
              <span className="text-[var(--muted)]">{k}</span>
              <span className="font-[family-name:var(--font-mono)] tabular-nums text-[var(--fg)]">{v}</span>
            </div>
          ))}
        </section>
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 p-4 md:p-5">
      {header}
      {body}
      <Assumptions />
    </div>
  );
}
