"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Module from "./module";
import { GROUPS, HARDWARE, MOD, PINS, SOFTWARE, padCenter, pinByPad, type Group, type Kind, type Pin } from "./pins";

// Desktop figure: the module plus a gutter for the pad labels, in viewBox units (1 unit ≈ 1 px at full size).
const VW = 528;
const VH = 500;
const OX = 120;
const OY = 12;
const pct = (v: number, of: number) => `${(v / of) * 100}%`;

const SIDES: { side: Pin["side"]; title: string }[] = [
  { side: "left", title: "Left side · pads 1–14" },
  { side: "bottom", title: "Bottom · pads 15–24" },
  { side: "right", title: "Right side · pads 25–38, bottom to top" },
];

const KIND_LABEL: Record<Kind, string> = { hardware: "Hardware", software: "Software-configurable" };

function Swatch({ kind }: { kind: Kind }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2.5 shrink-0 rounded-[2px] ${
        kind === "hardware" ? "bg-[var(--accent)]" : "border border-dashed border-[#818cf8]"
      }`}
    />
  );
}

export default function Pinout() {
  const [group, setGroup] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);

  const g: Group | undefined = GROUPS.find((x) => x.id === group);
  const hl = useMemo(() => {
    const m: Record<number, Kind> = {};
    if (g) for (const pad of g.pads) m[pad] = g.kind;
    return m;
  }, [g]);

  const shown = hover ?? pinned;
  const pin = shown !== null ? pinByPad(shown) : null;

  const pick = (id: string) => {
    setPinned(null);
    setGroup((cur) => (cur === id ? null : id));
  };
  const togglePin = (pad: number) => setPinned((cur) => (cur === pad ? null : pad));

  const chip = (x: Group) => {
    const on = group === x.id;
    const base =
      "inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border px-4 text-[14px] font-medium leading-none motion-safe:transition-colors motion-safe:duration-200 md:min-h-9 md:px-3.5";
    const look =
      x.kind === "hardware"
        ? on
          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
          : "border-[var(--border)] text-[var(--fg)] hover:border-[var(--accent)]"
        : on
          ? "border-dashed border-[#818cf8] bg-[rgba(99,102,241,0.16)] text-[var(--fg)]"
          : "border-dashed border-[#2f3a58] text-[var(--fg)] hover:border-[#818cf8]";
    return (
      <li key={x.id}>
        <button type="button" aria-pressed={on} onClick={() => pick(x.id)} className={`${base} ${look}`}>
          {!on && <Swatch kind={x.kind} />}
          {x.label}
        </button>
      </li>
    );
  };

  const labelTone = (pad: number) => {
    if (shown === pad) return "bg-[rgba(242,245,250,0.1)] text-[var(--fg)]";
    if (hl[pad] === "hardware") return "bg-[rgba(34,211,238,0.1)] text-[var(--accent)]";
    if (hl[pad] === "software") return "outline outline-1 outline-dashed outline-[#818cf8] -outline-offset-1 text-[#c7d2fe]";
    return "text-[var(--muted)] hover:text-[var(--fg)]";
  };

  const pinHandlers = (pad: number) => ({
    onMouseEnter: () => setHover(pad),
    onMouseLeave: () => setHover(null),
    onFocus: () => setHover(pad),
    onBlur: () => setHover(null),
    onClick: () => togglePin(pad),
  });

  return (
    <div className="panel flex flex-col gap-[var(--space-6)] p-[var(--space-4)] sm:p-[var(--space-5)] md:p-[var(--space-6)]">
      {/* Filters */}
      <div className="flex flex-col gap-[var(--space-4)]">
        <div className="flex flex-col gap-[var(--space-2)]" role="group" aria-labelledby="esp32-hw">
          <p id="esp32-hw" className="label-muted flex items-center gap-2 uppercase">
            <Swatch kind="hardware" /> Hardware · fixed in silicon
          </p>
          <ul className="flex flex-wrap gap-[var(--space-2)]">{HARDWARE.map(chip)}</ul>
        </div>
        <div className="h-px bg-[var(--border)]" aria-hidden="true" />
        <div className="flex flex-col gap-[var(--space-2)]" role="group" aria-labelledby="esp32-sw">
          <p id="esp32-sw" className="label-muted flex items-center gap-2 uppercase">
            <Swatch kind="software" /> Software-configurable · GPIO matrix
          </p>
          <ul className="flex flex-wrap gap-[var(--space-2)]">{SOFTWARE.map(chip)}</ul>
        </div>
        <p className="text-[14px] leading-relaxed text-[var(--muted)]">
          Hardware functions are fixed in silicon. Software-configurable ones are defaults you can remap through the GPIO
          matrix.
        </p>
      </div>

      {/* Module, labelled (tablet and up) */}
      <div className="hidden justify-center md:flex">
        <div className="relative w-full max-w-[528px]" style={{ aspectRatio: `${VW} / ${VH}` }}>
          <Module
            viewBox={`0 0 ${VW} ${VH}`}
            x={OX}
            y={OY}
            hl={hl}
            active={shown}
            leaders
            className="absolute inset-0 size-full"
          />
          <ul aria-label="Module pads">
            {PINS.map((p) => {
              const { x, y } = padCenter(p);
              const style: CSSProperties =
                p.side === "left"
                  ? { right: pct(VW - (OX - 28), VW), top: pct(OY + y, VH), transform: "translateY(-50%)" }
                  : p.side === "right"
                    ? { left: pct(OX + MOD.w + 28, VW), top: pct(OY + y, VH), transform: "translateY(-50%)" }
                    : { left: pct(OX + x, VW), top: pct(OY + MOD.h + 28, VH), transform: "translateX(-50%)", writingMode: "vertical-rl" };
              return (
                <li key={p.pad} className="absolute" style={style}>
                  <button
                    type="button"
                    aria-pressed={pinned === p.pad}
                    aria-label={`${p.name}, pin ${p.pad}${p.gpio !== null && p.name !== `IO${p.gpio}` ? `, GPIO${p.gpio}` : ""}`}
                    {...pinHandlers(p.pad)}
                    className={`whitespace-nowrap rounded-[var(--radius-xs)] font-[family-name:var(--font-mono)] text-[12px] leading-none tracking-[0.02em] motion-safe:transition-colors motion-safe:duration-200 ${
                      p.side === "bottom" ? "px-[2px] py-[5px]" : "px-[5px] py-[3px]"
                    } ${labelTone(p.pad)}`}
                  >
                    {p.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Module, unlabelled (phones) */}
      <div className="flex justify-center md:hidden">
        <Module viewBox={`-10 -8 ${MOD.w + 20} ${MOD.h + 16}`} hl={hl} active={shown} className="h-auto w-full max-w-[300px]" />
      </div>

      {/* Detail card */}
      <div
        aria-live="polite"
        className="min-h-[168px] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-[var(--space-5)]"
      >
        {pin ? <PinCard pin={pin} /> : g ? <GroupCard g={g} /> : <Hint />}
      </div>

      {/* Pin list (phones) */}
      <div className="flex flex-col gap-[var(--space-4)] md:hidden">
        <h3 className="text-[18px]">Pins</h3>
        {SIDES.map(({ side, title }) => (
          <div key={side} className="flex flex-col gap-[var(--space-2)]">
            <p className="label-muted">{title}</p>
            <ul className="grid grid-cols-1 gap-[var(--space-2)] min-[360px]:grid-cols-2">
              {PINS.filter((p) => p.side === side).map((p) => {
                const kind = hl[p.pad];
                const tone =
                  pinned === p.pad
                    ? "border-[var(--fg)] text-[var(--fg)]"
                    : kind === "hardware"
                      ? "border-[var(--accent)] bg-[rgba(34,211,238,0.08)] text-[var(--accent)]"
                      : kind === "software"
                        ? "border-dashed border-[#818cf8] bg-[rgba(99,102,241,0.1)] text-[#c7d2fe]"
                        : "border-[var(--border)] text-[var(--fg)]";
                return (
                  <li key={p.pad}>
                    <button
                      type="button"
                      aria-pressed={pinned === p.pad}
                      onClick={() => togglePin(p.pad)}
                      className={`flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-sm)] border px-3 text-left font-[family-name:var(--font-mono)] text-[13px] ${tone}`}
                    >
                      <span className="w-5 shrink-0 text-[var(--muted)]">{p.pad}</span>
                      <span className="min-w-0 truncate">{p.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function Tag({ kind }: { kind: Kind }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-[var(--radius-pill)] border px-2.5 py-1 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.04em] ${
        kind === "hardware" ? "border-[rgba(34,211,238,0.4)] text-[var(--accent)]" : "border-dashed border-[#818cf8] text-[#c7d2fe]"
      }`}
    >
      <Swatch kind={kind} />
      {KIND_LABEL[kind]}
    </span>
  );
}

function Hint() {
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <p className="label">Explorer</p>
      <p className="text-[var(--fg)]">Pick a function to light up its pins.</p>
      <p className="text-[14px]">Hover or focus a pad label, or tap a pin in the list, for its number, name and every function it carries.</p>
    </div>
  );
}

function GroupCard({ g }: { g: Group }) {
  return (
    <div className="flex flex-col gap-[var(--space-3)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
        <h3>{g.label}</h3>
        <Tag kind={g.kind} />
      </div>
      <ul className="flex flex-wrap gap-[6px]" aria-label={`${g.label} pins`}>
        {g.pads.map((pad) => {
          const p = pinByPad(pad);
          const role = g.roles?.[pad];
          const name = p.gpio !== null ? `GPIO${p.gpio}` : p.name;
          return (
            <li
              key={pad}
              className="rounded-[var(--radius-xs)] border border-[var(--border)] px-2 py-1 font-[family-name:var(--font-mono)] text-[12px] text-[var(--fg)]"
            >
              {role && role !== name ? <span className="text-[var(--muted)]">{role} </span> : null}
              {name}
              <span className="text-[var(--muted)]"> · {pad}</span>
            </li>
          );
        })}
      </ul>
      <p>{g.note}</p>
    </div>
  );
}

function PinCard({ pin }: { pin: Pin }) {
  const groups = GROUPS.filter((x) => x.pads.includes(pin.pad));
  return (
    <div className="flex flex-col gap-[var(--space-3)]">
      <div className="flex flex-wrap items-baseline justify-between gap-[var(--space-2)]">
        <h3>
          {pin.name}
          {pin.gpio !== null && pin.name !== `IO${pin.gpio}` && <span className="text-[var(--muted)]"> · GPIO{pin.gpio}</span>}
        </h3>
        <span className="label-muted">Pin {pin.pad} of 38</span>
      </div>
      <ul className="flex flex-col gap-1 font-[family-name:var(--font-mono)] text-[13px] text-[var(--fg)]">
        {pin.fns.map((f) => (
          <li key={f} className="flex gap-2">
            <span aria-hidden="true" className="text-[var(--muted)]">
              —
            </span>
            {f}
          </li>
        ))}
      </ul>
      {groups.length > 0 && (
        <ul className="flex flex-wrap gap-[6px]" aria-label="Groups">
          {groups.map((x) => (
            <li
              key={x.id}
              className={`rounded-[var(--radius-xs)] border px-2 py-1 font-[family-name:var(--font-mono)] text-[12px] ${
                x.kind === "hardware" ? "border-[rgba(34,211,238,0.4)] text-[var(--accent)]" : "border-dashed border-[#818cf8] text-[#c7d2fe]"
              }`}
            >
              {x.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
