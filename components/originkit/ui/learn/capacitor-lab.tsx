"use client";

import { useId, useState, type CSSProperties } from "react";

const EPS0 = 8.854e-12; // F/m
const MATERIALS = [
  { key: "air", name: "Air", er: 1.0006, tint: "#22d3ee", alpha: 0.05 },
  { key: "ptfe", name: "PTFE", er: 2.1, tint: "#e6ecf5", alpha: 0.1 },
  { key: "polyester", name: "Polyester", er: 3.2, tint: "#6366f1", alpha: 0.2 },
  { key: "mica", name: "Mica", er: 6.0, tint: "#d4a64a", alpha: 0.18 },
] as const;
type MatKey = (typeof MATERIALS)[number]["key"];
type Part = "top" | "dielectric" | "field" | "bottom";
type Ctrl = "A" | "d" | "mat" | "V";

const PARTS: { key: Part; name: string; caption: string }[] = [
  { key: "top", name: "Top plate", caption: "Top plate (+): tied to +V; electrons are pulled off it, leaving a charge of +Q on its inner face." },
  { key: "dielectric", name: "Dielectric", caption: "Dielectric: polarises and lets the plates hold more charge at the same voltage, by a factor of εr." },
  { key: "field", name: "Field", caption: "Field: uniform between the plates, E = V/d, pointing from + to −. Denser lines mean a stronger field." },
  { key: "bottom", name: "Bottom plate", caption: "Bottom plate (−): returns to 0 V and holds an equal and opposite charge, −Q." },
];

const PREFIXES: [string, number][] = [["k", 1e3], ["", 1], ["m", 1e-3], ["µ", 1e-6], ["n", 1e-9], ["p", 1e-12], ["f", 1e-15]];

// 3 significant figures with an SI prefix: 2.2148e-11 F -> { value: "22.1", unit: "pF" }
function si(v: number, unit: string) {
  const abs = Math.abs(v);
  let i = PREFIXES.findIndex(([, s]) => abs >= s);
  if (i < 0) i = PREFIXES.length - 1;
  if (i > 0 && Number((abs / PREFIXES[i][1]).toPrecision(3)) >= 1000) i -= 1;
  const [p, s] = PREFIXES[i];
  return { value: (v / s).toPrecision(3), unit: p + unit };
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
function sci(v: number, digits = 3) {
  const [m, e] = v.toExponential(digits - 1).split("e");
  const exp = Number(e);
  return exp === 0 ? m : `${m}×10${String(exp).replace(/./g, (c) => SUP[c] ?? c)}`;
}
const ratio = (r: number) => `×${Number(r.toPrecision(3))}`;

// Diagram geometry (viewBox 600 × 300): plates centred on x 290, the gap centred on y 150.
const CX = 290;
const CY = 150;
const MAXW = 320;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const tf = (transform: string, origin = `${CX}px ${CY}px`): CSSProperties => ({ transform, transformOrigin: origin, transformBox: "view-box" });
const MOVE = "motion-safe:transition-[transform,opacity] motion-safe:duration-[420ms] motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]";
const FIELD_SLOTS = Array.from({ length: 31 }, (_, i) => i - 15);
const CHARGE_SLOTS = Array.from({ length: 19 }, (_, i) => i - 9);
const rank = (k: number) => (k === 0 ? 0 : 2 * Math.abs(k) - 1 + (k < 0 ? 1 : 0));

export default function CapacitorLab() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [area, setArea] = useState(25); // cm²
  const [sep, setSep] = useState(1); // mm
  const [mat, setMat] = useState<MatKey>("air");
  const [volt, setVolt] = useState(9); // V
  const [part, setPart] = useState<Part | null>(null);
  const [last, setLast] = useState<{ ctrl: Ctrl; from: number } | null>(null);

  const m = MATERIALS.find((x) => x.key === mat)!;
  const C = (EPS0 * m.er * (area * 1e-4)) / (sep * 1e-3);
  const Q = C * volt;
  const U = 0.5 * C * volt * volt;
  const E = volt / (sep * 1e-3);
  const out = [
    { label: "Capacitance C", ...si(C, "F") },
    { label: "Charge Q", ...si(Q, "C") },
    { label: "Energy U", ...si(U, "J") },
    { label: "Field E", ...si(E, "V/m") },
  ];

  // Remember where a control started when you begin moving it, so the message compares against that.
  const current: Record<Ctrl, number> = { A: area, d: sep, mat: m.er, V: volt };
  const track = (ctrl: Ctrl) => setLast((l) => (l && l.ctrl === ctrl ? l : { ctrl, from: current[ctrl] }));

  let changed = "Move any control: every result recalculates from C = ε0·εr·A/d.";
  if (last) {
    const r = current[last.ctrl] / last.from;
    if (Math.abs(r - 1) < 1e-9) changed = "Back where you started: nothing has changed yet.";
    else if (last.ctrl === "A") changed = `Plate area ${ratio(r)}: C and Q scale ${ratio(r)} with it. E stays put, since it only depends on V and d.`;
    else if (last.ctrl === "d") changed = `Separation ${ratio(r)}: C and E both go ${ratio(1 / r)} (C ∝ 1/d).${Math.abs(r - 0.5) < 0.01 ? " Halving d doubles C." : ""}`;
    else if (last.ctrl === "mat") changed = `${m.name} (εr ${m.er}): C, Q and U go ${ratio(r)} at the same voltage. E = V/d is unchanged.`;
    else changed = `Voltage ${ratio(r)}: Q and E go ${ratio(r)}, U goes ${ratio(r * r)} (U ∝ V²). C doesn't change: it's set by geometry and material.`;
  }

  // Diagram mapping: plate width ∝ √A, gap linear in d, charge markers and field density on log scales.
  const halfW = (80 + ((Math.sqrt(area) - 1) / 9) * 240) / 2;
  const sx = (halfW * 2) / MAXW;
  const gap = 24 + ((sep - 0.1) / 4.9) * 126;
  const nQ = Math.max(1, Math.round(1 + clamp01(Math.log10(Q / 1e-13) / Math.log10(1.3e-7 / 1e-13)) * 18));
  const stride = [6, 4, 3, 2, 1][Math.min(4, Math.floor(clamp01(Math.log10(E / 200) / Math.log10(1200)) * 5))];
  const dim = (p: Part) => ({ opacity: part && part !== p ? 0.3 : 1 });
  const hover = (p: Part) => ({ onMouseEnter: () => setPart(p), onMouseLeave: () => setPart(null) });
  const caption = part ? PARTS.find((p) => p.key === part)!.caption : "Hover or focus a part of the figure to see what it does.";

  const plate = (top: boolean) => {
    const y0 = top ? CY - 14 : CY;
    const face = CY;
    return (
      <g className={`cursor-help ${MOVE}`} style={{ ...tf(`translateY(${top ? -gap / 2 : gap / 2}px)`), ...dim(top ? "top" : "bottom") }} {...hover(top ? "top" : "bottom")}>
        <g className={MOVE} style={tf(`scaleX(${sx})`)}>
          <rect x={CX - MAXW / 2} y={y0} width={MAXW} height="14" rx="1.5" fill={`url(#${uid}-metal)`} />
          <line x1={CX - MAXW / 2} x2={CX + MAXW / 2} y1={face} y2={face} stroke="var(--gold)" strokeOpacity="0.75" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </g>
        {CHARGE_SLOTS.map((k) => {
          const x = CX + k * 16;
          const on = Math.abs(k) * 16 <= halfW - 9 && rank(k) < nQ;
          const cy = y0 + 7;
          return (
            <g key={k} className={MOVE} style={{ opacity: on ? 1 : 0 }}>
              <circle cx={x} cy={cy} r="4.6" fill="#05080f" stroke={top ? "var(--accent)" : "#a5b4fc"} strokeWidth="1" />
              <path d={top ? `M${x - 2.4} ${cy}h4.8M${x} ${cy - 2.4}v4.8` : `M${x - 2.4} ${cy}h4.8`} stroke={top ? "var(--accent)" : "#a5b4fc"} strokeWidth="1.2" />
            </g>
          );
        })}
        <text x={CX - MAXW / 2 - 8} y={y0 + 10} textAnchor="end" fontSize="11" fill="var(--muted)">{top ? `+${volt} V` : "0 V"}</text>
        {/* d callout: extension line and tick at the inner face */}
        <path d={`M${CX + MAXW / 2 + 6} ${face}H${CX + 202}M${CX + 192} ${face + 4}l8 -8`} stroke="var(--muted)" strokeOpacity="0.6" strokeWidth="1" />
        {top && (
          <g>
            <g className={MOVE} style={tf(`scaleX(${sx})`)}>
              <path d={`M${CX - MAXW / 2} ${CY - 34}H${CX + MAXW / 2}M${CX - MAXW / 2} ${CY - 39}v12M${CX + MAXW / 2} ${CY - 39}v12`} stroke="var(--muted)" strokeOpacity="0.7" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            </g>
            <text x={CX} y={CY - 42} textAnchor="middle" fontSize="11" fill="var(--fg)">A = {area} cm²</text>
          </g>
        )}
      </g>
    );
  };

  return (
    <div className="grid gap-[var(--space-6)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-[var(--space-7)]">
      <div className="flex min-w-0 flex-col gap-[var(--space-5)]">
      <div className="screen relative overflow-hidden">
        <span aria-hidden="true" className="label-muted absolute left-[var(--space-4)] top-[var(--space-3)] text-[11px] leading-none">FIG. L1</span>
        <svg
          viewBox="0 20 600 270"
          className="block h-auto w-full"
          fill="none"
          strokeLinecap="round"
          style={{ fontFamily: "var(--font-mono)" }}
          role="img"
          aria-label={`Parallel-plate capacitor: plate area ${area} square centimetres, separation ${sep.toFixed(1)} millimetres, ${m.name} dielectric, ${volt} volts applied. Capacitance ${out[0].value} ${out[0].unit}, charge ${out[1].value} ${out[1].unit}.`}
        >
          <defs>
            <linearGradient id={`${uid}-metal`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#d5dce8" />
              <stop offset="0.45" stopColor="#7d889b" />
              <stop offset="1" stopColor="#2b3446" />
            </linearGradient>
          </defs>

          {/* dielectric slab, one tint per material, cross-faded */}
          <g className={`cursor-help ${MOVE}`} style={{ ...tf(`scale(${sx}, ${gap / 100})`), ...dim("dielectric") }} {...hover("dielectric")}>
            {MATERIALS.map((x) => (
              <rect key={x.key} x={CX - MAXW / 2} y={CY - 50} width={MAXW} height="100" fill={x.tint} className={MOVE} style={{ opacity: x.key === mat ? x.alpha : 0 }} />
            ))}
            <path d={`M${CX - MAXW / 2} ${CY - 50}V${CY + 50}M${CX + MAXW / 2} ${CY - 50}V${CY + 50}`} stroke="var(--border)" strokeWidth="1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          </g>

          {/* field lines, from + to − */}
          <g style={dim("field")} className={`cursor-help ${MOVE}`} {...hover("field")}>
            <g className={MOVE} style={tf(`scaleY(${gap / 100})`)}>
              {FIELD_SLOTS.map((k) => (
                <line key={k} x1={CX + k * 10} x2={CX + k * 10} y1={CY - 50} y2={CY + 50} stroke="var(--accent)" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" className={MOVE} style={{ opacity: k % stride === 0 && Math.abs(k * 10) <= halfW - 6 ? 1 : 0 }} />
              ))}
            </g>
            {FIELD_SLOTS.map((k) => (
              <path key={k} d={`M${CX + k * 10 - 3} ${CY - 3}L${CX + k * 10} ${CY + 2}L${CX + k * 10 + 3} ${CY - 3}`} stroke="var(--accent)" strokeWidth="1.2" className={MOVE} style={{ opacity: k % stride === 0 && Math.abs(k * 10) <= halfW - 6 ? 0.9 : 0 }} />
            ))}
          </g>

          {plate(true)}
          {plate(false)}

          {/* d callout: the dimension line between the inner faces */}
          <g className={MOVE} style={tf(`scaleY(${gap / 100})`, `${CX + 196}px ${CY}px`)}>
            <line x1={CX + 196} x2={CX + 196} y1={CY - 50} y2={CY + 50} stroke="var(--muted)" strokeOpacity="0.7" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </g>
          <text x={CX + 206} y={CY + 4} fontSize="11" fill="var(--fg)">d = {sep.toFixed(1)} mm</text>
          <text x={CX + 206} y={CY + 18} fontSize="10" fill="var(--muted)">εr {m.er}</text>
        </svg>
      </div>

      <div className="flex flex-col gap-[var(--space-3)]">
        <div role="group" aria-label="Explain a part of the figure" className="flex flex-wrap gap-[var(--space-2)]">
          {PARTS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={part === p.key}
              onClick={() => setPart(p.key)}
              onMouseEnter={() => setPart(p.key)}
              onMouseLeave={() => setPart(null)}
              onFocus={() => setPart(p.key)}
              onBlur={() => setPart(null)}
              className="inline-flex min-h-9 cursor-help items-center rounded-[var(--radius-pill)] border border-[var(--border)] px-3 font-[family-name:var(--font-mono)] text-[12px] uppercase tracking-[0.08em] text-[var(--muted)] hover:text-[var(--fg)] aria-pressed:border-[color-mix(in_oklab,var(--accent)_50%,var(--border))] aria-pressed:text-[var(--fg)]"
            >
              {p.name}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="min-h-[3.2em] text-[15px] leading-[1.6] text-[var(--fg)]">{caption}</p>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-[var(--border)] pt-[var(--space-4)] font-[family-name:var(--font-mono)] text-[13px] leading-[1.6] text-[var(--muted)] [overflow-wrap:anywhere]">
        <span><span className="text-[var(--fg)]">C = ε0·εr·A/d</span> = 8.854×10⁻¹² × {m.er} × {sci(area * 1e-4)} m² ÷ {sci(sep * 1e-3, 2)} m = <span className="text-[var(--accent)]">{out[0].value} {out[0].unit}</span></span>
        <span><span className="text-[var(--fg)]">Q = C·V</span> = {out[0].value} {out[0].unit} × {volt} V = <span className="text-[var(--accent)]">{out[1].value} {out[1].unit}</span></span>
        <span><span className="text-[var(--fg)]">U = ½·C·V²</span> = ½ × {out[0].value} {out[0].unit} × ({volt} V)² = <span className="text-[var(--accent)]">{out[2].value} {out[2].unit}</span></span>
        <span><span className="text-[var(--fg)]">E = V/d</span> = {volt} V ÷ {sep.toFixed(1)} mm = <span className="text-[var(--accent)]">{out[3].value} {out[3].unit}</span> ({Number((volt / sep).toPrecision(3))} V/mm)</span>
      </div>

      </div>

      <div className="flex min-w-0 flex-col gap-[var(--space-5)]">

      <div className="grid gap-x-[var(--space-6)] gap-y-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-5)] sm:grid-cols-2 lg:grid-cols-1 lg:border-t-0 lg:pt-0">
        {[
          { id: "A", label: "Plate area A", value: `${area} cm²`, min: 1, max: 100, step: 1, v: area, set: setArea },
          { id: "d", label: "Separation d", value: `${sep.toFixed(1)} mm`, min: 0.1, max: 5, step: 0.1, v: sep, set: (n: number) => setSep(Math.round(n * 10) / 10) },
          { id: "V", label: "Applied voltage V", value: `${volt} V`, min: 1, max: 24, step: 1, v: volt, set: setVolt },
        ].map((c) => (
          <div key={c.id} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-[var(--space-3)]">
              <label htmlFor={`${uid}-${c.id}`} className="label-muted">{c.label}</label>
              <output htmlFor={`${uid}-${c.id}`} className="font-[family-name:var(--font-mono)] text-[15px] tabular-nums text-[var(--fg)]">{c.value}</output>
            </div>
            <input
              id={`${uid}-${c.id}`}
              type="range"
              className="nx-range h-11"
              min={c.min}
              max={c.max}
              step={c.step}
              value={c.v}
              onChange={(e) => {
                track(c.id as Ctrl);
                c.set(Number(e.target.value));
              }}
            />
          </div>
        ))}
        <div className="flex flex-col gap-[var(--space-2)] sm:col-span-2 lg:col-span-1">
          <span id={`${uid}-mat`} className="label-muted">Dielectric (typical εr)</span>
          <div role="group" aria-labelledby={`${uid}-mat`} className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[#03060c] p-1 sm:grid-cols-4 lg:grid-cols-2">
            {MATERIALS.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-pressed={mat === x.key}
                onClick={() => {
                  track("mat");
                  setMat(x.key);
                }}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 text-left text-[15px] text-[var(--muted)] hover:text-[var(--fg)] aria-pressed:bg-[rgba(242,245,250,0.07)] aria-pressed:text-[var(--fg)] aria-pressed:shadow-[inset_0_0_0_1px_rgba(242,245,250,0.1)]"
              >
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: x.tint, opacity: 0.4 + x.alpha * 2 }} />
                  {x.name}
                </span>
                <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums">{x.er}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <dl aria-live="polite" className="m-0 grid grid-cols-2 gap-[var(--space-3)]">
        {out.map((o) => (
          <div key={o.label} className="flex min-w-0 flex-col gap-[var(--space-2)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-[var(--space-4)]">
            <dt className="label-muted">{o.label}</dt>
            <dd className="m-0 whitespace-nowrap text-[var(--fg)]" style={{ fontFamily: "var(--font-display)", fontSize: "clamp(24px,2.6vw,32px)", fontWeight: 600, letterSpacing: "var(--track-heading)", lineHeight: "var(--lh-heading)", fontVariantNumeric: "tabular-nums" }}>
              {o.value} <span className="accent text-[0.6em]">{o.unit}</span>
            </dd>
          </div>
        ))}
      </dl>

      <p aria-live="polite" className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--gold-soft)] sm:flex-row sm:gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-3)] text-[16px] leading-[1.55] text-[var(--fg)]">
        <span className="label shrink-0 pt-[3px] text-[var(--gold)]">What changed</span>
        <span>{changed}</span>
      </p>
      </div>
    </div>
  );
}
