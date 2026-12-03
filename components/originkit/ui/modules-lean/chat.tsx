"use client";
import { useEffect, useRef, useState } from "react";

const Q = "My LED won't light.";
const A = "Measure across the LED. 0 V? Check polarity — the longer leg is the anode.";
const THINK = 22; // ticks of "thinking" before the reply types

/* Concept preview: types the reply once, when in view. Server HTML has the full text,
   screen readers always get the full text, and reduced motion shows it at once. */
export default function Chat() {
  const [n, setN] = useState(A.length);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let c = -THINK;
    let id: number | undefined;
    let done = false;
    setN(c);
    const halt = () => {
      if (id !== undefined) {
        window.clearInterval(id);
        id = undefined;
      }
    };
    const tick = () => {
      c += 1;
      setN(c);
      if (c >= A.length) {
        done = true;
        halt();
      }
    };
    const run = () => {
      if (!done && id === undefined) id = window.setInterval(tick, 28);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gate = (window as any).originkitMotion;
    const stop: unknown = gate?.watch?.(el, ({ active }: { active: boolean }) => (active ? run() : halt()));
    let io: IntersectionObserver | undefined;
    if (typeof stop !== "function") {
      io = new IntersectionObserver(
        ([e]) => {
          if (e?.isIntersecting) {
            run();
            io?.disconnect();
          }
        },
        { threshold: 0.5 },
      );
      io.observe(el);
    }
    return () => {
      halt();
      io?.disconnect();
      if (typeof stop === "function") stop();
    };
  }, []);

  const thinking = n < 0;
  const typing = n >= 0 && n < A.length;

  return (
    <div ref={root} className="flex flex-col gap-[var(--space-4)]">
      <ol className="m-0 flex list-none flex-col gap-[var(--space-4)] p-0" aria-label="Example exchange">
        <li className="flex justify-end">
          <p className="max-w-[85%] rounded-[var(--radius-md)] rounded-br-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface)] px-[var(--space-4)] py-[var(--space-3)] text-[length:var(--text-body)] text-[var(--fg)]">
            <span className="sr-only">You: </span>
            {Q}
          </p>
        </li>
        <li className="flex flex-col gap-[var(--space-2)] border-l border-[var(--accent-2)] pl-[var(--space-4)]">
          <span className="label-muted flex items-center gap-2" aria-hidden="true">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            NEXUS
          </span>
          <p className="relative text-[length:var(--text-body)] leading-[1.55] text-[var(--fg)]">
            <span className="sr-only">NEXUS: {A}</span>
            {/* reserves the reply's full height so typing never shifts the grid */}
            <span aria-hidden="true" className="invisible">
              {A}
            </span>
            <span aria-hidden="true" className="absolute inset-0">
              {thinking ? (
                <span className="inline-flex gap-1 pt-2">
                  <span className="nxm-dot h-1.5 w-1.5 rounded-full bg-[var(--muted)]" />
                  <span className="nxm-dot h-1.5 w-1.5 rounded-full bg-[var(--muted)] [animation-delay:150ms]" />
                  <span className="nxm-dot h-1.5 w-1.5 rounded-full bg-[var(--muted)] [animation-delay:300ms]" />
                </span>
              ) : (
                <>
                  {A.slice(0, n)}
                  {typing ? <span className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.15em] bg-[var(--accent)]" /> : null}
                </>
              )}
            </span>
          </p>
        </li>
      </ol>
    </div>
  );
}
