"use client";

// Interactive pinout drawings generated from a part's terminals and package layout (lib/nexus/components): DIP,
// TO-92, axial/radial two-terminal parts, development-board headers, module headers, the relay's pin side and the
// servo's lead. Every pin is focusable; hover or focus reports it (onActive) and Enter/click pins it (onPin).
// Boards are drawn to scale in millimetres; modules and discretes are drawn schematically (not to scale).

import { createContext, useContext, type KeyboardEvent, type ReactNode } from "react";

import type { ComponentDefinition, Terminal, TerminalKind } from "@/lib/nexus/models";
import { layoutOf, type PackageLayout } from "@/lib/nexus/components";

export type PinTone = "signal" | "power" | "ground" | "analog" | "passive" | "nc" | "danger";

export function pinTone(t: Terminal): PinTone {
  if (/do not use/i.test(t.description ?? "")) return "danger";
  const map: Record<TerminalKind, PinTone> = {
    passive: "passive",
    power: "power",
    ground: "ground",
    input: "signal",
    output: "signal",
    bidirectional: "signal",
    analog: "analog",
    "no-connect": "nc",
  };
  return map[t.kind];
}

export const TONE_COLOUR: Record<PinTone, string> = {
  signal: "#22d3ee",
  power: "#f5c451",
  ground: "#9aa4b6",
  analog: "#a5a8ff",
  passive: "#d4a64a",
  nc: "#3b4660",
  danger: "#e0565b",
};

export const TONE_LABEL: Record<PinTone, string> = {
  signal: "Digital I/O",
  power: "Power",
  ground: "Ground",
  analog: "Analog",
  passive: "Lead / contact",
  nc: "Not connected",
  danger: "Reserved (do not use)",
};

type Props = {
  def: ComponentDefinition;
  /** The highlighted terminal id (hovered, focused or pinned). */
  active: string | null;
  onActive: (id: string | null) => void;
  /** Click / Enter / Space on a pin. */
  onPin?: (id: string) => void;
  /** The pinned terminal (click / Enter), if the host tracks it: on phones its callout opens under it. */
  pinned?: string | null;
  className?: string;
};

const MONO = "var(--font-mono)";

type Ctx = { def: ComponentDefinition; active: string | null; onActive: (id: string | null) => void; onPin?: (id: string) => void; pinned?: string | null };
const PinCtx = createContext<Ctx | null>(null);

/** One interactive pin: its pad plus its label, as a single focusable group. Stable at module level so focus survives re-renders. */
function Pin({ id, children }: { id: string; children: (on: boolean, colour: string) => ReactNode }) {
  const ctx = useContext(PinCtx);
  const t = ctx?.def.terminals.find((x) => x.id === id);
  if (!ctx || !t) return null;
  const on = ctx.active === id;
  const colour = TONE_COLOUR[pinTone(t)];
  const label = `${t.pin !== undefined ? `Pin ${t.pin}, ` : ""}${t.name}${t.functions?.length ? `: ${t.functions.slice(0, 3).join(", ")}` : ""}`;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={on}
      data-pin={id}
      className="nx-pin cursor-pointer outline-none"
      onMouseEnter={() => ctx.onActive(id)}
      onMouseLeave={() => ctx.onActive(null)}
      onFocus={() => ctx.onActive(id)}
      onBlur={() => ctx.onActive(null)}
      onClick={() => ctx.onPin?.(id)}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          ctx.onPin?.(id);
        }
      }}
    >
      {children(on, colour)}
    </g>
  );
}

export default function PinoutView({ def, active, onActive, onPin, pinned, className }: Props) {
  const layout = layoutOf(def.id);
  if (!layout) return null;
  return (
    <PinCtx.Provider value={{ def, active, onActive, onPin, pinned }}>
      <div className={className}>
        <style>{`.nx-pin:focus-visible .nx-pad{stroke:#fff;stroke-width:2.5}.nx-pin .nx-pad{transition:fill var(--dur-fast) var(--ease-std),stroke var(--dur-fast) var(--ease-std)}`}</style>
        {render(layout, def, active)}
      </div>
    </PinCtx.Provider>
  );
}

function svgProps(w: number, h: number, label: string) {
  return {
    viewBox: `0 0 ${w} ${h}`,
    width: "100%",
    role: "group" as const,
    "aria-label": label,
    className: "block h-auto w-full select-none",
    style: { fontFamily: MONO },
  };
}

const padFill = (on: boolean, colour: string) => (on ? colour : "rgba(3,6,12,0.9)");

function render(layout: PackageLayout, def: ComponentDefinition, active: string | null): ReactNode {
  switch (layout.kind) {
    case "dip":
      return <Dip layout={layout} def={def} />;
    case "to92":
      return <To92 layout={layout} def={def} />;
    case "two-terminal":
      return <TwoTerminal layout={layout} def={def} />;
    case "board":
      // Phones get the headers as tappable strips in physical order (the to-scale drawing would put 38–40 pins in
      // ~300 px: 5–7 px labels, 14 px targets); from the md breakpoint up the drawing is unchanged.
      return (
        <>
          <div className="hidden md:block">
            <Board layout={layout} def={def} active={active} />
          </div>
          <div className="md:hidden">
            <BoardStrips layout={layout} def={def} />
          </div>
        </>
      );
    case "module":
      return <Module layout={layout} def={def} />;
    case "relay":
      return <Relay layout={layout} def={def} />;
    case "wires":
      return <Wires layout={layout} def={def} />;
  }
}

const nameOf = (def: ComponentDefinition, id: string) => def.terminals.find((t) => t.id === id)?.name ?? id;

// ---------- DIP ----------

function Dip({ layout, def }: { layout: Extract<PackageLayout, { kind: "dip" }>; def: ComponentDefinition }) {
  const half = layout.pins / 2;
  const pitch = 44;
  const bodyW = 140;
  const bodyH = half * pitch + 24;
  const W = 430;
  const x0 = (W - bodyW) / 2;
  const y0 = 40;
  const H = y0 + bodyH + 50;
  const pinY = (i: number) => y0 + 12 + pitch / 2 + i * pitch;
  return (
    <svg {...svgProps(W, H, `${layout.label} pinout, top view`)}>
      <rect x={x0} y={y0} width={bodyW} height={bodyH} rx="6" fill="#0a0e17" stroke="#2a3550" strokeWidth="1.5" />
      <path d={`M${W / 2 - 16} ${y0}a16 16 0 0 0 32 0`} fill="#05080f" stroke="#2a3550" strokeWidth="1.5" />
      <circle cx={x0 + 44} cy={y0 + 26} r="5" fill="none" stroke="#3b4660" strokeWidth="1.5" />
      <text x={W / 2} y={y0 + bodyH / 2} textAnchor="middle" fontSize="15" fill="#c7cfdc" transform={`rotate(-90 ${W / 2} ${y0 + bodyH / 2})`}>
        {def.name.match(/\(([^)]+)\)/)?.[1] ?? def.name}
      </text>
      {Array.from({ length: layout.pins }, (_, k) => {
        const n = k + 1;
        const left = n <= half;
        const i = left ? k : layout.pins - n;
        const y = pinY(i);
        const px = left ? x0 - 26 : x0 + bodyW;
        return (
          <Pin key={n} id={String(n)}>
            {(on, colour) => (
              <>
                <rect x={left ? x0 - 140 : x0 + bodyW} y={y - pitch / 2 + 2} width={140} height={pitch - 4} fill="transparent" />
                <rect className="nx-pad" x={px} y={y - 8} width="26" height="16" rx="2" fill={padFill(on, colour)} stroke={colour} strokeWidth="1.5" />
                <text x={left ? x0 + 12 : x0 + bodyW - 12} y={y + 5} textAnchor={left ? "start" : "end"} fontSize="14" fill="#9aa4b6">
                  {n}
                </text>
                <text x={left ? x0 - 34 : x0 + bodyW + 34} y={y + 6} textAnchor={left ? "end" : "start"} fontSize="17" fill={on ? "#f2f5fa" : "#c7cfdc"} fontWeight={on ? 600 : 400}>
                  {nameOf(def, String(n))}
                </text>
              </>
            )}
          </Pin>
        );
      })}
      <text x={W / 2} y={H - 16} textAnchor="middle" fontSize="14" fill="#9aa4b6">
        {layout.label} · top view · notch up
      </text>
    </svg>
  );
}

// ---------- TO-92 ----------

function To92({ layout, def }: { layout: Extract<PackageLayout, { kind: "to92" }>; def: ComponentDefinition }) {
  const W = 420;
  const H = 330;
  const cx = W / 2;
  const short = def.name.match(/\(([^)]+)\)/)?.[1] ?? def.name;
  return (
    <svg {...svgProps(W, H, `${layout.label} pinout, flat face toward you`)}>
      <path d={`M${cx - 70} 150V70q0-40 70-40t70 40v80z`} fill="#0a0e17" stroke="#2a3550" strokeWidth="1.5" />
      <text x={cx} y="98" textAnchor="middle" fontSize="15" fill="#c7cfdc">
        {short}
      </text>
      <text x={cx} y="122" textAnchor="middle" fontSize="11" fill="#9aa4b6">
        flat face
      </text>
      {layout.pins.map((id, i) => {
        const x = cx - 50 + i * 50;
        const t = def.terminals.find((p) => p.id === id);
        return (
          <Pin key={id} id={id}>
            {(on, colour) => (
              <>
                <rect x={x - 22} y="150" width="44" height="160" fill="transparent" />
                <path d={`M${x} 150v95`} stroke={on ? colour : "#8b95a8"} strokeWidth={on ? 5 : 4} strokeLinecap="round" />
                <circle className="nx-pad" cx={x} cy="252" r="10" fill={padFill(on, colour)} stroke={colour} strokeWidth="1.5" />
                <text x={x} y="285" textAnchor="middle" fontSize="15" fill={on ? "#f2f5fa" : "#c7cfdc"} fontWeight={on ? 600 : 400}>
                  {t?.name.match(/\(([A-Z])\)/)?.[1] ?? t?.name}
                </text>
                <text x={x} y="304" textAnchor="middle" fontSize="11" fill="#9aa4b6">
                  {t?.pin}
                </text>
              </>
            )}
          </Pin>
        );
      })}
    </svg>
  );
}

// ---------- Two-terminal discretes ----------

function TwoTerminal({ layout, def }: { layout: Extract<PackageLayout, { kind: "two-terminal" }>; def: ComponentDefinition }) {
  const W = 480;
  const H = 260;
  const [a, b] = layout.pins;
  const radial = layout.style === "capacitor" || layout.style === "led";
  if (radial) {
    const cx = W / 2;
    const isLed = layout.style === "led";
    return (
      <svg {...svgProps(W, H, `${layout.label}, leads down`)}>
        {isLed ? (
          <>
            <path d={`M${cx - 42} 120V62a42 42 0 0 1 84 0v58z`} fill="rgba(242,121,95,0.12)" stroke="#f2795f" strokeWidth="1.5" />
            <path d={`M${cx - 50} 120h100v12h-100z`} fill="rgba(242,121,95,0.16)" stroke="#f2795f" strokeWidth="1.5" />
            <path d={`M${cx + 42} 120v12`} stroke="#05080f" strokeWidth="6" />
            <text x={cx + 60} y="128" fontSize="11" fill="#9aa4b6">flat = cathode</text>
          </>
        ) : (
          <>
            <rect x={cx - 44} y="26" width="88" height="106" rx="10" fill="#141c2e" stroke="#2a3550" strokeWidth="1.5" />
            <rect x={cx + 18} y="26" width="18" height="106" fill="#3b4660" />
            <text x={cx + 27} y="58" textAnchor="middle" fontSize="16" fill="#c7cfdc">−</text>
            <text x={cx - 12} y="86" textAnchor="middle" fontSize="12" fill="#9aa4b6">µF</text>
            <text x={cx + 58} y="64" fontSize="11" fill="#9aa4b6">stripe = −</text>
            <text x={cx + 58} y="80" fontSize="11" fill="#9aa4b6">(electrolytic)</text>
          </>
        )}
        {[a, b].map((id, i) => {
          const x = cx - 22 + i * 44;
          const len = i === 0 ? 92 : 72;
          return (
            <Pin key={id} id={id}>
              {(on, colour) => (
                <>
                  <rect x={x - 20} y="132" width="40" height="125" fill="transparent" />
                  <path d={`M${x} 132v${len}`} stroke={on ? colour : "#8b95a8"} strokeWidth={on ? 5 : 3.5} strokeLinecap="round" />
                  <circle className="nx-pad" cx={x} cy={132 + len} r="8" fill={padFill(on, colour)} stroke={colour} strokeWidth="1.5" />
                  <text x={x + (i === 0 ? -16 : 16)} y={132 + len + 5} textAnchor={i === 0 ? "end" : "start"} fontSize="14" fill={on ? "#f2f5fa" : "#c7cfdc"}>
                    {nameOf(def, id)}
                  </text>
                </>
              )}
            </Pin>
          );
        })}
      </svg>
    );
  }
  const cy = 100;
  const body = (() => {
    if (layout.style === "resistor")
      return (
        <>
          <rect x="160" y={cy - 22} width="160" height="44" rx="18" fill="#cdb48a" stroke="#8a7350" strokeWidth="1.5" />
          {/* 330 Ω ±5 %: orange, orange, brown, gold */}
          {["#e07b2a", "#e07b2a", "#7a4a2a"].map((c, i) => (
            <rect key={i} x={188 + i * 22} y={cy - 22} width="10" height="44" fill={c} />
          ))}
          <rect x="282" y={cy - 22} width="10" height="44" fill="#d4a64a" />
          <text x="240" y={cy + 48} textAnchor="middle" fontSize="11" fill="#9aa4b6">e.g. 330 Ω ±5 % · orange orange brown gold</text>
        </>
      );
    if (layout.style === "inductor")
      return (
        <>
          <rect x="170" y={cy - 26} width="140" height="52" rx="10" fill="#141c2e" stroke="#2a3550" strokeWidth="1.5" />
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} d={`M${184 + i * 14} ${cy - 24}q8 24 0 48`} stroke="#d4a64a" strokeWidth="2" fill="none" />
          ))}
        </>
      );
    return (
      <>
        <rect x="180" y={cy - 18} width="120" height="36" rx="4" fill="#141418" stroke="#2a3550" strokeWidth="1.5" />
        <rect x="276" y={cy - 18} width="12" height="36" fill="#c7cfdc" />
        <text x="236" y={cy + 5} textAnchor="middle" fontSize="12" fill="#9aa4b6">{def.id === "zener-diode" ? "4733A" : "4007"}</text>
        <text x="282" y={cy + 44} textAnchor="middle" fontSize="11" fill="#9aa4b6">band = cathode</text>
      </>
    );
  })();
  return (
    <svg {...svgProps(W, H, `${layout.label}`)}>
      {body}
      {[a, b].map((id, i) => {
        const x1 = i === 0 ? 40 : 440;
        const x2 = i === 0 ? (layout.style === "resistor" ? 160 : layout.style === "inductor" ? 170 : 180) : layout.style === "resistor" ? 320 : layout.style === "inductor" ? 310 : 300;
        return (
          <Pin key={id} id={id}>
            {(on, colour) => (
              <>
                <rect x={Math.min(x1, x2) - 20} y={cy - 30} width={Math.abs(x2 - x1) + 20} height="100" fill="transparent" />
                <path d={`M${x1} ${cy}H${x2}`} stroke={on ? colour : "#8b95a8"} strokeWidth={on ? 5 : 3.5} strokeLinecap="round" />
                <circle className="nx-pad" cx={x1} cy={cy} r="9" fill={padFill(on, colour)} stroke={colour} strokeWidth="1.5" />
                <text x={x1} y={cy + 40} textAnchor="middle" fontSize="14" fill={on ? "#f2f5fa" : "#c7cfdc"}>
                  {nameOf(def, id)}
                </text>
              </>
            )}
          </Pin>
        );
      })}
      <text x={W / 2} y={H - 18} textAnchor="middle" fontSize="12" fill="#9aa4b6">
        {layout.label} · not to scale
      </text>
    </svg>
  );
}

// ---------- Boards ----------

function Board({ layout, def, active }: { layout: Extract<PackageLayout, { kind: "board" }>; def: ComponentDefinition; active: string | null }) {
  const S = layout.width > 40 ? 12 : 14; // units per mm
  const sideLabels = layout.headers.some((h) => h.labelSide === "outside-left" && h.x < 5);
  const topLabels = layout.headers.some((h) => h.labelSide === "outside-top");
  const mx = sideLabels ? 150 : 90;
  const my = topLabels ? 90 : 40;
  const W = layout.width * S + mx * 2;
  const H = layout.height * S + my * 2 + 20;
  const X = (mm: number) => mx + mm * S;
  const Y = (mm: number) => my + mm * S;
  const step = (d: string) => (d === "right" ? [1, 0] : d === "left" ? [-1, 0] : d === "down" ? [0, 1] : [0, -1]);
  const pitch = 2.54;
  const short = (t?: Terminal) => (t ? t.name.replace(/^ICSP /, "").replace(/ \(GPIO\d+\)$/, "") : "");
  return (
    <svg {...svgProps(W, H, `${layout.label}`)}>
      <rect x={X(0)} y={Y(0)} width={layout.width * S} height={layout.height * S} rx="18" fill="#0b1424" stroke="#26324a" strokeWidth="2" />
      {(layout.features ?? []).map((f) => (
        <g key={f.label}>
          <rect
            x={X(f.x)}
            y={Y(f.y)}
            width={f.w * S}
            height={f.h * S}
            rx={f.tone === "accent" ? 6 : 4}
            fill={f.tone === "metal" ? "rgba(139,149,168,0.16)" : f.tone === "accent" ? "rgba(34,211,238,0.06)" : "#05080f"}
            stroke={f.tone === "metal" ? "#6b7590" : f.tone === "accent" ? "#2a3550" : "#26324a"}
            strokeWidth="1.5"
          />
          <text x={X(f.x + f.w / 2)} y={Y(f.y + f.h / 2) + 5} textAnchor="middle" fontSize={f.w * S < 70 ? 11 : 14} fill="#9aa4b6">
            {f.label}
          </text>
        </g>
      ))}
      {layout.headers.map((h) => {
        const [dx, dy] = step(h.dir);
        return (
          <g key={h.id}>
            <rect
              x={X(Math.min(h.x, h.x + dx * pitch * (h.pins.length - 1))) - 14}
              y={Y(Math.min(h.y, h.y + dy * pitch * (h.pins.length - 1))) - 14}
              width={Math.abs(dx) * pitch * (h.pins.length - 1) * S + 28}
              height={Math.abs(dy) * pitch * (h.pins.length - 1) * S + 28}
              rx="3"
              fill="#05080f"
              stroke="#1a2335"
            />
            {h.pins.map((id, i) => {
              if (id === null) return null;
              const cx = X(h.x + dx * pitch * i);
              const cy = Y(h.y + dy * pitch * i);
              const t = def.terminals.find((x) => x.id === id);
              const lbl = short(t);
              let text: ReactNode;
              const on = active === id;
              const fill = on ? "#f2f5fa" : "#c7cfdc";
              if (h.labelSide === "outside-top" || h.labelSide === "outside-bottom") {
                const top = h.labelSide === "outside-top";
                const ty = top ? Y(0) - 10 : Y(layout.height) + 10;
                text = (
                  <text x={cx + 5} y={ty} fontSize="15" fill={fill} fontWeight={on ? 600 : 400} textAnchor={top ? "start" : "end"} transform={`rotate(-90 ${cx + 5} ${ty})`}>
                    {lbl}
                  </text>
                );
              } else {
                const left = h.labelSide === "outside-left";
                const inside = left ? h.x > 5 : h.x < layout.width - 5;
                const tx = inside ? (left ? cx - 16 : cx + 16) : left ? X(0) - 14 : X(layout.width) + 14;
                text = (
                  <text x={tx} y={cy + 5} fontSize={inside ? 11 : 16} fill={fill} fontWeight={on ? 600 : 400} textAnchor={left ? "end" : "start"}>
                    {lbl}
                  </text>
                );
              }
              return (
                <Pin key={id} id={id}>
                  {(isOn, colour) => (
                    <>
                      <rect x={cx - 16} y={cy - 16} width="32" height="32" fill="transparent" />
                      <rect className="nx-pad" x={cx - 10.5} y={cy - 10.5} width="21" height="21" rx="3" fill={padFill(isOn, colour)} stroke={colour} strokeWidth="1.5" />
                      {!isOn && (t && pinTone(t) === "danger" ? <path d={`M${cx - 5} ${cy - 5}l10 10m0-10-10 10`} stroke={colour} strokeWidth="1.75" /> : <circle cx={cx} cy={cy} r="3" fill={colour} opacity="0.55" />)}
                      {text}
                    </>
                  )}
                </Pin>
              );
            })}
          </g>
        );
      })}
      <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="15" fill="#9aa4b6">
        {layout.label}
      </text>
    </svg>
  );
}

// ---------- Boards on phones: header strips ----------

function BoardStrips({ layout, def }: { layout: Extract<PackageLayout, { kind: "board" }>; def: ComponentDefinition }) {
  const ctx = useContext(PinCtx);
  if (!ctx) return null;
  const open = ctx.pinned ?? null;
  return (
    <div className="flex flex-col gap-3" style={{ fontFamily: MONO }}>
      <p className="m-0 font-sans text-[13px] leading-[1.5] text-[var(--muted)]">
        {layout.label}. Each header is listed in the order its pins sit on the board. Tap a pin for its name and functions.
      </p>
      <div className={`grid gap-3 ${layout.headers.length > 1 ? "grid-cols-2" : ""}`}>
        {layout.headers.map((h) => (
          <section key={h.id} aria-label={`${h.label} header`} className="flex min-w-0 flex-col gap-1">
            <h3 className="m-0 text-[11px] font-normal uppercase tracking-[0.12em] text-[var(--muted)]">{h.label}</h3>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {h.pins.map((id, i) => {
                if (id === null) return null;
                const t = def.terminals.find((x) => x.id === id);
                if (!t) return null;
                const tone = pinTone(t);
                const colour = TONE_COLOUR[tone];
                const on = ctx.active === id;
                const expanded = open === id;
                const num = typeof t.pin === "number" ? t.pin : i + 1;
                const calloutId = `pin-callout-${def.id}-${id}`;
                return (
                  <li key={id} className="m-0 flex flex-col">
                    <button
                      type="button"
                      data-pin-strip={id}
                      aria-expanded={expanded}
                      aria-controls={expanded ? calloutId : undefined}
                      onFocus={() => ctx.onActive(id)}
                      onBlur={() => ctx.onActive(null)}
                      onClick={() => ctx.onPin?.(id)}
                      className={`flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border px-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                        expanded || on ? "border-[color-mix(in_oklab,var(--accent)_45%,var(--border))] bg-[rgba(34,211,238,0.08)]" : "border-[var(--border)] bg-[rgba(3,6,12,0.6)] active:bg-[rgba(34,211,238,0.06)]"
                      }`}
                    >
                      <span aria-hidden="true" className="relative inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border" style={{ borderColor: colour, background: expanded || on ? colour : "transparent" }}>
                        {tone === "danger" && !(expanded || on) && <span className="text-[10px] leading-none" style={{ color: colour }}>×</span>}
                      </span>
                      <span className="w-5 shrink-0 text-[11.5px] tabular-nums text-[var(--muted)]">{num}</span>
                      <span className={`min-w-0 flex-1 py-1 text-[13.5px] leading-tight [overflow-wrap:anywhere] ${expanded || on ? "text-[var(--fg)]" : "text-[#c7cfdc]"}`}>{t.name.replace(/^ICSP /, "")}</span>
                      <span className="sr-only">{`, ${TONE_LABEL[tone]}${expanded ? ", details shown" : ""}`}</span>
                    </button>
                    {expanded && (
                      <div id={calloutId} className="mt-1 flex flex-col gap-1.5 rounded-[var(--radius-sm)] border-l-2 bg-[#0b1220] px-2.5 py-2 font-sans" style={{ borderColor: colour }}>
                        <span className="text-[14px] font-medium leading-tight text-[var(--fg)] [overflow-wrap:anywhere]">{t.name}</span>
                        <span className="font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">
                          {t.pin !== undefined ? `Pin ${t.pin} · ` : ""}
                          {TONE_LABEL[tone]}
                        </span>
                        {t.functions && t.functions.length > 0 && (
                          <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
                            {t.functions.map((f) => (
                              <li key={f} className="m-0 rounded-[4px] border border-[var(--border)] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[11.5px] leading-snug text-[#c7cfdc]">
                                {f}
                              </li>
                            ))}
                          </ul>
                        )}
                        {t.description && <p className="m-0 text-[13px] leading-[1.5] text-[rgba(242,245,250,0.88)]">{t.description}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

// ---------- Modules ----------

function ModuleArt({ art, x, y, w, h }: { art: Extract<PackageLayout, { kind: "module" }>["art"]; x: number; y: number; w: number; h: number }) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  switch (art) {
    case "dht11":
      return (
        <g>
          <rect x={x + 30} y={y + 14} width={w - 60} height={h - 28} rx="6" fill="rgba(80,140,220,0.14)" stroke="#4f78b0" strokeWidth="1.5" />
          {Array.from({ length: 5 }, (_, r) =>
            Array.from({ length: 6 }, (_, c) => <rect key={`${r}-${c}`} x={x + 52 + c * ((w - 104) / 6)} y={y + 30 + r * ((h - 60) / 5)} width={(w - 104) / 6 - 10} height={(h - 60) / 5 - 10} rx="2" fill="#05080f" stroke="#35507a" />),
          )}
        </g>
      );
    case "hc-sr04":
      return (
        <g>
          {[cx - 95, cx + 95].map((tx, i) => (
            <g key={tx}>
              <circle cx={tx} cy={cy - 6} r="62" fill="#141c2e" stroke="#8b95a8" strokeWidth="2" />
              <circle cx={tx} cy={cy - 6} r="46" fill="#0a0e17" stroke="#3b4660" />
              {Array.from({ length: 4 }, (_, k) => <circle key={k} cx={tx} cy={cy - 6} r={10 + k * 9} fill="none" stroke="#26324a" />)}
              <text x={tx} y={cy + 76} textAnchor="middle" fontSize="13" fill="#9aa4b6">{i === 0 ? "T (transmit)" : "R (receive)"}</text>
            </g>
          ))}
          <rect x={cx - 14} y={y + 16} width="28" height="12" rx="6" fill="rgba(139,149,168,0.2)" stroke="#6b7590" />
        </g>
      );
    case "mq-2":
      return (
        <g>
          <circle cx={cx - 40} cy={cy - 10} r="70" fill="rgba(139,149,168,0.12)" stroke="#8b95a8" strokeWidth="2" />
          {Array.from({ length: 7 }, (_, k) => <path key={k} d={`M${cx - 100 + k * 20} ${cy - 60}v100`} stroke="#3b4660" />)}
          <circle cx={cx - 40} cy={cy - 10} r="70" fill="none" stroke="#8b95a8" strokeWidth="2" />
          <text x={cx - 40} y={cy - 6} textAnchor="middle" fontSize="14" fill="#c7cfdc">MQ-2</text>
          <rect x={cx + 60} y={cy - 60} width="40" height="40" rx="4" fill="rgba(80,140,220,0.2)" stroke="#4f78b0" />
          <circle cx={cx + 80} cy={cy - 40} r="10" fill="none" stroke="#c7cfdc" />
          <text x={cx + 80} y={cy - 8} textAnchor="middle" fontSize="10" fill="#9aa4b6">threshold</text>
          <rect x={cx + 62} y={cy + 12} width="36" height="20" rx="2" fill="#05080f" stroke="#26324a" />
          <text x={cx + 80} y={cy + 26} textAnchor="middle" fontSize="9" fill="#9aa4b6">LM393</text>
        </g>
      );
    case "gps":
      return (
        <g>
          <rect x={cx - 70} y={y + 40} width="140" height="140" rx="6" fill="rgba(139,149,168,0.14)" stroke="#8b95a8" strokeWidth="1.5" />
          <text x={cx} y={y + 106} textAnchor="middle" fontSize="15" fill="#c7cfdc">u-blox</text>
          <text x={cx} y={y + 126} textAnchor="middle" fontSize="13" fill="#9aa4b6">NEO-6M</text>
          <circle cx={cx} cy={y + 250} r="36" fill="rgba(139,149,168,0.1)" stroke="#6b7590" strokeWidth="1.5" />
          <text x={cx} y={y + 254} textAnchor="middle" fontSize="10" fill="#9aa4b6">backup cell</text>
          <rect x={x + 24} y={y + 300} width="40" height="22" rx="3" fill="#05080f" stroke="#26324a" />
          <text x={x + 44} y={y + 315} textAnchor="middle" fontSize="9" fill="#9aa4b6">u.FL</text>
        </g>
      );
    case "oled":
      return (
        <g>
          <rect x={x + 20} y={y + 70} width={w - 40} height={h - 120} rx="4" fill="#020409" stroke="#3b4660" strokeWidth="1.5" />
          {Array.from({ length: 6 }, (_, k) => <rect key={k} x={x + 44} y={y + 96 + k * 24} width={(w - 88) * (0.4 + ((k * 37) % 50) / 100)} height="8" rx="2" fill="#22d3ee" opacity={0.22 + (k % 3) * 0.12} />)}
          <text x={cx} y={y + h - 26} textAnchor="middle" fontSize="11" fill="#9aa4b6">128 × 64</text>
        </g>
      );
  }
}

function Module({ layout, def }: { layout: Extract<PackageLayout, { kind: "module" }>; def: ComponentDefinition }) {
  const pitch = 78;
  const bodyW = Math.max(layout.pins.length * pitch + 80, layout.art === "hc-sr04" ? 460 : 340);
  const bodyH = layout.art === "gps" ? 380 : layout.art === "hc-sr04" ? 240 : layout.art === "oled" ? 330 : 280;
  const W = bodyW + 80;
  const top = layout.headerEdge === "top";
  const H = bodyH + (top ? 170 : 190);
  const bx = 40;
  const by = top ? 120 : 30;
  const x0 = bx + bodyW / 2 - ((layout.pins.length - 1) * pitch) / 2;
  const pinY = top ? by + 26 : by + bodyH - 26;
  return (
    <svg {...svgProps(W, H, layout.label)}>
      <rect x={bx} y={by} width={bodyW} height={bodyH} rx="12" fill="#0b1424" stroke="#26324a" strokeWidth="2" />
      <ModuleArt art={layout.art} x={bx} y={top ? by + 30 : by} w={bodyW} h={bodyH - 30} />
      {layout.pins.map((id, i) => {
        const x = x0 + i * pitch;
        return (
          <Pin key={id} id={id}>
            {(on, colour) => (
              <>
                <rect x={x - pitch / 2 + 4} y={top ? 0 : pinY - 20} width={pitch - 8} height={top ? pinY + 20 : H - pinY + 20} fill="transparent" />
                <path d={top ? `M${x} ${pinY}V${by - 50}` : `M${x} ${pinY}V${by + bodyH + 50}`} stroke={on ? colour : "#8b95a8"} strokeWidth={on ? 5 : 4} strokeLinecap="round" />
                <rect className="nx-pad" x={x - 11} y={pinY - 11} width="22" height="22" rx="3" fill={padFill(on, colour)} stroke={colour} strokeWidth="1.5" />
                <text x={x} y={top ? by - 64 : by + bodyH + 76} textAnchor="middle" fontSize="17" fill={on ? "#f2f5fa" : "#c7cfdc"} fontWeight={on ? 600 : 400}>
                  {nameOf(def, id)}
                </text>
                <text x={x} y={top ? by - 88 : by + bodyH + 98} textAnchor="middle" fontSize="12" fill="#9aa4b6">
                  {i + 1}
                </text>
              </>
            )}
          </Pin>
        );
      })}
      <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="14" fill="#9aa4b6">
        {layout.label} · not to scale
      </text>
    </svg>
  );
}

// ---------- Relay (pin side) ----------

function Relay({ layout, def }: { layout: Extract<PackageLayout, { kind: "relay" }>; def: ComponentDefinition }) {
  const W = 520;
  const H = 330;
  const bx = 80;
  const by = 40;
  const bw = 360;
  const bh = 240;
  const pos: Record<string, [number, number]> = {
    coil1: [bx + 50, by + 40],
    com: [bx + 90, by + bh / 2],
    coil2: [bx + 50, by + bh - 40],
    nc: [bx + bw - 50, by + 40],
    no: [bx + bw - 50, by + bh - 40],
  };
  return (
    <svg {...svgProps(W, H, `${layout.label}`)}>
      <rect x={bx} y={by} width={bw} height={bh} rx="10" fill="rgba(80,140,220,0.1)" stroke="#4f78b0" strokeWidth="2" />
      <text x={bx + bw / 2 + 40} y={by + bh / 2 + 6} textAnchor="middle" fontSize="16" fill="#c7cfdc">SRD-05VDC-SL-C</text>
      {Object.entries(pos).map(([id, [x, y]]) => (
        <Pin key={id} id={id}>
          {(on, colour) => (
            <>
              <circle cx={x} cy={y} r="26" fill="transparent" />
              <circle className="nx-pad" cx={x} cy={y} r="11" fill={padFill(on, colour)} stroke={colour} strokeWidth="2" />
              <text x={x} y={y + (id === "coil1" || id === "nc" ? -20 : 34)} textAnchor="middle" fontSize="16" fill={on ? "#f2f5fa" : "#c7cfdc"} fontWeight={on ? 600 : 400}>
                {nameOf(def, id)}
              </text>
            </>
          )}
        </Pin>
      ))}
      <text x={W / 2} y={H - 12} textAnchor="middle" fontSize="12" fill="#9aa4b6">
        {layout.label} · check NO/NC against the printed diagram · not to scale
      </text>
    </svg>
  );
}

// ---------- Flying leads (servo) ----------

function Wires({ layout, def }: { layout: Extract<PackageLayout, { kind: "wires" }>; def: ComponentDefinition }) {
  const W = 560;
  const H = 300;
  return (
    <svg {...svgProps(W, H, layout.label)}>
      <rect x="40" y="70" width="200" height="110" rx="10" fill="rgba(80,140,220,0.14)" stroke="#4f78b0" strokeWidth="2" />
      <circle cx="90" cy="125" r="30" fill="#0b1424" stroke="#c7cfdc" strokeWidth="1.5" />
      <path d="M90 125l-10-70h20z" fill="rgba(242,245,250,0.85)" />
      <text x="172" y="131" textAnchor="middle" fontSize="18" fill="#c7cfdc">SG90</text>
      <rect x="430" y="88" width="34" height="84" rx="3" fill="#05080f" stroke="#3b4660" />
      {layout.wires.map((w, i) => {
        const y = 102 + i * 28;
        return (
          <Pin key={w.id} id={w.id}>
            {(on, colour) => (
              <>
                <rect x="240" y={y - 13} width="300" height="26" fill="transparent" />
                <path d={`M240 ${110 + i * 15}C320 ${110 + i * 15} 350 ${y} 430 ${y}`} stroke={w.colour} strokeWidth={on ? 8 : 6} fill="none" strokeLinecap="round" />
                <rect className="nx-pad" x="439" y={y - 8} width="16" height="16" rx="2" fill={padFill(on, colour)} stroke={colour} strokeWidth="1.5" />
                <text x="474" y={y + 6} fontSize="18" fill={on ? "#f2f5fa" : "#c7cfdc"} fontWeight={on ? 600 : 400}>
                  {nameOf(def, w.id).replace(/ \(.*\)$/, "")}
                </text>
              </>
            )}
          </Pin>
        );
      })}
      <text x={W / 2} y={H - 30} textAnchor="middle" fontSize="15" fill="#9aa4b6">
        Brown GND · red V+ · orange signal · not to scale
      </text>
    </svg>
  );
}
