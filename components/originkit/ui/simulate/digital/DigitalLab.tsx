"use client";

// Digital Logic lab: pick an example, toggle its inputs, watch wires change state on an ANSI schematic, probe nets
// into a logic analyser, read the truth table (combinational examples) and step or run clocked circuits.
// Simulation is lib/nexus/digital: event-driven, ideal gates, integer tick delays. It is not coupled to the analog
// (MNA) engines; mixed-signal simulation is not supported.

import { useId, useMemo } from "react";

import { docGeo } from "./geometry";
import Schematic from "./schematic";
import Analyzer, { type AnalyzerSignal } from "./analyzer";
import TruthTablePanel from "./truth-table";
import { Diagnostics, InputSwitches, Legend, OutputLeds, type IoItem } from "./panels";
import { clockPeriod, hasClock, RATES, useDigitalLab, WINDOWS } from "./use-digital-lab";
import { DIGITAL_EXAMPLES } from "@/lib/nexus/digital/examples";
import { IPlay, panelBtn, primaryBtn } from "@/components/originkit/ui/build/editor/ui";
import { monoLabel, panelCls, panelHead } from "./style";

const IPause = () => (
  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
    <path d="M7 4.5v11M13 4.5v11" />
  </svg>
);
const IStep = () => (
  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 4.5v11l7.5-5.5zM15 4.5v11" />
  </svg>
);
const IReset = () => (
  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 10A5.5 5.5 0 1 0 10 4.5H6.5M8.5 2 6 4.5 8.5 7" />
  </svg>
);

const selectCls =
  "h-8 min-w-0 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)] outline-none hover:border-[#2a3550] focus-visible:border-[var(--accent)]";

export default function DigitalLab() {
  const lab = useDigitalLab();
  const { ex, sim } = lab;
  const ids = { ex: useId(), rate: useId(), win: useId() };
  const geo = useMemo(() => docGeo(ex.doc), [ex]);
  const clocked = hasClock(ex);
  const period = clockPeriod(ex);
  const sequential = ex.kind === "sequential";

  const ref = (id: string) => ex.doc.elements.find((e) => e.id === id)?.ref ?? id;
  const inputs: IoItem[] = ex.inputs.map((id) => ({ id, label: ref(id), value: sim?.inputValue(id) }));
  const outputs: IoItem[] = ex.outputs.map((id) => ({ id, label: ref(id), value: sim?.probe(id) }));
  const signals: AnalyzerSignal[] = sim ? lab.probes.flatMap((id) => (sim.netOf(id) ? [{ id, label: sim.netOf(id)?.label ?? id, changes: sim.trace(id) }] : [])) : [];
  const diagnostics = sim ? sim.diagnostics() : (lab.bootError ?? []);
  const now = sim?.now() ?? 0;

  return (
    <section className="@container flex min-w-0 flex-col gap-[var(--space-4)]" aria-label="Digital logic lab">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-[var(--space-3)]">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-[22px] tracking-[-0.02em]">Digital logic</h2>
          <p className="m-0 max-w-[62ch] text-[14px] leading-[1.55] text-[var(--muted)]">
            Gate-level circuits with four logic states. Toggle inputs, click any wire to probe it, and step the clock to watch state change tick by tick.
          </p>
        </div>
        <div className="flex flex-col items-start gap-1.5 @2xl:items-end">
          <span className="inline-flex min-h-6 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] px-2.5 py-0.5 font-[family-name:var(--font-mono)] text-[10.5px] uppercase leading-[1.4] tracking-[0.08em] text-[var(--muted)]">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--accent-2)]" />
            Digital logic simulation — event-driven, ideal gates (no analog coupling)
          </span>
          <span className="font-[family-name:var(--font-mono)] text-[10.5px] tracking-[0.04em] text-[var(--gold)]">Mixed-signal (analog + digital) simulation is not supported.</span>
        </div>
      </div>

      {/* toolbar */}
      <div className={`${panelCls} gap-0`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5" role="toolbar" aria-label="Digital lab controls">
          <div className="flex min-w-0 items-center gap-2">
            <label htmlFor={ids.ex} className={monoLabel}>
              Example
            </label>
            <select id={ids.ex} className={`${selectCls} max-w-[220px]`} value={ex.id} onChange={(e) => lab.select(e.target.value)}>
              {DIGITAL_EXAMPLES.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          {sequential && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" className={lab.running ? panelBtn : primaryBtn} onClick={() => lab.setRunning(!lab.running)} aria-pressed={lab.running} disabled={!sim}>
                {lab.running ? <IPause /> : <IPlay />}
                {lab.running ? "Pause" : "Run"}
              </button>
              <button type="button" className={panelBtn} onClick={() => lab.step(1)} disabled={!sim || lab.running} title="Advance one tick">
                <IStep />
                Step
              </button>
              {period && (
                <button type="button" className={panelBtn} onClick={() => lab.step(period)} disabled={!sim || lab.running} title={`Advance one clock period (${period} ticks)`}>
                  +1 clock
                </button>
              )}
              <div className="flex items-center gap-1.5">
                <label htmlFor={ids.rate} className={monoLabel}>
                  Rate
                </label>
                <select id={ids.rate} className={selectCls} value={lab.rate} onChange={(e) => lab.setRate(Number(e.target.value))}>
                  {RATES.map((r) => (
                    <option key={r} value={r}>
                      {r} tick/s
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <button type="button" className={panelBtn} onClick={lab.reset} title="Rebuild the circuit at t = 0 with its initial inputs">
            <IReset />
            Reset
          </button>
          <span className="ml-auto font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--muted)]" aria-live="off">
            t = <span className="text-[var(--fg)]">{now}</span> ticks
            {lab.running && <span className="sr-only"> (running)</span>}
          </span>
        </div>
        {sequential && lab.reduced && !lab.running && clocked && (
          <p className="m-0 border-t border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--muted)]">Reduced motion is on, so the clock does not run by itself. Press Run, or Step through it.</p>
        )}
      </div>

      {/* schematic + side panels */}
      <div className="grid min-w-0 gap-[var(--space-4)] @4xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className={panelCls}>
          <div className={panelHead}>
            <h3 className={`m-0 ${monoLabel}`}>{ex.name}</h3>
            <Legend />
          </div>
          <div className="overflow-x-auto p-3">
            {sim ? (
              <div className="screen p-2">
                <Schematic
                  doc={ex.doc}
                  geo={geo}
                  netlist={sim.netlist}
                  value={(id) => sim.probe(id)}
                  inputValue={(id) => sim.inputValue(id)}
                  probes={lab.probes}
                  onToggleInput={lab.toggle}
                  onToggleProbe={lab.toggleProbe}
                />
              </div>
            ) : (
              <p className="m-0 text-[13px] text-[var(--gold)]">This circuit cannot be simulated; see the diagnostics below.</p>
            )}
          </div>
          <div className="flex flex-col gap-1 border-t border-[var(--border)] px-3 py-2.5">
            <p className="m-0 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)]">{ex.summary}</p>
            <p className="m-0 text-[13px] leading-[1.55] text-[var(--muted)]">{ex.note}</p>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
          <div className={panelCls}>
            <div className={panelHead}>
              <h3 className={`m-0 ${monoLabel}`}>Inputs</h3>
            </div>
            <div className="p-3">
              <InputSwitches items={inputs} onToggle={lab.toggle} />
              {clocked && period && <p className="m-0 mt-2 font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">Clock: period {period} ticks, rising edge every {period} ticks.</p>}
            </div>
          </div>
          <div className={panelCls}>
            <div className={panelHead}>
              <h3 className={`m-0 ${monoLabel}`}>Outputs</h3>
            </div>
            <div className="p-3">
              <OutputLeds items={outputs} />
            </div>
          </div>
          <div className={panelCls}>
            <div className={panelHead}>
              <h3 className={`m-0 ${monoLabel}`}>Truth table</h3>
            </div>
            <div className="p-2">
              {lab.table.table ? (
                <TruthTablePanel
                  table={lab.table.table}
                  inLabels={ex.inputs.map(ref)}
                  outLabels={ex.outputs.map(ref)}
                  current={ex.inputs.map((id) => sim?.inputValue(id))}
                  onApply={(bits) => lab.setInputs(ex.inputs.map((id, i) => [id, bits[i]] as const))}
                />
              ) : (
                <p className="m-0 p-1 text-[13px] leading-[1.55] text-[var(--muted)]">{lab.table.reason}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* analyser */}
      <div className={panelCls}>
        <div className={panelHead}>
          <h3 className={`m-0 ${monoLabel}`}>Logic analyser</h3>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={ids.win} className={monoLabel}>
              Window
            </label>
            <select id={ids.win} className={selectCls} value={lab.windowTicks} onChange={(e) => lab.setWindowTicks(Number(e.target.value))}>
              {WINDOWS.map((w) => (
                <option key={w} value={w}>
                  {w} ticks
                </option>
              ))}
            </select>
            <button type="button" className={panelBtn} onClick={() => lab.setProbes([])} disabled={!lab.probes.length}>
              Clear probes
            </button>
          </div>
        </div>
        <div className="p-3">
          {signals.length ? (
            <div className="screen p-2.5">
              <Analyzer signals={signals} now={now} window={lab.windowTicks} onRemove={(id) => lab.toggleProbe(id)} />
            </div>
          ) : (
            <p className="m-0 text-[13px] text-[var(--muted)]">No probes. Click a wire in the schematic (or focus it and press Enter) to add its net here.</p>
          )}
          <p className="m-0 mt-2 text-[12px] leading-[1.5] text-[var(--muted)]">
            Time is in ticks; each gate and flip-flop switches 1 tick after its inputs change. Hover or focus the traces and use the arrow keys to read values at a cursor. X (gold hatching) is an unknown value; Z (dashed) an undriven net.
          </p>
        </div>
      </div>

      {/* diagnostics + assumptions */}
      <div className="grid min-w-0 gap-[var(--space-4)] @3xl:grid-cols-2">
        <div className={panelCls}>
          <div className={panelHead}>
            <h3 className={`m-0 ${monoLabel}`}>Diagnostics</h3>
          </div>
          <div className="p-3" aria-live="polite">
            <Diagnostics items={diagnostics} />
          </div>
        </div>
        <div className={panelCls}>
          <div className={panelHead}>
            <h3 className={`m-0 ${monoLabel}`}>Model</h3>
          </div>
          <ul className="m-0 flex list-disc flex-col gap-1 py-3 pr-3 pl-7 text-[13px] leading-[1.55] text-[var(--muted)]">
            <li>Ideal gates: no voltages, currents, fan-out limits, rise times or noise margins. For thresholds see the logic-gates lesson.</li>
            <li>Four states: 0, 1, X (unknown) and Z (undriven). A Z input reads as X; AND with any 0 is 0, OR with any 1 is 1, otherwise unknowns give X.</li>
            <li>Every gate and flip-flop has a 1-tick delay. Flip-flops sample D just before the rising clock edge; flip-flops without an initial state start as X.</li>
            <li>Feedback loops are simulated event by event. A loop that never settles is reported as an oscillation instead of showing a made-up value.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
