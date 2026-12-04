"use client";
// A miniature EDA window: palette | schematic canvas | inspector, ERC and BOM.
// Model: DC operating point of one series loop, LEDs as constant voltage drops.

import { useId, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";

type Kind = "resistor" | "red" | "blue" | "switch" | "wire";
type Part = { kind: Kind; r: number; closed: boolean };
type Level = "error" | "warn" | "info" | "ok";
type Msg = { level: Level; text: string };

const R_VALUES = [100, 220, 330, 1000, 4700];
const SOURCES = [3.3, 5, 9];
const KINDS: Kind[] = ["resistor", "red", "blue", "switch", "wire"];
const VF: Record<Kind, number> = { resistor: 0, red: 2.0, blue: 3.0, switch: 0, wire: 0 };
const NAME: Record<Kind, string> = { resistor: "Resistor", red: "Red LED", blue: "Blue LED", switch: "Switch", wire: "Wire / jumper" };
const PREFIX: Record<Kind, string> = { resistor: "R", red: "D", blue: "D", switch: "SW", wire: "J" };
const SUB: Record<Kind, string> = { resistor: "¼ W", red: "Vf 2.0 V", blue: "Vf 3.0 V", switch: "SPST", wire: "0 Ω" };
const LED_COLOR = { red: "#ff5a6a", blue: "#5b9dff" } as const;
const SLOT_X = [150, 280, 410];
const W = 560;
const H = 260;
const Y = 70;
const WIRE = "M70 122V70H110M190 70H240M320 70H370M450 70H510V230H70V134";

const ohms = (r: number) => (r >= 1000 ? `${r / 1000} kΩ` : `${r} Ω`);
const sig = (x: number) => x.toPrecision(3);
const isLed = (k: Kind) => k === "red" || k === "blue";
const partLabel = (p: Part) => (p.kind === "resistor" ? `Resistor ${ohms(p.r)}` : NAME[p.kind]);
const mk = (kind: Kind, r = 220, closed = true): Part => ({ kind, r, closed });

function designators(slots: (Part | null)[]) {
  const n: Record<string, number> = {};
  return slots.map((s) => {
    if (!s) return "";
    const p = PREFIX[s.kind];
    n[p] = (n[p] ?? 0) + 1;
    return `${p}${n[p]}`;
  });
}

function analyse(slots: (Part | null)[], vs: number) {
  const des = designators(slots);
  const msgs: Msg[] = [];
  const parts = slots.filter((s): s is Part => !!s);
  const R = parts.reduce((a, p) => a + (p.kind === "resistor" ? p.r : 0), 0);
  const Vf = parts.reduce((a, p) => a + VF[p.kind], 0);
  const empty = slots.flatMap((s, i) => (s ? [] : [i + 1]));
  const open = slots.flatMap((s, i) => (s?.kind === "switch" && !s.closed ? [des[i]] : []));
  let state: "open" | "below" | "short" | "ok" = "ok";
  let I = 0;
  if (empty.length) {
    state = "open";
    msgs.push({ level: "warn", text: `Open loop — slot ${empty.join(", ")} empty, no current path` });
  } else if (open.length) {
    state = "open";
    msgs.push({ level: "info", text: `${open.join(", ")} open — loop current is 0 mA` });
  } else if (vs <= Vf) {
    state = "below";
    msgs.push({ level: "warn", text: `LEDs below forward voltage — need ${Vf.toFixed(1)} V, source gives ${vs} V` });
  } else if (R === 0) {
    state = "short";
    msgs.push({
      level: "error",
      text: Vf > 0
        ? "No current-limiting resistor — LED current would be limited only by the source"
        : "Short circuit — source terminals joined with no load",
    });
  } else {
    I = (vs - Vf) / R;
    slots.forEach((p, i) => {
      if (!p) return;
      if (p.kind === "resistor" && I * I * p.r > 0.25)
        msgs.push({ level: "error", text: `${des[i]} dissipates ${sig(I * I * p.r)} W — exceeds a ¼ W resistor` });
      if (isLed(p.kind)) {
        const mA = I * 1000;
        if (mA > 30) msgs.push({ level: "error", text: `${des[i]} at ${sig(mA)} mA — above absolute maximum (30 mA)` });
        else if (mA > 20) msgs.push({ level: "warn", text: `${des[i]} at ${sig(mA)} mA — above 20 mA typical rating` });
        else msgs.push({ level: "ok", text: `${des[i]} at ${sig(mA)} mA — within 20 mA rating` });
      }
    });
    if (Vf === 0) msgs.push({ level: "info", text: "No LED in loop — resistive load only" });
  }
  const errors = msgs.filter((m) => m.level === "error").length;
  const warns = msgs.filter((m) => m.level === "warn").length;
  if (state === "ok" && !errors && !warns) msgs.unshift({ level: "ok", text: "Loop closed · no rule violations" });
  return { des, msgs, state, I, R, Vf, errors, warns };
}

function Icon({ level }: { level: Level }) {
  const c = { error: "var(--gold)", warn: "#f5b544", info: "var(--muted)", ok: "var(--accent)" }[level];
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke={c} strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className="mt-[3px] shrink-0">
      {level === "warn" ? <path d="M8 2l6.5 11.5h-13zM8 6.5v3M8 11.6v.1" strokeLinejoin="round" /> : <circle cx="8" cy="8" r="6.25" />}
      {level === "error" && <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" />}
      {level === "info" && <path d="M8 7.5v3.5M8 5v.1" />}
      {level === "ok" && <path d="M5.3 8.2l1.8 1.8 3.6-3.8" strokeLinejoin="round" />}
    </svg>
  );
}

const LEVEL_WORD: Record<Level, string> = { error: "Error", warn: "Warning", info: "Info", ok: "OK" };

function Glyph({ p, cx, des, level, hot, uid }: { p: Part | null; cx: number; des: string; level: number; hot: boolean; uid: string }) {
  const l = cx - 40;
  const r = cx + 40;
  const ink = "var(--fg)";
  const t = { fill: "var(--muted)", fontSize: 12, textAnchor: "middle" as const };
  if (!p)
    return (
      <g>
        <rect x={cx - 34} y={Y - 18} width="68" height="36" rx="5" stroke="var(--muted)" strokeOpacity="0.55" strokeDasharray="4 4" />
        <path d={`M${cx - 4} ${Y}h8M${cx} ${Y - 4}v8`} stroke="var(--muted)" strokeOpacity="0.7" />
      </g>
    );
  const label = (
    <>
      <text x={cx} y={Y - 26} {...t} fontSize={11}>{des}</text>
      <text x={cx} y={Y + 36} {...t}>
        {p.kind === "resistor" ? ohms(p.r) : p.kind === "switch" ? (p.closed ? "closed" : "open") : isLed(p.kind) ? `${VF[p.kind].toFixed(1)} V` : "0 Ω"}
      </text>
    </>
  );
  if (p.kind === "resistor")
    return <g>{label}<path d={`M${l} ${Y}H${cx - 30}l3.75-8 7.5 16 7.5-16 7.5 16 7.5-16 7.5 16 7.5-16 3.75 8H${r}`} stroke={ink} strokeWidth="1.75" /></g>;
  if (p.kind === "wire") return <g>{label}<path d={`M${l} ${Y}H${r}`} stroke={ink} strokeWidth="1.75" /><circle cx={l + 6} cy={Y} r="2.5" fill={ink} /><circle cx={r - 6} cy={Y} r="2.5" fill={ink} /></g>;
  if (p.kind === "switch")
    return (
      <g>
        {label}
        <path d={`M${l} ${Y}H${cx - 21}M${cx + 21} ${Y}H${r}`} stroke={ink} strokeWidth="1.75" />
        <circle cx={cx - 18} cy={Y} r="3" stroke={ink} strokeWidth="1.5" />
        <circle cx={cx + 18} cy={Y} r="3" stroke={ink} strokeWidth="1.5" />
        <line x1={cx - 18} y1={Y} x2={cx + 16} y2={Y} stroke={ink} strokeWidth="1.75"
          style={{ transform: p.closed ? "rotate(0deg)" : "rotate(-28deg)", transformOrigin: `${cx - 18}px ${Y}px`, transformBox: "view-box", transition: "transform var(--dur-med) var(--ease-out)" }} />
      </g>
    );
  const col = hot ? "var(--gold)" : LED_COLOR[p.kind as "red" | "blue"];
  return (
    <g>
      <circle cx={cx} cy={Y} r="30" fill={`url(#${uid}-${hot ? "gold" : p.kind})`} className={hot ? "nxb-flash" : undefined}
        style={{ opacity: hot ? 1 : level, transition: "opacity var(--dur-med) var(--ease-out)" }} />
      {label}
      <path d={`M${l} ${Y}H${cx - 10}M${cx + 10} ${Y}H${r}`} stroke={ink} strokeWidth="1.75" />
      <path d={`M${cx - 10} ${Y - 12}V${Y + 12}L${cx + 10} ${Y}Z`} stroke={col} strokeWidth="1.75" fill={col} fillOpacity={hot ? 0.9 : level * 0.85} style={{ transition: "fill-opacity var(--dur-med) var(--ease-out)" }} />
      <path d={`M${cx + 10} ${Y - 12}V${Y + 12}`} stroke={col} strokeWidth="1.75" />
      <path d={`M${cx + 2} ${Y - 16}l7-8m0 0h-4m4 0v4M${cx + 10} ${Y - 13}l7-8m0 0h-4m4 0v4`} stroke={col} strokeWidth="1.25" strokeOpacity={0.35 + (hot ? 0.65 : level * 0.65)} />
    </g>
  );
}

function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col border-t border-[var(--border)] lg:first:border-t-0">
      <div className="flex min-h-10 items-center justify-between gap-2 px-[var(--space-4)] pt-[var(--space-3)]">
        <h3 className="label-muted m-0 font-normal uppercase" style={{ fontSize: "var(--text-label)", letterSpacing: "var(--track-label)" }}>{title}</h3>
        {aside}
      </div>
      <div className="px-[var(--space-4)] pb-[var(--space-4)] pt-[var(--space-2)]">{children}</div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] py-1.5 last:border-b-0">
    <dt className="text-[13px] text-[var(--muted)]">{k}</dt>
    <dd className="m-0 text-right font-[family-name:var(--font-mono)] text-[14px] tabular-nums text-[var(--fg)]">{v}</dd>
  </div>
);

const SELECT =
  "h-9 min-w-0 cursor-pointer rounded-[6px] border border-[var(--border)] bg-[#03060c] px-2 font-[family-name:var(--font-mono)] text-[13px] text-[var(--fg)] hover:border-[#2a3550]";
const SMALL_BTN =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-transparent px-3 text-[13px] text-[var(--fg)] transition-colors hover:border-[var(--accent-2)] hover:bg-[rgba(34,211,238,0.06)]";

const CSS = `
@keyframes nxb-flow{to{stroke-dashoffset:-28}}
.nxb-flow{animation:nxb-flow var(--nxb-dur,1s) linear infinite}
@keyframes nxb-flash{0%,100%{opacity:1}50%{opacity:.35}}
.nxb-flash{animation:nxb-flash .8s ease-in-out infinite}
.nxb-grid{background-image:radial-gradient(rgba(154,164,182,.2) 1px,transparent 1.3px);background-size:16px 16px;background-position:8px 8px}
@media (prefers-reduced-motion:reduce){.nxb-flow,.nxb-flash{animation:none}}
`;

export default function Workspace() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [slots, setSlots] = useState<(Part | null)[]>([mk("switch"), mk("resistor", 220), mk("red")]);
  const [vs, setVs] = useState(5);
  const [pick, setPick] = useState<Kind | null>(null);
  const [rPick, setRPick] = useState(220);
  const [sel, setSel] = useState<number | null>(1);

  const a = analyse(slots, vs);
  const mA = a.I * 1000;
  const live = a.state === "ok";
  const hot = a.state === "short" || (live && mA > 30);
  const level = live ? Math.min(1, Math.sqrt(mA / 20)) : 0;
  const flowDur = `${Math.min(6, Math.max(0.3, 8 / Math.max(mA, 0.01))).toFixed(2)}s`;
  const current = a.state === "short" ? "—" : `${live ? sig(mA) : "0"} mA`;
  const stateText = {
    open: "Open circuit, no current",
    below: "LEDs below forward voltage, no current",
    short: "No current limiting, current unbounded",
    ok: `Loop current ${sig(mA)} milliamps`,
  }[a.state];

  const place = (i: number, kind: Kind) => {
    setSlots((s) => s.map((p, j) => (j === i ? mk(kind, rPick) : p)));
    setSel(i);
    setPick(null);
  };
  const update = (i: number, patch: Partial<Part>) => setSlots((s) => s.map((p, j) => (j === i && p ? { ...p, ...patch } : p)));
  const onSlot = (i: number) => {
    const p = slots[i];
    if (pick) return place(i, pick);
    if (!p) return setSel(null);
    if (p.kind === "switch") update(i, { closed: !p.closed });
    setSel(i);
  };
  const onDrop = (i: number) => (e: DragEvent) => {
    e.preventDefault();
    const k = e.dataTransfer.getData("text/x-nxb") as Kind;
    if (KINDS.includes(k)) place(i, k);
  };

  const slotLabel = (i: number) => {
    const p = slots[i];
    const head = `Slot ${i + 1}, ${p ? `${a.des[i]} ${partLabel(p)}${p.kind === "switch" ? (p.closed ? " closed" : " open") : ""}` : "empty"}`;
    if (pick) return `${head} — ${p ? "replace with" : "place"} ${pick === "resistor" ? `Resistor ${ohms(rPick)}` : NAME[pick]}`;
    if (!p) return `${head} — choose a part in the palette first`;
    return `${head} — ${p.kind === "switch" ? "toggle and inspect" : "inspect"}`;
  };

  const svgLabel = `Schematic: ${vs} volt DC source in a series loop with ${slots
    .map((p, i) => (p ? `${a.des[i]} ${partLabel(p)}${p.kind === "switch" ? (p.closed ? " closed" : " open") : ""}` : "an empty slot"))
    .join(", ")}. ${stateText}.`;

  const bom = new Map<string, { refs: string[]; part: string; value: string }>();
  slots.forEach((p, i) => {
    if (!p) return;
    const key = `${p.kind}-${p.kind === "resistor" ? p.r : ""}`;
    const row = bom.get(key) ?? { refs: [], part: NAME[p.kind], value: p.kind === "resistor" ? ohms(p.r) : SUB[p.kind] };
    row.refs.push(a.des[i]);
    bom.set(key, row);
  });

  const sp = sel !== null ? slots[sel] : null;
  const ercWord = `ERC · ${a.errors} error${a.errors === 1 ? "" : "s"}${a.warns ? ` · ${a.warns} warning${a.warns === 1 ? "" : "s"}` : ""}`;

  return (
    <div
      className="instrument flex min-w-0 flex-col overflow-hidden"
      style={{ background: "linear-gradient(180deg,rgba(242,245,250,0.035),rgba(242,245,250,0) 40%),var(--bg)" }}
      onKeyDown={(e) => e.key === "Escape" && setPick(null)}
    >
      <style>{CSS}</style>

      {/* Title bar */}
      <div className="flex flex-wrap items-center gap-x-[var(--space-4)] gap-y-2 border-b border-[var(--border)] px-[var(--space-4)] py-2.5 font-[family-name:var(--font-mono)] text-[12px]">
        <span className="inline-flex items-center gap-2 text-[13px] text-[var(--fg)]">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="var(--gold)" strokeWidth="1.3" aria-hidden="true"><path d="M4 1.5h5.5L12.5 4.5v10h-8.5zM9.5 1.5v3h3" strokeLinejoin="round" /></svg>
          untitled-01.nxs
        </span>
        <span className="rounded-[4px] border border-[var(--border)] px-2 py-0.5 uppercase tracking-[0.1em] text-[var(--fg)]">Schematic</span>
        <span className="text-[var(--muted)]">Zoom 100%</span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[var(--fg)]">
          <Icon level={a.errors ? "error" : a.warns ? "warn" : "ok"} />
          {ercWord}
        </span>
        <button type="button" className={SMALL_BTN} onClick={() => { setSlots([null, null, null]); setSel(null); setPick(null); }}>
          Clear all
        </button>
      </div>

      <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[196px_minmax(0,1fr)_300px]">
        {/* Palette */}
        <div className="min-w-0 border-b border-[var(--border)] lg:border-b-0 lg:border-r">
          <h3 className="label-muted m-0 px-[var(--space-4)] pt-[var(--space-3)] font-normal uppercase" style={{ fontSize: "var(--text-label)", letterSpacing: "var(--track-label)" }}>Parts</h3>
          <ul className="m-0 flex list-none gap-2 overflow-x-auto p-[var(--space-3)] lg:flex-col lg:overflow-visible">
            {KINDS.map((k) => (
              <li key={k} className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  draggable
                  aria-pressed={pick === k}
                  onClick={() => setPick((v) => (v === k ? null : k))}
                  onDragStart={(e) => { e.dataTransfer.setData("text/x-nxb", k); e.dataTransfer.effectAllowed = "copy"; }}
                  className={`flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-left transition-[transform,border-color,background] duration-[var(--dur-fast)] hover:-translate-y-0.5 ${
                    pick === k ? "border-[var(--accent)] bg-[rgba(34,211,238,0.08)]" : "border-[var(--border)] bg-[var(--surface)] hover:border-[#2a3550]"
                  }`}
                >
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: isLed(k) ? LED_COLOR[k as "red" | "blue"] : k === "resistor" ? "var(--gold)" : "var(--muted)" }} />
                  <span className="flex flex-col leading-tight">
                    <span className="whitespace-nowrap text-[14px] text-[var(--fg)]">{NAME[k]}</span>
                    <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{k === "resistor" ? `${ohms(rPick)} · ¼ W` : SUB[k]}</span>
                  </span>
                </button>
                {k === "resistor" && (
                  <label className="flex items-center gap-2 px-1 text-[12px] text-[var(--muted)]">
                    Value
                    <select className={`${SELECT} flex-1`} value={rPick} onChange={(e) => { setRPick(Number(e.target.value)); setPick("resistor"); }}>
                      {R_VALUES.map((v) => <option key={v} value={v}>{ohms(v)}</option>)}
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>
        </div>

        {/* Canvas */}
        <div className="flex min-w-0 flex-col gap-[var(--space-3)] p-[var(--space-3)] sm:p-[var(--space-4)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Source V1 voltage" className="nx-seg">
              {SOURCES.map((v) => (
                <button key={v} type="button" aria-pressed={vs === v} onClick={() => setVs(v)}>{v} V</button>
              ))}
            </div>
            <p className="text-[13px] text-[var(--muted)]">
              {pick ? <>Placing <span className="text-[var(--fg)]">{pick === "resistor" ? `Resistor ${ohms(rPick)}` : NAME[pick]}</span> — pick a slot · Esc cancels</> : "Pick a part, then a slot"}
            </p>
          </div>
          <div className="screen nxb-grid relative overflow-hidden">
            <div className="relative" style={{ aspectRatio: `${W} / ${H}` }}>
              <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" fill="none" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={svgLabel}
                style={{ fontFamily: "var(--font-mono)" }}>
                <defs>
                  {(["red", "blue", "gold"] as const).map((c) => (
                    <radialGradient key={c} id={`${uid}-${c}`}>
                      <stop offset="0" stopColor={c === "gold" ? "#d4a64a" : LED_COLOR[c]} stopOpacity="0.55" />
                      <stop offset="1" stopColor={c === "gold" ? "#d4a64a" : LED_COLOR[c]} stopOpacity="0" />
                    </radialGradient>
                  ))}
                </defs>
                <path d={WIRE} stroke="var(--muted)" strokeOpacity="0.5" strokeWidth="1.5" />
                <path d="M54 122H86" stroke="var(--fg)" strokeWidth="1.75" />
                <path d="M62 134H78" stroke="var(--fg)" strokeWidth="3.5" />
                <text x="94" y="120" fill="var(--muted)" fontSize="12">+</text>
                <text x="94" y="140" fill="var(--fg)" fontSize="13">{vs} V</text>
                <text x="94" y="156" fill="var(--muted)" fontSize="11">V1</text>
                <circle cx="70" cy="70" r="2.5" fill="var(--gold)" />
                <circle cx="510" cy="70" r="2.5" fill="var(--gold)" />
                {SLOT_X.map((cx, i) => (
                  <Glyph key={i} p={slots[i]} cx={cx} des={a.des[i]} level={level} hot={hot} uid={uid} />
                ))}
                <path d={WIRE} className="nxb-flow" stroke={hot ? "var(--gold)" : "var(--accent)"} strokeWidth="3" strokeDasharray="0 14"
                  style={{ "--nxb-dur": hot ? "0.3s" : flowDur, opacity: live || hot ? 1 : 0, transition: "opacity var(--dur-fast) linear" } as CSSProperties} />
                <text x="290" y="220" textAnchor="middle" fill="var(--muted)" fontSize="11">I →  {current}</text>
              </svg>
              {SLOT_X.map((cx, i) => {
                const p = slots[i];
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={slotLabel(i)}
                    onClick={() => onSlot(i)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDrop(i)}
                    className={`absolute cursor-pointer rounded-[6px] border bg-transparent transition-[background,border-color,box-shadow] duration-[var(--dur-fast)] ${
                      sel === i && p ? "border-[var(--accent)]" : "border-transparent"
                    } ${pick ? "hover:border-[rgba(34,211,238,0.5)] hover:bg-[rgba(34,211,238,0.06)] hover:shadow-[0_0_18px_-4px_rgba(34,211,238,0.45)]" : p ? "hover:border-[#2a3550] hover:bg-[rgba(242,245,250,0.04)]" : ""}`}
                    style={{ left: `${((cx - 46) / W) * 100}%`, top: `${((Y - 40) / H) * 100}%`, width: `${(92 / W) * 100}%`, height: `${(84 / H) * 100}%` }}
                  />
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-4)] gap-y-1">
            <p aria-live="polite" className="font-[family-name:var(--font-mono)] text-[18px] tabular-nums text-[var(--fg)]">
              <span className="sr-only">{stateText}</span>
              <span aria-hidden="true">I = <span className={hot ? "text-[var(--gold)]" : "text-[var(--accent)]"}>{current}</span></span>
            </p>
            <p className="label-muted">DC operating point · constant-drop LED model</p>
          </div>
        </div>

        {/* Inspector · ERC · BOM */}
        <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 lg:content-start lg:border-l">
          <Panel title="Inspector" aside={sp && sel !== null ? <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--gold)]">{a.des[sel]}</span> : null}>
            {sp && sel !== null ? (
              <div className="flex flex-col gap-2">
                <p className="text-[16px] text-[var(--fg)]">{NAME[sp.kind]}</p>
                <dl className="m-0">
                  {sp.kind === "resistor" && (
                    <>
                      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-1.5">
                        <dt><label htmlFor={`${uid}-rv`} className="text-[13px] text-[var(--muted)]">Resistance</label></dt>
                        <dd className="m-0">
                          <select id={`${uid}-rv`} className={SELECT} value={sp.r} onChange={(e) => update(sel, { r: Number(e.target.value) })}>
                            {R_VALUES.map((v) => <option key={v} value={v}>{ohms(v)}</option>)}
                          </select>
                        </dd>
                      </div>
                      <Row k="Voltage I·R" v={a.state === "short" ? "—" : `${sig(a.I * sp.r)} V`} />
                      <Row k="Power I²R" v={<span className={a.I * a.I * sp.r > 0.25 ? "text-[var(--gold)]" : ""}>{a.state === "short" ? "—" : `${sig(a.I * a.I * sp.r * 1000)} mW`}</span>} />
                      <Row k="Rating" v="250 mW (¼ W)" />
                    </>
                  )}
                  {isLed(sp.kind) && (
                    <>
                      <Row k="Forward voltage" v={`${VF[sp.kind].toFixed(1)} V`} />
                      <Row k="Current" v={<span className={hot || mA > 20 ? "text-[var(--gold)]" : ""}>{current}</span>} />
                      <Row k="Typical rating" v="20 mA" />
                    </>
                  )}
                  {sp.kind === "switch" && <Row k="State" v={sp.closed ? "Closed" : "Open"} />}
                  {(sp.kind === "switch" || sp.kind === "wire") && <Row k="Resistance" v="0 Ω (ideal)" />}
                </dl>
                {isLed(sp.kind) && (
                  <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-[var(--border)]">
                    <div className="h-full rounded-full" style={{ width: `${hot ? 100 : Math.min(100, (mA / 20) * 100)}%`, background: hot || mA > 20 ? "var(--gold)" : "var(--accent)", transition: "width var(--dur-med) var(--ease-out)" }} />
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {sp.kind === "switch" && (
                    <button type="button" className={SMALL_BTN} onClick={() => update(sel, { closed: !sp.closed })}>
                      {sp.closed ? "Open switch" : "Close switch"}
                    </button>
                  )}
                  <button type="button" className={SMALL_BTN} onClick={() => { setSlots((s) => s.map((p, j) => (j === sel ? null : p))); setSel(null); }}>
                    Remove {a.des[sel]}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[14px] text-[var(--muted)]">Select a placed part on the canvas to see its values.</p>
            )}
          </Panel>

          <Panel title="Rule check">
            <ul className="m-0 flex list-none flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] p-3 font-[family-name:var(--font-mono)] text-[13px] leading-[1.45]">
              {a.msgs.map((m) => (
                <li key={m.text} className="flex gap-2 text-[var(--fg)]">
                  <Icon level={m.level} />
                  <span><span className="sr-only">{LEVEL_WORD[m.level]}: </span>{m.text}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Bill of materials" aside={<span className="label-muted">{[...bom.values()].reduce((n, r) => n + r.refs.length, 1)} parts</span>}>
            <table className="w-full border-collapse font-[family-name:var(--font-mono)] text-[13px] tabular-nums">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  <th className="pb-1.5 font-normal">Ref</th><th className="pb-1.5 font-normal">Qty</th><th className="pb-1.5 font-normal">Value</th>
                </tr>
              </thead>
              <tbody className="text-[var(--fg)]">
                <tr className="border-t border-[var(--border)]"><td className="py-1.5">V1</td><td>1</td><td>DC {vs} V</td></tr>
                {[...bom.values()].map((r) => (
                  <tr key={r.refs.join()} className="border-t border-[var(--border)]">
                    <td className="py-1.5">{r.refs.join(", ")}</td><td>{r.refs.length}</td><td>{r.part === "Resistor" ? `${r.value} res.` : `${r.part.replace(" / jumper", "")} · ${r.value}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      </div>
    </div>
  );
}
