"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";

const RATIOS: [number, number][] = [
  [1, 1],
  [1, 2],
  [3, 2],
  [3, 4],
  [5, 4],
];
const STEPS = 360;
const R = 84;

/* x = sin(a·t + δ), y = sin(b·t), one full period */
function lissajous(a: number, b: number, deg: number) {
  const d = (deg * Math.PI) / 180;
  let s = "";
  for (let k = 0; k <= STEPS; k++) {
    const t = (k / STEPS) * Math.PI * 2;
    const x = 100 + R * Math.sin(a * t + d);
    const y = 100 - R * Math.sin(b * t);
    s += `${k ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return s;
}

const GRID = [25, 50, 75, 125, 150, 175];

export default function Signal() {
  const [ratio, setRatio] = useState(2);
  const [phase, setPhase] = useState(90);
  const [touched, setTouched] = useState(false);
  const scope = useRef<HTMLDivElement>(null);
  const [a, b] = RATIOS[ratio];
  const shown = Math.round(phase) % 360;

  // Slow phase drift while untouched: gated by the page's motion gate, off with reduced motion.
  useEffect(() => {
    const el = scope.current;
    if (!el || touched) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (last && now - last >= 33) {
        const dt = now - last;
        setPhase((p) => (p + dt * 0.012) % 360); // 12° per second
        last = now;
      } else if (!last) last = now;
      raf = requestAnimationFrame(loop);
    };
    const run = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    };
    const halt = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gate = (window as any).originkitMotion;
    const stop: unknown = gate?.watch?.(el, ({ active }: { active: boolean }) => (active ? run() : halt()));
    if (typeof stop !== "function") run();
    return () => {
      halt();
      if (typeof stop === "function") stop();
    };
  }, [touched]);

  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" && e.buttons === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setTouched(true);
    setPhase(Math.round(f * 360));
  };

  return (
    <div className="flex flex-col gap-[var(--space-4)] @sm:flex-row @sm:items-start">
      <div
        ref={scope}
        onPointerMove={fromPointer}
        onPointerDown={fromPointer}
        className="relative aspect-square w-full cursor-ew-resize @sm:w-[54%] @sm:shrink-0 touch-pan-y overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)]"
      >
        <span aria-hidden="true" className="label-muted absolute left-3 top-3 text-[11px] leading-none">
          FIG. 03
        </span>
        <span aria-hidden="true" className="label-muted absolute right-3 top-3 text-[11px] leading-none">
          X–Y
        </span>
        <svg
          viewBox="0 0 200 200"
          className="block h-full w-full"
          fill="none"
          role="img"
          aria-label={`Lissajous figure, ratio ${a} to ${b}, phase ${shown} degrees`}
        >
          <g stroke="var(--border)" strokeWidth="1" vectorEffect="non-scaling-stroke">
            {GRID.map((g) => (
              <path key={`v${g}`} d={`M${g} 0V200`} vectorEffect="non-scaling-stroke" />
            ))}
            {GRID.map((g) => (
              <path key={`h${g}`} d={`M0 ${g}H200`} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
          <path d="M100 0V200M0 100H200" stroke="var(--muted)" strokeOpacity="0.35" vectorEffect="non-scaling-stroke" />
          <path
            d={lissajous(a, b, phase)}
            stroke="var(--accent)"
            strokeWidth="1.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            suppressHydrationWarning
          />
        </svg>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-3)]">
        <div role="group" aria-label="Frequency ratio a to b" className="grid grid-cols-5 gap-1">
          {RATIOS.map(([x, y], k) => (
            <button
              key={`${x}-${y}`}
              type="button"
              aria-pressed={k === ratio}
              aria-label={`Ratio ${x} to ${y}`}
              onClick={() => {
                setTouched(true);
                setRatio(k);
              }}
              className={`h-8 min-w-0 cursor-pointer px-0 rounded-[6px] border font-[family-name:var(--font-mono)] text-[13px] ${
                k === ratio
                  ? "border-[color-mix(in_oklab,var(--accent)_55%,var(--border))] text-[var(--fg)]"
                  : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]"
              }`}
            >
              {x}:{y}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-[var(--space-3)]">
          <span className="font-[family-name:var(--font-mono)] text-[13px] text-[var(--muted)]">δ</span>
          <input
            type="range"
            min={0}
            max={355}
            step={5}
            value={Math.round(phase / 5) * 5 % 360}
            aria-label="Phase δ in degrees"
            onChange={(e) => {
              setTouched(true);
              setPhase(Number(e.target.value));
            }}
            className="h-6 w-full min-w-0 cursor-pointer accent-[var(--accent)]"
          />
        </label>
        <p className="font-[family-name:var(--font-mono)] text-[13px] tabular-nums text-[var(--fg)]" aria-hidden="true">
          a:b = {a}:{b}, δ = {shown}°
        </p>
      </div>
    </div>
  );
}
