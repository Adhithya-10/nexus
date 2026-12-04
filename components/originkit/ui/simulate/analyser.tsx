"use client";
import { useId, useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { response, sample, si, squarePeak, type Shape } from "./rc-math";

/* RC low-pass filter analyser: schematic + controls, a two-channel scope in steady state, and the Bode plot.
   Scope: 10 × 8 div, viewBox 1000 × 800, window = 2 periods.  Bode: log f 10 Hz–100 kHz, +3 to −40 dB. */

const R_VALUES = [100, 470, 1e3, 2.2e3, 4.7e3, 10e3];
const R_LABELS = ["100 Ω", "470 Ω", "1 kΩ", "2.2 kΩ", "4.7 kΩ", "10 kΩ"];
const C_VALUES = [10e-9, 47e-9, 100e-9, 220e-9, 1e-6];
const C_LABELS = ["10 nF", "47 nF", "100 nF", "220 nF", "1 µF"];
const VDIV = [0.1, 0.2, 0.5, 1, 2];
const CH1 = "#22d3ee";
const CH2 = "#d4a64a";
const W = 1000, H = 800, DIV = 100, CY = H / 2;
const BW = 1000, BH = 400, DB_TOP = 3, DB_BOT = -40;

const sliderToF = (v: number) => Number(Math.pow(10, 1 + (4 * v) / 1000).toPrecision(3));
const fToSlider = (f: number) => Math.round(((Math.log10(f) - 1) / 4) * 1000);
const deg = (rad: number) => (rad * 180) / Math.PI;
const bx = (f: number) => ((Math.log10(f) - 1) / 4) * BW;
const by = (db: number) => ((DB_TOP - Math.max(DB_BOT, Math.min(DB_TOP, db))) / (DB_TOP - DB_BOT)) * BH;
const py = (phDeg: number) => (-phDeg / 90) * BH; // 0° top, −90° bottom
const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;

type Part = "R" | "C" | "CH1" | "CH2" | null;
const CAPTION: Record<Exclude<Part, null>, string> = {
  R: "R limits the current that charges C. Larger R, slower filter.",
  C: "C stores charge; its reactance 1/(ωC) falls as frequency rises, shunting highs to ground.",
  CH1: "CH1 probes the input, Vin, straight from the generator.",
  CH2: "CH2 probes Vout across C: the filtered, delayed signal.",
};

function Schematic({ R, C, hover, setHover }: { R: number; C: number; hover: Part; setHover: (p: Part) => void }) {
  const hl = (p: Part, base: string) => (hover === p ? "#f2f5fa" : base);
  const part = (p: Exclude<Part, null>, label: string) => ({
    tabIndex: 0,
    role: "button" as const,
    "aria-label": `${label}. ${CAPTION[p]}`,
    onPointerEnter: () => setHover(p),
    onPointerLeave: () => setHover(null),
    onFocus: () => setHover(p),
    onBlur: () => setHover(null),
    style: { cursor: "help", outline: "none" },
  });
  const wire = "rgba(154,164,182,0.7)";
  return (
    <svg viewBox="0 0 340 210" className="mx-auto block h-auto w-full max-w-[420px]" role="group" aria-label={`Schematic: input source through resistor R ${si(R, "Ω")} to the output node, capacitor C ${si(C, "F")} from the output to ground. CH1 probes Vin, CH2 probes Vout.`}>
      <g fill="none" stroke={wire} strokeWidth="1.5" strokeLinecap="round">
        <path d="M40 70 V40 H110 M190 40 H300 M240 40 V95 M240 115 V160 M40 110 V160 H240" />
        <path d="M232 160 H248 M235 166 H245 M238 172 H242" />
      </g>
      {/* source */}
      <circle cx="40" cy="90" r="20" fill="#03060c" stroke={wire} strokeWidth="1.5" />
      <path d="M28 90 q6 -10 12 0 t12 0" fill="none" stroke={CH1} strokeWidth="1.5" />
      <text x="40" y="132" textAnchor="middle" fill="#9aa4b6" fontSize="13" fontFamily="ui-monospace,monospace">Vin</text>
      {/* resistor, IEC body */}
      <g {...part("R", `Resistor R, ${si(R, "Ω")}`)}>
        <rect x="104" y="22" width="92" height="40" fill="transparent" />
        <rect x="110" y="31" width="80" height="18" rx="2" fill={hover === "R" ? "rgba(34,211,238,0.1)" : "#03060c"} stroke={hl("R", "#9aa4b6")} strokeWidth="1.5" />
        <text x="150" y="20" textAnchor="middle" fill={hl("R", "#c9d1de")} fontSize="14" fontFamily="ui-monospace,monospace">R {si(R, "Ω")}</text>
      </g>
      {/* capacitor */}
      <g {...part("C", `Capacitor C, ${si(C, "F")}`)}>
        <rect x="214" y="86" width="100" height="38" fill="transparent" />
        <path d="M222 95 H258 M222 115 H258" stroke={hl("C", "#9aa4b6")} strokeWidth="2.5" />
        <text x="266" y="110" fill={hl("C", "#c9d1de")} fontSize="14" fontFamily="ui-monospace,monospace">C {si(C, "F")}</text>
      </g>
      <circle cx="240" cy="40" r="3.5" fill="#f2f5fa" />
      <text x="300" y="30" textAnchor="end" fill="#9aa4b6" fontSize="13" fontFamily="ui-monospace,monospace">Vout</text>
      {/* probes */}
      <g {...part("CH1", "Probe CH1 at Vin")}>
        <rect x="46" y="0" width="56" height="44" fill="transparent" />
        <path d="M70 40 L70 22" stroke={CH1} strokeWidth="2" opacity={hover === "CH1" ? 1 : 0.85} />
        <rect x="52" y="4" width="36" height="18" rx="9" fill={hover === "CH1" ? CH1 : "#03060c"} stroke={CH1} />
        <text x="70" y="17" textAnchor="middle" fill={hover === "CH1" ? "#03141a" : CH1} fontSize="11" fontWeight="600" fontFamily="ui-monospace,monospace">CH1</text>
        <circle cx="70" cy="40" r="3" fill={CH1} />
      </g>
      <g {...part("CH2", "Probe CH2 at Vout")}>
        <rect x="282" y="34" width="56" height="60" fill="transparent" />
        <path d="M300 40 L310 58" stroke={CH2} strokeWidth="2" />
        <rect x="292" y="58" width="36" height="18" rx="9" fill={hover === "CH2" ? CH2 : "#03060c"} stroke={CH2} />
        <text x="310" y="71" textAnchor="middle" fill={hover === "CH2" ? "#1a1204" : CH2} fontSize="11" fontWeight="600" fontFamily="ui-monospace,monospace">CH2</text>
        <circle cx="300" cy="40" r="3" fill={CH2} />
      </g>
      <text x="240" y="196" textAnchor="middle" fill="#9aa4b6" fontSize="12" fontFamily="ui-monospace,monospace">GND</text>
    </svg>
  );
}

function Readout({ k, v, color = "var(--fg)" }: { k: ReactNode; v: string; color?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-[2px] bg-[#03060c] px-[var(--space-3)] py-[var(--space-2)]">
      <dt className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.06em] text-[var(--muted)]">{k}</dt>
      <dd className="m-0 font-[family-name:var(--font-mono)] text-[15px] tabular-nums whitespace-nowrap" style={{ color }}>{v}</dd>
    </div>
  );
}

export default function Analyser() {
  const [shape, setShape] = useState<Shape>("sine");
  const [fs, setFs] = useState(500); // 1 kHz
  const [ri, setRi] = useState(2);
  const [ci, setCi] = useState(2);
  const [amp, setAmp] = useState(1);
  const [hover, setHover] = useState<Part>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const f = sliderToF(fs);
  const R = R_VALUES[ri], C = C_VALUES[ci];
  const tau = R * C;
  const fc = 1 / (2 * Math.PI * tau);
  const { mag, phase, db } = response(f, tau);
  const T = 1 / f;
  const win = 2 * T;
  const vpk2 = shape === "sine" ? amp * mag : squarePeak(amp, f, tau);
  const rise = 2.197 * tau;
  const vdiv = VDIV.find((v) => amp / v <= 3.5) ?? 2;

  const traces = useMemo(() => {
    const y = (v: number) => CY - (v / vdiv) * DIV;
    const a: string[] = [], b: string[] = [];
    if (shape === "sine") {
      const n = 600;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * win;
        const s = sample("sine", amp, f, tau, t);
        a.push(pt((t / win) * W, y(s.vin)));
        b.push(pt((t / win) * W, y(s.vout)));
      }
    } else {
      // Square: exact edges for CH1; CH2 sampled densely just after each edge, where the exponential is steepest.
      const half = T / 2, n = 160;
      for (let k = 0; k < 4; k++) {
        const t0 = k * half, lvl = k % 2 ? -amp : amp;
        a.push(pt((t0 / win) * W, y(-lvl)), pt((t0 / win) * W, y(lvl)));
        for (let i = 0; i <= n; i++) {
          const t = t0 + half * Math.pow(i / n, 2.2) * (i === n ? 0.999999 : 1);
          b.push(pt((t / win) * W, y(sample("square", amp, f, tau, t).vout)));
        }
      }
      a.push(pt(W, y(-amp)));
    }
    return { ch1: a.join(" "), ch2: b.join(" ") };
  }, [shape, amp, f, tau, win, T, vdiv]);

  const bode = useMemo(() => {
    const m: string[] = [], p: string[] = [];
    for (let i = 0; i <= 400; i++) {
      const fr = Math.pow(10, 1 + (4 * i) / 400);
      const r = response(fr, tau);
      m.push(pt(bx(fr), by(r.db)));
      p.push(pt(bx(fr), py(deg(r.phase))));
    }
    return { mag: m.join(" "), phase: p.join(" ") };
  }, [tau]);

  const cur = cursor === null ? null : { t: cursor * win, ...sample(shape, amp, f, tau, cursor * win) };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCursor(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };

  const grid: ReactNode[] = [];
  const g1 = "rgba(154,164,182,0.12)", g2 = "rgba(154,164,182,0.3)";
  for (let i = 1; i < 10; i++) grid.push(<line key={`v${i}`} x1={i * DIV} y1={0} x2={i * DIV} y2={H} stroke={i === 5 ? g2 : g1} vectorEffect="non-scaling-stroke" />);
  for (let j = 1; j < 8; j++) grid.push(<line key={`h${j}`} x1={0} y1={j * DIV} x2={W} y2={j * DIV} stroke={j === 4 ? g2 : g1} vectorEffect="non-scaling-stroke" />);
  for (let i = 1; i < 50; i++) if (i % 5) grid.push(<line key={`t${i}`} x1={i * 20} y1={CY - 6} x2={i * 20} y2={CY + 6} stroke={g2} vectorEffect="non-scaling-stroke" />);

  const fcIn = fc >= 10 && fc <= 1e5;
  const ratio = mag.toFixed(3);
  const phaseDeg = deg(phase);
  const summary = `At ${si(f, "Hz")}, ${shape} input ${si(amp, "V")} peak: τ ${si(tau, "s")}, cutoff ${si(fc, "Hz")}, gain ${db.toFixed(2)} dB (${ratio}), phase ${phaseDeg.toFixed(1)}°, CH2 peak ${si(vpk2, "V")}${shape === "square" ? `, rise time ${si(rise, "s")}` : ""}.`;

  const fid = `sim-f-${uid}`, rid = `sim-r-${uid}`, cid = `sim-c-${uid}`, aid = `sim-a-${uid}`;
  const tag = "absolute rounded-[var(--radius-xs)] bg-[rgba(3,6,11,0.78)] px-[6px] py-[2px] font-[family-name:var(--font-mono)] text-[11px] leading-[1.4] sm:text-[12px]";

  return (
    <div className="instrument overflow-hidden">
      {/* bezel */}
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] sm:px-[var(--space-5)]">
        <h3 className="text-[18px] sm:text-[var(--text-h3)]">RC low-pass filter analyser</h3>
        <span className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--muted)]">Analytic steady-state solution · first-order RC</span>
      </div>

      <div className="grid gap-[var(--space-5)] p-[var(--space-4)] sm:p-[var(--space-5)] lg:grid-cols-12">
        {/* left: schematic + controls */}
        <div className="flex min-w-0 flex-col gap-[var(--space-5)] lg:col-span-4">
          <div className="screen p-[var(--space-3)]">
            <Schematic R={R} C={C} hover={hover} setHover={setHover} />
            <p className="min-h-[3.2em] px-[var(--space-1)] pt-[var(--space-2)] text-[14px] leading-[1.5] text-[var(--muted)]" aria-live="polite">
              {hover ? CAPTION[hover] : "Hover or focus R, C or a probe to see what it does."}
            </p>
          </div>

          <div className="flex flex-col gap-[var(--space-2)]">
            <span id={`sim-w-${uid}`} className="label-muted">Input shape</span>
            <div role="group" aria-labelledby={`sim-w-${uid}`} className="nx-seg self-start">
              {(["sine", "square"] as const).map((s) => (
                <button key={s} type="button" aria-pressed={shape === s} onClick={() => setShape(s)}>{s}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-col">
            <div className="flex items-baseline justify-between">
              <label htmlFor={fid} className="label-muted">Frequency f</label>
              <span className="font-[family-name:var(--font-mono)] text-[15px] text-[var(--accent)]">{si(f, "Hz")}</span>
            </div>
            <input id={fid} type="range" className="nx-range" min={0} max={1000} step={5} value={fs} aria-valuetext={si(f, "Hz")} onChange={(e) => setFs(+e.target.value)} />
            <div aria-hidden="true" className="flex justify-between font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]"><span>10 Hz</span><span>1 kHz</span><span>100 kHz</span></div>
          </div>

          <div className="grid grid-cols-2 gap-[var(--space-3)]">
            <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
              <label htmlFor={rid} className="label-muted">Resistor R</label>
              <select id={rid} className="nx-field" value={ri} onChange={(e) => setRi(+e.target.value)}>
                {R_LABELS.map((l, i) => <option key={l} value={i}>{l}</option>)}
              </select>
            </div>
            <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
              <label htmlFor={cid} className="label-muted">Capacitor C</label>
              <select id={cid} className="nx-field" value={ci} onChange={(e) => setCi(+e.target.value)}>
                {C_LABELS.map((l, i) => <option key={l} value={i}>{l}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-col">
            <div className="flex items-baseline justify-between">
              <label htmlFor={aid} className="label-muted">Amplitude A (peak)</label>
              <span className="font-[family-name:var(--font-mono)] text-[15px] text-[var(--accent)]">{amp.toFixed(1)} V</span>
            </div>
            <input id={aid} type="range" className="nx-range" min={0.5} max={5} step={0.1} value={amp} aria-valuetext={`${amp.toFixed(1)} volts`} onChange={(e) => setAmp(Math.round(+e.target.value * 10) / 10)} />
          </div>

          <div className="flex flex-wrap gap-[var(--space-2)]">
            <button type="button" className="btn btn-ghost h-10 px-4 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.1em]" onClick={() => setFs(Math.max(0, Math.min(1000, fToSlider(fc))))}>
              SET f = fc
            </button>
            <button type="button" className="btn btn-ghost h-10 px-4 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.1em]" onClick={() => { setShape("sine"); setFs(500); setRi(2); setCi(2); setAmp(1); }}>
              RESET
            </button>
          </div>
        </div>

        {/* right: scope over bode */}
        <div className="flex min-w-0 flex-col gap-[var(--space-4)] lg:col-span-8">
          <div className="screen relative aspect-[10/8] w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="absolute inset-0 h-full w-full touch-pan-y"
              role="img"
              aria-label={`Oscilloscope, two periods: CH1 ${shape} input ${si(amp, "V")} peak at ${si(f, "Hz")}; CH2 output ${si(vpk2, "V")} peak${shape === "sine" ? `, lagging by ${(-phaseDeg).toFixed(1)}°` : `, exponential edges with τ ${si(tau, "s")}`}.`}
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setCursor(null)}
            >
              <defs><clipPath id={`sim-clip-${uid}`}><rect width={W} height={H} /></clipPath></defs>
              <g strokeWidth="1" shapeRendering="crispEdges">{grid}</g>
              <g clipPath={`url(#sim-clip-${uid})`} fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke">
                <polyline points={traces.ch1} stroke={CH1} strokeWidth="5" opacity="0.12" vectorEffect="non-scaling-stroke" />
                <polyline points={traces.ch1} stroke="#7ee8f7" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
                <polyline points={traces.ch2} stroke={CH2} strokeWidth="5" opacity="0.14" vectorEffect="non-scaling-stroke" />
                <polyline points={traces.ch2} stroke="#e8c27a" strokeWidth="1.9" vectorEffect="non-scaling-stroke" />
              </g>
              {cur && (
                <g>
                  <line x1={cursor! * W} x2={cursor! * W} y1={0} y2={H} stroke="rgba(242,245,250,0.55)" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
                  <circle cx={cursor! * W} cy={CY - (cur.vin / vdiv) * DIV} r="7" fill={CH1} />
                  <circle cx={cursor! * W} cy={CY - (cur.vout / vdiv) * DIV} r="7" fill={CH2} />
                </g>
              )}
            </svg>
            <span className={`${tag} top-[6px] left-[6px]`}>
              <span style={{ color: CH1 }}>CH1</span> <span style={{ color: CH2 }}>CH2</span> <span className="text-[var(--fg)]">{si(vdiv, "V")}/div</span>
            </span>
            <span className={`${tag} top-[6px] right-[6px] text-[var(--fg)]`}>{si(win / 10, "s")}/div</span>
            <span className={`${tag} bottom-[6px] left-[6px] text-[var(--muted)]`}>
              {cur ? (
                <>t <span className="text-[var(--fg)]">{si(cur.t, "s")}</span> · <span style={{ color: CH1 }}>{si(cur.vin, "V")}</span> · <span style={{ color: CH2 }}>{si(cur.vout, "V")}</span></>
              ) : (
                "Point at the screen for a cursor"
              )}
            </span>
          </div>

          {/* measure bar */}
          <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
            <Readout k="τ = RC" v={si(tau, "s")} />
            <Readout k="fc" v={si(fc, "Hz")} color="var(--accent)" />
            <Readout k="|H| at f" v={`${db.toFixed(2)} dB · ${ratio}`} />
            <Readout k="Phase φ" v={`${phaseDeg.toFixed(1)}°`} />
            <Readout k="CH1 Vpk" v={si(amp, "V")} color={CH1} />
            <Readout k="CH2 Vpk" v={si(vpk2, "V")} color={CH2} />
            <Readout k="Rise 10–90%" v={shape === "square" ? si(rise, "s") : "square only"} />
            <Readout k="Period T" v={si(T, "s")} />
          </dl>
          <p className="sr-only" aria-live="polite">{summary}</p>

          {/* bode */}
          <div className="screen flex flex-col gap-[var(--space-2)] p-[var(--space-3)] sm:p-[var(--space-4)]">
            <div className="flex flex-wrap items-center justify-between gap-[var(--space-2)] font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">
              <span className="tracking-[0.1em] uppercase">Bode · |H(f)|</span>
              <span className="flex gap-[var(--space-3)]">
                <span><span aria-hidden="true" className="mr-1 inline-block h-[2px] w-4 align-middle" style={{ background: CH2 }} />Magnitude</span>
                <span><span aria-hidden="true" className="mr-1 inline-block h-[2px] w-4 align-middle bg-[var(--accent-2)]" />Phase</span>
              </span>
            </div>
            <div className="relative">
              <svg viewBox={`0 0 ${BW} ${BH}`} className="block h-auto w-full" role="img" aria-label={`Bode plot from 10 hertz to 100 kilohertz: flat to the cutoff at ${si(fc, "Hz")} (−3 dB), then falling 20 dB per decade; phase from 0° to −90°. Cursor at ${si(f, "Hz")}: ${db.toFixed(2)} dB.`}>
                <g>
                  {[1, 2, 3, 4].flatMap((d) => [2, 3, 4, 5, 6, 7, 8, 9].map((m) => Math.log10(m) + d)).filter((l) => l < 5).map((l) => (
                    <line key={l} x1={((l - 1) / 4) * BW} x2={((l - 1) / 4) * BW} y1={0} y2={BH} stroke="rgba(154,164,182,0.07)" vectorEffect="non-scaling-stroke" />
                  ))}
                  {[1, 2, 3].map((d) => <line key={`d${d}`} x1={(d / 4) * BW} x2={(d / 4) * BW} y1={0} y2={BH} stroke="rgba(154,164,182,0.24)" vectorEffect="non-scaling-stroke" />)}
                  {[0, -10, -20, -30].map((v) => <line key={`g${v}`} x1={0} x2={BW} y1={by(v)} y2={by(v)} stroke={v === 0 ? "rgba(154,164,182,0.3)" : "rgba(154,164,182,0.12)"} vectorEffect="non-scaling-stroke" />)}
                </g>
                <line x1={0} x2={BW} y1={by(-3)} y2={by(-3)} stroke={CH1} strokeOpacity="0.35" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
                <polyline points={bode.phase} fill="none" stroke="#6366f1" strokeWidth="1.4" opacity="0.9" vectorEffect="non-scaling-stroke" />
                <polyline points={bode.mag} fill="none" stroke={CH2} strokeWidth="5" opacity="0.14" vectorEffect="non-scaling-stroke" />
                <polyline points={bode.mag} fill="none" stroke="#e8c27a" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                {fcIn && (
                  <g>
                    <line x1={bx(fc)} x2={bx(fc)} y1={0} y2={BH} stroke={CH1} strokeOpacity="0.5" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
                    <circle cx={bx(fc)} cy={by(-3)} r="7" fill="#03060c" stroke={CH1} strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  </g>
                )}
                <line x1={bx(f)} x2={bx(f)} y1={0} y2={BH} stroke="rgba(242,245,250,0.6)" vectorEffect="non-scaling-stroke" />
                {db >= DB_BOT && <circle cx={bx(f)} cy={by(db)} r="8" fill="#f2f5fa" />}
              </svg>
              {[0, -20].map((v) => (
                <span key={v} aria-hidden="true" className="absolute left-[4px] -translate-y-full font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]" style={{ top: `${(by(v) / BH) * 100}%` }}>{v} dB</span>
              ))}
              {fcIn && (
                <span aria-hidden="true" className="absolute top-[4px] font-[family-name:var(--font-mono)] text-[11px] whitespace-nowrap text-[var(--accent)]" style={{ left: `${(bx(fc) / BW) * 100}%`, transform: bx(fc) > BW * 0.75 ? "translateX(calc(-100% - 6px))" : "translateX(6px)" }}>
                  −3 dB · fc {si(fc, "Hz")}
                </span>
              )}
            </div>
            <div aria-hidden="true" className="relative h-4 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
              {["10", "100", "1k", "10k", "100k"].map((l, i) => (
                <span key={l} className="absolute top-0" style={{ left: `${i * 25}%`, transform: i === 0 ? "none" : i === 4 ? "translateX(-100%)" : "translateX(-50%)" }}>{l}{i === 4 ? " Hz" : ""}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="border-t border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)] font-[family-name:var(--font-mono)] text-[12px] leading-[1.7] break-words text-[var(--muted)] sm:px-[var(--space-5)] sm:text-[13px]">
        τ = RC · fc = 1/(2πRC) · |H| = 1/√(1+(ωτ)²) · φ = −atan(ωτ) · square: Vpk = A·tanh(T/4τ), v(t) = A − (A+Vpk)e<sup>−t/τ</sup>, t<sub>r</sub> = 2.197τ
      </p>
    </div>
  );
}
