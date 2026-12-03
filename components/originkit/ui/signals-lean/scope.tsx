"use client";
import { useId, useMemo, useState, type ReactNode } from "react";

/* A triggered digital oscilloscope, drawn to scale.
   Screen: 10 × 8 divisions, 100 user units per division (viewBox 1000 × 800).
   Time window  Tw = 10 · (time/div);   x(t) = t / Tw · 1000
   Vertical     y(v) = 400 − v / (V/div) · 100   (clipped at the screen edge)
   Trigger      CH1 rising edge at 0 V, placed at the left edge (t = 0), so the trace is stable.
   Cycles drawn = f · Tw exactly. */

const SHAPES = ["Sine", "Square", "Triangle"] as const;
type Shape = (typeof SHAPES)[number];

// E12 steps per decade, 10 Hz to 1 kHz.
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
const FREQS = [...E12, ...E12.map((v) => v * 10), 1000];
const TDIV_MS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50];
const VDIV = [0.1, 0.2, 0.5, 1, 2, 5];
const RMS: Record<Shape, number> = { Sine: Math.SQRT1_2, Square: 1, Triangle: 1 / Math.sqrt(3) };

const W = 1000, H = 800, DIV = 100, CY = H / 2;

const fmtV = (v: number) => (v < 1 ? `${(v * 1000).toPrecision(3)} mV` : `${v.toPrecision(3)} V`);
const fmtT = (s: number) =>
  s < 1e-3 ? `${(s * 1e6).toPrecision(3)} µs` : s < 1 ? `${(s * 1e3).toPrecision(3)} ms` : `${s.toPrecision(3)} s`;
const fmtF = (f: number) => (f < 1000 ? `${f} Hz` : `${(f / 1000).toPrecision(3)} kHz`);
const fmtTdiv = (ms: number) => (ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms} ms`);
const fmtVdiv = (v: number) => (v < 1 ? `${Math.round(v * 1000)} mV` : `${v} V`);
const pt = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;

// Triangle with a rising zero crossing at phase 0: 0 → +1 at ¼, −1 at ¾, 0 at 1.
function tri(p: number) {
  const f = p - Math.floor(p);
  return f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4;
}

function trace(shape: Shape, f: number, A: number, tdivS: number, vdiv: number) {
  const Tw = 10 * tdivS;
  const x = (t: number) => (t / Tw) * W;
  const y = (v: number) => CY - (v / vdiv) * DIV;
  const pts: string[] = [];
  if (shape === "Sine") {
    const n = Math.min(16000, Math.max(800, Math.ceil(f * Tw * 64)));
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Tw;
      pts.push(pt(x(t), y(A * Math.sin(2 * Math.PI * f * t))));
    }
  } else if (shape === "Square") {
    // Exact edges: the rising edge sits on the trigger at t = 0, then one edge every half period.
    const half = 1 / (2 * f);
    let level = A;
    pts.push(pt(0, y(-A)), pt(0, y(A)));
    for (let k = 1; k * half < Tw; k++) {
      const xe = x(k * half);
      pts.push(pt(xe, y(level)));
      level = -level;
      pts.push(pt(xe, y(level)));
    }
    pts.push(pt(W, y(level)));
  } else {
    // Exact vertices: peaks at t = (¼ + k/2) / f.
    pts.push(pt(0, y(0)));
    for (let k = 0; (0.25 + k / 2) / f < Tw; k++) {
      pts.push(pt(x((0.25 + k / 2) / f), y(k % 2 ? -A : A)));
    }
    pts.push(pt(W, y(A * tri(f * Tw))));
  }
  return pts.join(" ");
}

// Auto set: ~2.5 cycles across the screen, peak-to-peak close to 6 divisions without leaving the screen.
function autoSet(f: number, A: number) {
  let ti = 0, best = Infinity;
  TDIV_MS.forEach((ms, i) => {
    const d = Math.abs(Math.log((f * 10 * ms) / 1000 / 2.5));
    if (d < best) { best = d; ti = i; }
  });
  let vi = VDIV.length - 1; best = Infinity;
  VDIV.forEach((v, i) => {
    const span = (2 * A) / v;
    if (span > 8) return;
    const d = Math.abs(Math.log(span / 6));
    if (d < best) { best = d; vi = i; }
  });
  return { ti, vi };
}

function Stepper({ label, value, onDown, onUp, downLabel, upLabel, atMin, atMax }: {
  label: string; value: string; onDown: () => void; onUp: () => void;
  downLabel: string; upLabel: string; atMin: boolean; atMax: boolean;
}) {
  const id = useId();
  const btn =
    "grid size-11 shrink-0 place-items-center text-[18px] leading-none text-[var(--fg)] transition-colors duration-[var(--dur-fast)] hover:bg-[rgba(34,211,238,0.08)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-[var(--space-2)]">
      <span id={id} className="label-muted">{label}</span>
      <div className="flex items-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)]">
        <button type="button" onClick={onDown} disabled={atMin} aria-label={downLabel} className={`${btn} border-r border-[var(--border)]`}>−</button>
        <output aria-live="polite" className="min-w-0 flex-1 text-center font-[family-name:var(--font-mono)] text-[14px] whitespace-nowrap text-[var(--accent)]">{value}</output>
        <button type="button" onClick={onUp} disabled={atMax} aria-label={upLabel} className={`${btn} border-l border-[var(--border)]`}>+</button>
      </div>
    </div>
  );
}

const STYLE = `
@media (prefers-reduced-motion: no-preference){
  .nxs-glow{animation:nxs-phosphor 5.5s ease-in-out infinite alternate;}
}
@keyframes nxs-phosphor{from{opacity:.1}to{opacity:.17}}
.nxs-range{-webkit-appearance:none;appearance:none;background:transparent;height:44px;width:100%;cursor:pointer;}
.nxs-range::-webkit-slider-runnable-track{height:2px;border-radius:2px;background:linear-gradient(90deg,var(--accent) var(--fill),var(--border) var(--fill));}
.nxs-range::-moz-range-track{height:2px;border-radius:2px;background:var(--border);}
.nxs-range::-moz-range-progress{height:2px;border-radius:2px;background:var(--accent);}
.nxs-range::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;margin-top:-8px;border-radius:50%;background:var(--fg);border:4px solid var(--surface);box-shadow:0 0 0 1px var(--accent);}
.nxs-range::-moz-range-thumb{width:10px;height:10px;border-radius:50%;background:var(--fg);border:4px solid var(--surface);box-shadow:0 0 0 1px var(--accent);}
.nxs-range:focus-visible{outline:none;}
.nxs-range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 1px var(--accent),0 0 0 4px rgba(34,211,238,.35);}
.nxs-range:focus-visible::-moz-range-thumb{box-shadow:0 0 0 1px var(--accent),0 0 0 4px rgba(34,211,238,.35);}
`;

export default function Scope() {
  const [shape, setShape] = useState<Shape>("Sine");
  const [fi, setFi] = useState(FREQS.indexOf(100));
  const [amp, setAmp] = useState(3);
  const [ti, setTi] = useState(TDIV_MS.indexOf(2));
  const [vi, setVi] = useState(VDIV.indexOf(1));
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clipId = `nxs-clip-${uid}`;

  const f = FREQS[fi];
  const tdivMs = TDIV_MS[ti];
  const tdivS = tdivMs / 1000;
  const vdiv = VDIV[vi];
  const windowS = 10 * tdivS;
  const cycles = f * windowS;
  const clipped = amp / vdiv > 4;

  const points = useMemo(() => trace(shape, f, amp, tdivS, vdiv), [shape, f, amp, tdivS, vdiv]);

  const vpp = 2 * amp;
  const vrms = amp * RMS[shape];
  const period = 1 / f;

  const auto = () => {
    const r = autoSet(f, amp);
    setTi(r.ti);
    setVi(r.vi);
  };

  const gridLines: ReactNode[] = [];
  for (let i = 1; i < 10; i++) if (i !== 5) gridLines.push(<line key={`v${i}`} x1={i * DIV} y1={0} x2={i * DIV} y2={H} vectorEffect="non-scaling-stroke" />);
  for (let j = 1; j < 8; j++) if (j !== 4) gridLines.push(<line key={`h${j}`} x1={0} y1={j * DIV} x2={W} y2={j * DIV} vectorEffect="non-scaling-stroke" />);
  const ticks: ReactNode[] = [];
  for (let i = 1; i < 50; i++) if (i % 5) ticks.push(<line key={`tx${i}`} x1={i * 20} y1={CY - 7} x2={i * 20} y2={CY + 7} vectorEffect="non-scaling-stroke" />);
  for (let j = 1; j < 40; j++) if (j % 5) ticks.push(<line key={`ty${j}`} x1={W / 2 - 7} y1={j * 20} x2={W / 2 + 7} y2={j * 20} vectorEffect="non-scaling-stroke" />);

  const fId = `nxs-f-${uid}`, aId = `nxs-a-${uid}`;
  const corner = "absolute flex flex-col gap-[2px] rounded-[var(--radius-xs)] bg-[rgba(3,6,11,0.72)] px-[6px] py-[3px] font-[family-name:var(--font-mono)] text-[11px] leading-[1.35] sm:text-[12px]";
  const k = "text-[var(--muted)]";
  const v = "text-[var(--accent)]";

  return (
    <div
      className="relative overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] sm:p-[var(--space-5)]"
      style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06), 0 40px 80px -48px rgba(0,0,0,0.9)" }}
    >
      <style>{STYLE}</style>

      {/* bezel header */}
      <div className="mb-[var(--space-3)] flex items-center justify-between gap-[var(--space-3)] px-[var(--space-1)] font-[family-name:var(--font-mono)] text-[11px] tracking-[0.14em] sm:mb-[var(--space-4)] sm:text-[12px]">
        <span className="text-[var(--muted)]">NEXUS · SCOPE</span>
        <span className="flex items-center gap-[var(--space-4)]">
          <span className="flex items-center gap-[var(--space-2)] text-[var(--accent)]">
            <span aria-hidden="true" className="size-[6px] rounded-full bg-[var(--accent)]" />CH1
          </span>
          <span className="text-[var(--muted)]">TRIG’D</span>
        </span>
      </div>

      <div className="grid gap-[var(--space-4)] lg:grid-cols-[minmax(0,1fr)_288px] lg:gap-[var(--space-5)]">
        {/* screen */}
        <div className="flex min-w-0 flex-col gap-[var(--space-3)]">
          <div
            className="relative aspect-[10/8] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]"
            style={{ background: "radial-gradient(120% 90% at 50% 45%, #07101c 0%, #03060b 100%)", boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.6), inset 0 12px 40px rgba(0,0,0,0.55)" }}
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="absolute inset-0 h-full w-full"
              role="img"
              aria-label={`${shape} wave on channel 1: ${fmtF(f)}, ${fmtV(amp)} peak, ${fmtTdiv(tdivMs)} per division, ${fmtVdiv(vdiv)} per division, ${cycles.toPrecision(3)} cycles on screen${clipped ? ", clipped at the screen edge" : ""}.`}
            >
              <defs>
                <clipPath id={clipId}><rect x="0" y="0" width={W} height={H} /></clipPath>
              </defs>
              <g stroke="rgba(154,164,182,0.12)" strokeWidth="1" shapeRendering="crispEdges">{gridLines}</g>
              <g stroke="rgba(154,164,182,0.3)" strokeWidth="1" shapeRendering="crispEdges">
                <line x1={W / 2} y1={0} x2={W / 2} y2={H} vectorEffect="non-scaling-stroke" />
                <line x1={0} y1={CY} x2={W} y2={CY} vectorEffect="non-scaling-stroke" />
                {ticks}
              </g>
              <g clipPath={`url(#${clipId})`} fill="none" strokeLinejoin="round" strokeLinecap="round">
                <polyline className="nxs-glow" points={points} style={{ stroke: "var(--accent)" }} strokeWidth="5" opacity="0.14" vectorEffect="non-scaling-stroke" />
                <polyline points={points} stroke="#7ee8f7" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
              </g>
            </svg>

            {/* trigger level marker (0 V, rising edge) */}
            <span aria-hidden="true" className="absolute top-1/2 left-0 -translate-y-1/2 rounded-r-[3px] bg-[var(--accent)] px-[3px] font-[family-name:var(--font-mono)] text-[10px] leading-[14px] font-semibold text-[var(--accent-fg)]">T▸</span>

            <dl className={`${corner} top-[6px] left-[6px] m-0`}>
              <div className="flex gap-[6px]"><dt className="font-semibold text-[var(--accent)]">CH1</dt><dd className="m-0 text-[var(--fg)]">{fmtVdiv(vdiv)}/div</dd></div>
            </dl>
            <dl className={`${corner} top-[6px] right-[6px] m-0 items-end`}>
              <div className="flex gap-[6px]"><dt className={k}>H</dt><dd className={`m-0 ${v}`}>{fmtTdiv(tdivMs)}/div</dd></div>
              <div className="flex gap-[6px]"><dt className={k}>Trig</dt><dd className="m-0 text-[var(--fg)]">↑ 0 V</dd></div>
            </dl>
            <dl className={`${corner} bottom-[6px] left-[6px] m-0`}>
              <div className="flex gap-[6px]"><dt className={k}>f</dt><dd className={`m-0 ${v}`}>{fmtF(f)}</dd></div>
              <div className="flex gap-[6px]"><dt className={k}>T</dt><dd className={`m-0 ${v}`}>{fmtT(period)}</dd></div>
            </dl>
            <dl className={`${corner} right-[6px] bottom-[6px] m-0 items-end`}>
              <div className="flex gap-[6px]"><dt className={k}>Vpp</dt><dd className={`m-0 ${v}`}>{fmtV(vpp)}</dd></div>
              <div className="flex gap-[6px]"><dt className={k}>Vrms</dt><dd className={`m-0 ${v}`}>{fmtV(vrms)}</dd></div>
            </dl>

            {clipped && (
              <span className="absolute top-[6px] left-1/2 -translate-x-1/2 rounded-[var(--radius-xs)] border border-[rgba(99,102,241,0.6)] bg-[rgba(12,18,32,0.9)] px-[6px] py-[2px] font-[family-name:var(--font-mono)] text-[11px] tracking-[0.1em] text-[var(--fg)]">
                CLIPPED
              </span>
            )}
          </div>

          <p className="px-[var(--space-1)] font-[family-name:var(--font-mono)] text-[12px] leading-[1.6] text-[var(--muted)]">
            Window <span className="text-[var(--fg)]">{fmtT(windowS)}</span> = 10 div × {fmtTdiv(tdivMs)}
            <span aria-hidden="true"> · </span><span className="sr-only">, </span>
            <span className="text-[var(--fg)]">{cycles.toPrecision(3)}</span> cycles on screen
            <span aria-hidden="true"> · </span><span className="sr-only">, </span>
            Peak {(amp / vdiv).toPrecision(3)} div
          </p>
        </div>

        {/* controls */}
        <div className="flex flex-col gap-[var(--space-5)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[rgba(5,8,15,0.55)] p-[var(--space-4)]">
          <div role="group" aria-labelledby={`nxs-w-${uid}`} className="flex flex-col gap-[var(--space-2)]">
            <span id={`nxs-w-${uid}`} className="label-muted">Waveform</span>
            <div className="grid grid-cols-3 gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] p-[3px]">
              {SHAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={s === shape}
                  onClick={() => setShape(s)}
                  className={`h-11 rounded-[6px] text-[14px] font-medium transition-colors duration-[var(--dur-fast)] ${s === shape ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col">
            <div className="flex items-baseline justify-between">
              <label htmlFor={fId} className="label-muted">Frequency</label>
              <span className="font-[family-name:var(--font-mono)] text-[14px] text-[var(--accent)]">{fmtF(f)}</span>
            </div>
            <input
              id={fId}
              type="range"
              min={0}
              max={FREQS.length - 1}
              step={1}
              value={fi}
              aria-valuetext={fmtF(f)}
              onChange={(e) => setFi(+e.target.value)}
              className="nxs-range"
              style={{ ["--fill" as string]: `${(fi / (FREQS.length - 1)) * 100}%` }}
            />
            <div aria-hidden="true" className="flex justify-between font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]"><span>10 Hz</span><span>100 Hz</span><span>1 kHz</span></div>
          </div>

          <div className="flex flex-col">
            <div className="flex items-baseline justify-between">
              <label htmlFor={aId} className="label-muted">Amplitude (peak)</label>
              <span className="font-[family-name:var(--font-mono)] text-[14px] text-[var(--accent)]">{amp.toFixed(1)} V</span>
            </div>
            <input
              id={aId}
              type="range"
              min={0.1}
              max={5}
              step={0.1}
              value={amp}
              aria-valuetext={`${amp.toFixed(1)} volts peak`}
              onChange={(e) => setAmp(Math.round(+e.target.value * 10) / 10)}
              className="nxs-range"
              style={{ ["--fill" as string]: `${((amp - 0.1) / 4.9) * 100}%` }}
            />
            <div aria-hidden="true" className="flex justify-between font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]"><span>0.1 V</span><span>5 V</span></div>
          </div>

          <div className="grid grid-cols-1 gap-[var(--space-4)] sm:grid-cols-2 lg:grid-cols-1">
            <Stepper
              label="Time / div"
              value={fmtTdiv(tdivMs)}
              onDown={() => setTi((i) => Math.max(0, i - 1))}
              onUp={() => setTi((i) => Math.min(TDIV_MS.length - 1, i + 1))}
              downLabel="Less time per division"
              upLabel="More time per division"
              atMin={ti === 0}
              atMax={ti === TDIV_MS.length - 1}
            />
            <Stepper
              label="Volts / div"
              value={fmtVdiv(vdiv)}
              onDown={() => setVi((i) => Math.max(0, i - 1))}
              onUp={() => setVi((i) => Math.min(VDIV.length - 1, i + 1))}
              downLabel="Fewer volts per division"
              upLabel="More volts per division"
              atMin={vi === 0}
              atMax={vi === VDIV.length - 1}
            />
          </div>

          <button type="button" onClick={auto} className="btn btn-ghost w-full font-[family-name:var(--font-mono)] text-[13px] tracking-[0.12em]">
            AUTO SET
          </button>
        </div>
      </div>
    </div>
  );
}
