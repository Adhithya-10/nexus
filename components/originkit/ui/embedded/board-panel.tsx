"use client";

// The virtual board: the example's LEDs (brightness = measured duty), push buttons (pin to GND, press and hold),
// potentiometers (ADC channel voltage) and the live state of every Uno pin. Plus the board's pinout reference.
// Nothing here animates by itself: an LED is lit only because the emulated pin is high.

import { useState, type KeyboardEvent, type PointerEvent } from "react";

import { getComponent } from "@/lib/nexus/components";
import type { PinSnapshot, VirtualPart } from "@/lib/nexus/embedded/avr-runtime";
import PinoutView from "@/components/originkit/ui/parts/pinout-view";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";
import { PanelTitle } from "./panels";
import type { Embedded } from "./use-embedded";

const mono = "font-[family-name:var(--font-mono)]";
const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

function Led({ part, state, reduced }: { part: Extract<VirtualPart, { kind: "led" }>; state: { on: boolean; duty: number } | undefined; reduced: boolean }) {
  const duty = state?.duty ?? 0;
  const colour = part.colour ?? "#22d3ee";
  const lit = duty > 0.001;
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-3 py-2.5">
      <span
        aria-hidden="true"
        className="relative grid size-6 shrink-0 place-items-center rounded-full border"
        style={{
          borderColor: lit ? colour : "#2a3550",
          background: lit ? colour : "#0b1120",
          opacity: lit ? 0.25 + 0.75 * duty : 1,
          boxShadow: lit && !reduced ? `0 0 ${6 + 18 * duty}px ${colour}` : "none",
        }}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] text-[var(--fg)]">{part.label}</span>
        <span className={`${mono} text-[11px] text-[var(--muted)]`}>{part.pin}</span>
      </span>
      <span className={`${mono} text-right text-[12px] tabular-nums ${lit ? "text-[var(--fg)]" : "text-[var(--muted)]"}`} aria-live="off">
        {state ? (duty > 0.001 && duty < 0.999 ? `${pct(duty)} duty` : state.on ? "ON" : "OFF") : "—"}
      </span>
      <span className="sr-only">{state ? `${part.label} is ${duty > 0.001 && duty < 0.999 ? `dimmed at ${pct(duty)} duty` : state.on ? "on" : "off"}` : ""}</span>
    </div>
  );
}

function Button({ part, onPress, disabled }: { part: Extract<VirtualPart, { kind: "button" }>; onPress: (v: boolean) => void; disabled: boolean }) {
  const down = (ev: PointerEvent<HTMLButtonElement>) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    onPress(true);
  };
  const key = (ev: KeyboardEvent<HTMLButtonElement>, v: boolean) => {
    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      if (ev.repeat) return;
      onPress(v);
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-3 py-2.5">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={part.pressed}
        aria-label={`${part.label} on ${part.pin}: hold to press`}
        onPointerDown={down}
        onPointerUp={() => onPress(false)}
        onPointerCancel={() => onPress(false)}
        onKeyDown={(ev) => key(ev, true)}
        onKeyUp={(ev) => key(ev, false)}
        onBlur={() => part.pressed && onPress(false)}
        className={`grid size-11 shrink-0 cursor-pointer touch-none select-none place-items-center rounded-full border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
          part.pressed ? "border-[var(--accent)] bg-[rgba(34,211,238,0.18)]" : "border-[#2a3550] bg-[#0b1120] hover:border-[#3a4766]"
        }`}
      >
        <span aria-hidden="true" className={`size-5 rounded-full ${part.pressed ? "bg-[var(--accent)]/70" : "bg-[#1a2335]"}`} />
      </button>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] text-[var(--fg)]">{part.label}</span>
        <span className={`${mono} text-[11px] text-[var(--muted)]`}>{part.pin} → GND when pressed</span>
      </span>
      <span className={`${mono} text-[12px] ${part.pressed ? "text-[var(--accent)]" : "text-[var(--muted)]"}`}>{part.pressed ? "PRESSED" : "released"}</span>
    </div>
  );
}

function Pot({ part, onVolts, adc, disabled }: { part: Extract<VirtualPart, { kind: "pot" }>; onVolts: (v: number) => void; adc: number | null; disabled: boolean }) {
  const id = `nx-pot-${part.id}`;
  return (
    <div className="flex flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] text-[var(--fg)]">
          {part.label} <span className={`${mono} text-[11px] text-[var(--muted)]`}>wiper → {part.pin}</span>
        </label>
        <span className={`${mono} text-[13px] tabular-nums text-[var(--gold)]`}>{part.volts.toFixed(2)} V</span>
      </div>
      <input id={id} type="range" min={0} max={5} step={0.01} value={part.volts} disabled={disabled} onChange={(ev) => onVolts(Number(ev.target.value))} className="nx-range" aria-valuetext={`${part.volts.toFixed(2)} volts`} />
      <div className={`flex justify-between ${mono} text-[11px] text-[var(--muted)]`}>
        <span>ADC register {adc ?? "—"}</span>
        <span title="Ideal 10-bit code for this voltage with the 5 V AVcc reference">ideal ⌊V·1024/5⌋ = {Math.min(1023, Math.floor((part.volts / 5) * 1024))}</span>
      </div>
    </div>
  );
}

function pinText(p: PinSnapshot): { text: string; tone: string; title: string } {
  const freq = p.frequency ? ` · ${p.frequency >= 1000 ? `${(p.frequency / 1000).toFixed(3)} kHz` : `${p.frequency.toFixed(2)} Hz`}` : "";
  if (p.mode === "output") {
    if (p.duty !== null && p.rises >= 2 && p.duty > 0.001 && p.duty < 0.999)
      return { text: `${p.timerDriven ? "PWM" : "SQ"} ${(p.duty * 100).toFixed(1)}%`, tone: "text-[var(--gold)] border-[var(--gold)]/40", title: `Output, ${p.timerDriven ? "timer-driven PWM" : "toggling"}: high ${pct(p.duty)} of the last window${freq}` };
    return p.level ? { text: "OUT 1", tone: "text-[var(--accent)] border-[var(--accent)]/50 bg-[rgba(34,211,238,0.1)]", title: "Output, driven HIGH (5 V)" } : { text: "OUT 0", tone: "text-[var(--fg)]/70 border-[var(--border)]", title: "Output, driven LOW (0 V)" };
  }
  if (p.drive === "floating") return { text: "IN ~", tone: "text-[var(--muted)] border-dashed border-[var(--border)]", title: "Input with nothing connected and no pull-up: floating (reads 0 here, random on hardware)" };
  const src = p.drive === "pull-up" ? "pull-up" : p.drive === "button" ? "button" : p.drive === "analog" ? "analog source" : "";
  return { text: `IN ${p.level}`, tone: `${p.level ? "text-[#a5a8ff]" : "text-[var(--fg)]/70"} border-[#6366f1]/40`, title: `Input reading ${p.level ? "HIGH" : "LOW"}${src ? ` (${src})` : ""}${p.mode === "input-pullup" ? ", internal pull-up on" : ""}` };
}

function PinGrid({ pins, onPin, active }: { pins: ReadonlyArray<PinSnapshot>; onPin: (id: string) => void; active: string | null }) {
  const group = (label: string, list: ReadonlyArray<PinSnapshot>) => (
    <div className="flex flex-col gap-1.5">
      <span className={`${mono} text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]`}>{label}</span>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-1 p-0">
        {list.map((p) => {
          const t = pinText(p);
          return (
            <li key={p.name}>
              <button
                type="button"
                onClick={() => onPin(p.name)}
                title={`${p.name} (P${p.port}${p.bit}): ${t.title}`}
                aria-pressed={active === p.name}
                className={`flex w-full cursor-pointer flex-col items-start rounded-[6px] border px-1.5 py-1 text-left ${t.tone} aria-pressed:outline aria-pressed:outline-1 aria-pressed:outline-[var(--fg)]/60`}
              >
                <span className={`${mono} text-[11px] text-[var(--fg)]`}>{p.name}</span>
                <span className={`${mono} text-[10.5px] tabular-nums`}>{t.text}</span>
                <span className="sr-only">{`, port ${p.port} bit ${p.bit}: ${t.title}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      {group("Digital", pins.filter((p) => p.name.startsWith("D")))}
      {group("Analog", pins.filter((p) => p.name.startsWith("A")))}
    </div>
  );
}

export function BoardPanel({ e, activePin, setActivePin }: { e: Embedded; activePin: string | null; setActivePin: (id: string | null) => void }) {
  const reduced = useReducedMotion();
  const snap = e.snap;
  const disabled = !snap;
  const state = e.runState === "running" ? (e.hidden ? "Paused: tab hidden" : "Running") : e.runState === "paused" ? "Paused" : snap ? "Reset state" : "Not loaded";
  return (
    <div className="flex flex-col">
      <PanelTitle aside={<span className={`${mono} text-[10.5px] uppercase tracking-[0.1em] ${e.runState === "running" && !e.hidden ? "text-[var(--accent)]" : "text-[var(--muted)]"}`}>{state}</span>}>Virtual board</PanelTitle>
      <div className="flex flex-col gap-3 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[14px] text-[var(--fg)]">{e.boardInfo.name}</span>
          <span className={`${mono} text-[11px] text-[var(--muted)]`}>{e.boardInfo.mcu}</span>
        </div>
        {!e.boardInfo.runtime ? (
          <p className="m-0 rounded-[var(--radius-sm)] border border-[var(--gold)]/35 bg-[rgba(212,166,74,0.06)] px-3 py-2.5 text-[12.5px] leading-[1.55] text-[var(--gold)]">
            {e.boardInfo.note} Edit the source here and flash it with the vendor toolchain; the pinout reference is under Pinout.
          </p>
        ) : (
          <>
            {!snap && (
              <p className="m-0 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2.5 text-[12.5px] leading-[1.55] text-[var(--muted)]">
                {e.parsed && !e.parsed.ok ? "The firmware file is invalid; see Diagnostics." : "No firmware loaded. Load an example, import a .hex, or assemble an .asm file."}
              </p>
            )}
            {snap && e.runState === "stopped" && snap.cpu.cycles === 0 && (
              <p className="m-0 text-[12px] leading-[1.5] text-[var(--muted)]">At reset every pin is an input. Press Run to execute the firmware.</p>
            )}
            <div className="flex flex-col gap-2">
              {e.parts.map((p) =>
                p.kind === "led" ? (
                  <Led key={p.id} part={p} state={snap?.leds[p.id]} reduced={reduced} />
                ) : p.kind === "button" ? (
                  <Button key={p.id} part={p} disabled={disabled} onPress={(v) => e.setButton(p.id, v)} />
                ) : (
                  <Pot key={p.id} part={p} disabled={disabled} adc={snap ? snap.adc : null} onVolts={(v) => e.setPot(p.id, v)} />
                ),
              )}
            </div>
            {snap && <PinGrid pins={snap.pins} active={activePin} onPin={(id) => setActivePin(activePin === id ? null : id)} />}
            {snap && (
              <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">
                Duty and frequency are measured from pin edges over whole periods of the last 20 ms of emulated time. Select a pin to find it on the pinout.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function PinoutPanel({ e, activePin, setActivePin }: { e: Embedded; activePin: string | null; setActivePin: (id: string | null) => void }) {
  const def = getComponent(e.boardInfo.componentId);
  const [hover, setHover] = useState<string | null>(null);
  if (!def) return null;
  const shown = hover ?? activePin;
  const term = shown ? def.terminals.find((t) => t.id === shown) : undefined;
  return (
    <div className="flex flex-col gap-3 p-3">
      <PinoutView def={def} active={shown} onActive={setHover} onPin={(id) => setActivePin(activePin === id ? null : id)} pinned={activePin} className="mx-auto w-full max-w-[760px]" />
      <div className="min-h-[52px] rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-3 py-2 text-[12.5px] leading-[1.5]" aria-live="polite">
        {term ? (
          <>
            <span className={`${mono} text-[var(--accent)]`}>{term.name}</span>
            {term.functions?.length ? <span className="text-[var(--fg)]/90"> · {term.functions.join(" · ")}</span> : null}
            {term.description && <span className="block text-[var(--muted)]">{term.description}</span>}
          </>
        ) : (
          <span className="text-[var(--muted)]">Hover, focus or select a pin to see its functions. Data from the Component Explorer ({def.name}).</span>
        )}
      </div>
    </div>
  );
}
