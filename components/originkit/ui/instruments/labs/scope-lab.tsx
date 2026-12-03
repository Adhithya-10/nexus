"use client";

// Scope lab: the two-channel function generator wired to the dual-channel oscilloscope. The scope acquires the
// generator's waveform definitions as SignalSources and measures what it acquires.

import { useCallback, useMemo, useState } from "react";

import { properties } from "@/lib/nexus/signal/waveforms";
import { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { OriginBadge, useFormat } from "@/components/originkit/ui/shell/controls";
import { waveformSource } from "../core";
import FunctionGenerator, { DEFAULT_CHANNELS, type GeneratorChannel } from "../function-generator";
import Oscilloscope, { type ScopeReadings } from "../oscilloscope";

export default function ScopeLab() {
  const fmt = useFormat();
  const [gen, setGen] = useState<ReadonlyArray<GeneratorChannel>>(DEFAULT_CHANNELS);
  const [readings, setReadings] = useState<ScopeReadings | null>(null);
  const channels = useMemo(() => gen.map((g, i) => ({ source: waveformSource(g, g.enabled, `Generator CH${i + 1}`), label: `AFG CH${i + 1}` })), [gen]);
  const onChange = useCallback((i: number, next: GeneratorChannel) => setGen((g) => g.map((c, j) => (j === i ? next : c))), []);
  const val = (m: { value: number; valid: boolean; unit: string } | undefined) => (m && m.valid ? (m.unit === "" ? `${(m.value * 100).toFixed(1)} %` : fmt(m.value, m.unit)) : "—");

  return (
    <section className="@container flex min-w-0 flex-col gap-[var(--space-4)]" aria-label="Function generator and oscilloscope">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 text-[22px] tracking-[-0.02em]">Function generator → oscilloscope</h2>
          <p className="m-0 max-w-[72ch] text-[14px] leading-[1.55] text-[var(--muted)]">
            Generated signal — not a circuit measurement. The scope triggers on CH1 and measures the record it acquires. Probing a circuit arrives with the circuit simulation engine, which is in development.
          </p>
        </div>
        <OriginBadge origin="generated" />
      </div>
      <div className="grid min-w-0 gap-[var(--space-4)] @5xl:grid-cols-[300px_minmax(0,1fr)]">
        <div className="order-2 min-w-0 @5xl:order-1">
          <FunctionGenerator channels={gen} onChange={onChange} />
        </div>
        <div className="order-1 min-w-0 @5xl:order-2">
          <Oscilloscope
            channels={channels}
            origin="generated"
            initial={{ tdiv: 200e-6, vdiv: [0.5, 0.5], position: [1.5, -2] }}
            onReadings={setReadings}
            note={<>Each trace is the generator&apos;s waveform definition evaluated at the scope&apos;s sample instants. Measurements are computed from those samples, not copied from the generator settings.</>}
          />
        </div>
      </div>

      <Inspector>
        {gen.map((g, i) => {
          const p = properties(g);
          const m = readings?.channels[i] ?? null;
          return (
            <InspectorSection key={i} title={`CH${i + 1} · ${g.enabled ? g.shape : "output off"}`}>
              <PropRow label="Set f" value={fmt(g.frequency, "Hz")} />
              <PropRow label="Set A (peak)" value={fmt(g.amplitude, "V")} />
              <PropRow label="Theory Vrms" value={fmt(g.enabled ? p.vrms : 0, "V")} />
              <PropRow label="Measured f" value={val(m?.frequency)} accent />
              <PropRow label="Measured Vpp" value={val(m?.vpp)} accent />
              <PropRow label="Measured Vrms" value={val(m?.vrms)} accent />
              <PropRow label="Measured duty" value={val(m?.duty)} />
            </InspectorSection>
          );
        })}
        <InspectorSection title="Scope">
          <PropRow label="Status" value={readings?.status ?? "—"} />
          <PropRow label="Time/div" value={readings ? fmt(readings.tdiv, "s", 3) : "—"} />
          <PropRow label="Phase CH1→CH2" value={readings?.phase?.valid ? `${readings.phase.phaseDeg.toFixed(1)}°` : "—"} />
          <p className="m-0 text-[12px] leading-[1.5] text-[var(--muted)]">Generated signal, not a circuit measurement.</p>
        </InspectorSection>
      </Inspector>
    </section>
  );
}
