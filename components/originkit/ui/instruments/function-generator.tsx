"use client";

// Two-channel function generator control panel. Amplitude is PEAK volts (A); Vpp = 2·A and the true RMS (with the
// offset) are shown from the analytic definitions in lib/nexus/signal/waveforms. It only sets definitions; the scope
// acquires and measures them independently.

import { useEffect, useId, useState } from "react";

import { parseQuantity } from "@/lib/nexus/units";
import { WAVE_SHAPES, clampDuty, properties, type WaveformDef, type WaveShape } from "@/lib/nexus/signal/waveforms";
import { Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import { TRACE } from "./core";

export type GeneratorChannel = WaveformDef & { readonly enabled: boolean };

export const F_MIN = 1;
export const F_MAX = 1e6;

const COLORS = [TRACE.ch1, TRACE.ch2];

function ShapeIcon({ shape }: { shape: WaveShape }) {
  const d: Record<WaveShape, string> = {
    sine: "M1 8 C4 -1 7 -1 9 8 S14 17 17 8",
    square: "M1 12 V4 H9 V12 H17 V4",
    triangle: "M1 8 L5 2 L13 14 L17 8",
    sawtooth: "M1 8 L9 2 V14 L17 8",
    pulse: "M1 12 V4 H5 V12 H13 V4 H17",
  };
  return (
    <svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true" className="shrink-0">
      <path d={d[shape]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** Frequency typed as text ("1k", "2.5 kHz", "440"), committed on Enter or blur. */
function FrequencyInput({ value, onChange, label }: { value: number; onChange: (f: number) => void; label: string }) {
  const id = useId();
  const fmt = useFormat();
  const [text, setText] = useState(() => fmt(value, "Hz", 4));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(fmt(value, "Hz", 4));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const commit = () => {
    const r = parseQuantity(text, "Hz");
    if (!r.ok) return setError(r.error);
    if (r.value < F_MIN || r.value > F_MAX) return setError(`Between ${fmt(F_MIN, "Hz", 1)} and ${fmt(F_MAX, "Hz", 1)}`);
    setError(null);
    onChange(r.value);
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="sr-only">{label}, typed</label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        className="nx-field h-10! pr-3! text-[15px]!"
        value={text}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-e` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
      />
      {error && <span id={`${id}-e`} role="alert" className="text-[12px] text-[var(--gold)]">{error}</span>}
    </div>
  );
}

export default function FunctionGenerator({ channels, onChange }: { channels: ReadonlyArray<GeneratorChannel>; onChange: (index: number, next: GeneratorChannel) => void }) {
  const fmt = useFormat();
  const [sel, setSel] = useState(0);
  const c = channels[sel];
  const set = (patch: Partial<GeneratorChannel>) => onChange(sel, { ...c, ...patch });
  const p = properties(c);
  const color = COLORS[sel];

  return (
    <div className="instrument min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]">
        <div className="flex items-center gap-[var(--space-3)]">
          <span className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.14em] text-[var(--muted)]">NEXUS · AFG</span>
          <h3 className="m-0 text-[16px]">Function generator</h3>
        </div>
        <div className="nx-seg" role="tablist" aria-label="Generator channel">
          {channels.map((ch, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === sel} onClick={() => setSel(i)} className="h-8! px-3!">
              <span aria-hidden="true" className="mr-1.5 inline-block size-1.5 rounded-full align-middle" style={{ background: ch.enabled ? COLORS[i] : "var(--muted)" }} />
              CH{i + 1}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-[var(--space-4)] p-[var(--space-4)]" role="tabpanel" aria-label={`Channel ${sel + 1} settings`}>
        <div className="flex items-center justify-between gap-[var(--space-3)]">
          <span className="font-[family-name:var(--font-mono)] text-[12px] font-semibold tracking-[0.1em]" style={{ color }}>CH{sel + 1} OUTPUT</span>
          <button
            type="button"
            role="switch"
            aria-checked={c.enabled}
            aria-label={`Channel ${sel + 1} output`}
            onClick={() => set({ enabled: !c.enabled })}
            className="flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] px-3 font-[family-name:var(--font-mono)] text-[11px] tracking-[0.1em]"
            style={{ color: c.enabled ? color : "var(--muted)", background: c.enabled ? `${color}1a` : "#03060c" }}
          >
            <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: c.enabled ? color : "var(--muted)" }} />
            {c.enabled ? "ON" : "OFF"}
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[var(--muted)]">Waveform</span>
          <div role="group" aria-label="Waveform" className="grid grid-cols-5 gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] p-[3px]">
            {WAVE_SHAPES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={c.shape === s.id}
                title={s.label}
                onClick={() => set({ shape: s.id })}
                className={`flex h-10 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[6px] text-[10px] transition-colors ${c.shape === s.id ? "bg-[rgba(242,245,250,0.08)] text-[var(--fg)] shadow-[inset_0_0_0_1px_rgba(242,245,250,0.1)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
              >
                <ShapeIcon shape={s.id} />
                <span className="sr-only sm:not-sr-only">{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Slider label="Frequency" log min={F_MIN} max={F_MAX} value={c.frequency} onChange={(f) => set({ frequency: Number(f.toPrecision(3)) })} display={fmt(c.frequency, "Hz", 4)} />
          <FrequencyInput label="Frequency" value={c.frequency} onChange={(f) => set({ frequency: f })} />
        </div>
        <Slider label="Amplitude A (peak)" min={0} max={10} step={0.01} value={c.amplitude} onChange={(a) => set({ amplitude: Math.round(a * 100) / 100 })} display={fmt(c.amplitude, "V", 3)} />
        <Slider label="DC offset" min={-5} max={5} step={0.05} value={c.offset} onChange={(o) => set({ offset: Math.round(o * 100) / 100 })} display={fmt(c.offset, "V", 3)} />
        <Slider label="Phase" min={-180} max={180} step={1} value={c.phaseDeg} onChange={(v) => set({ phaseDeg: Math.round(v) })} display={`${c.phaseDeg}°`} />
        {c.shape === "pulse" ? (
          <Slider label="Duty cycle" min={1} max={99} step={1} value={Math.round(clampDuty(c.duty) * 100)} onChange={(d) => set({ duty: clampDuty(Math.round(d) / 100) })} display={`${Math.round(clampDuty(c.duty) * 100)} %`} />
        ) : c.shape === "square" ? (
          <p className="m-0 text-[12px] text-[var(--muted)]">Square is a 50 % pulse; pick Pulse to change the duty cycle.</p>
        ) : null}

        <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--border)] sm:grid-cols-3">
          {[
            ["Vpp = 2A", fmt(p.vpp, "V", 4)],
            ["Vrms (true)", fmt(p.vrms, "V", 4)],
            ["Vac rms", fmt(p.vacRms, "V", 4)],
            ["Vdc (mean)", fmt(p.vdc, "V", 4)],
            ["Period", fmt(p.period, "s", 4)],
            ["Crest factor", Number.isFinite(p.crest) ? p.crest.toFixed(3) : "—"],
          ].map(([k, v]) => (
            <div key={k} className="flex min-w-0 flex-col gap-[2px] bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)]">
              <dt className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{k}</dt>
              <dd className="m-0 truncate font-[family-name:var(--font-mono)] text-[14px] tabular-nums text-[var(--fg)]">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-[12px] leading-[1.5] text-[var(--muted)]">Settings values (theory). The scope measures its own record independently.</p>
      </div>
    </div>
  );
}

export const DEFAULT_CHANNELS: ReadonlyArray<GeneratorChannel> = [
  { shape: "sine", frequency: 1000, amplitude: 1, phaseDeg: 0, offset: 0, duty: 0.5, enabled: true },
  { shape: "square", frequency: 1000, amplitude: 0.5, phaseDeg: -90, offset: 0, duty: 0.5, enabled: true },
];

