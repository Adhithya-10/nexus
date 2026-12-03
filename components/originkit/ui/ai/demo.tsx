"use client";

import { useEffect, useRef, useState } from "react";
import Singularity from "./singularity";
import { steps, transcript } from "./data";

const STEP_MS = 4000;
const ease = "var(--dur-med) var(--ease-out)";

export default function AiDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [shown, setShown] = useState(false);
  const running = inView && !paused;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setInView(e.isIntersecting);
      if (e.isIntersecting) setShown(true);
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % steps.length), STEP_MS);
    return () => clearTimeout(t);
  }, [running, active]);

  return (
    <div
      ref={rootRef}
      className={`reveal ${shown ? "in" : ""} grid gap-[var(--space-5)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-[var(--space-6)]`}
    >
      <style>{`@keyframes nx-ai-fill{from{transform:scaleY(0)}to{transform:scaleY(1)}}`}</style>

      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <ol className="m-0 flex h-full list-none flex-col gap-[var(--space-2)] p-0">
          {steps.map((s, i) => {
            const on = i === active;
            return (
              <li
                key={s.n}
                className={`relative flex flex-1 flex-col justify-center gap-[var(--space-2)] rounded-r-[var(--radius-md)] py-[var(--space-4)] pl-[var(--space-5)] pr-[var(--space-4)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${on ? "bg-[var(--surface)]" : "hover:bg-[var(--surface)]"}`}
                style={{ transition: `background-color var(--dur-fast) var(--ease-std)` }}
              >
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[2px] bg-[var(--border)]">
                  {on && (
                    <span
                      className="absolute inset-0 origin-top bg-[var(--accent)]"
                      style={running ? { animation: `nx-ai-fill ${STEP_MS}ms linear forwards` } : undefined}
                    />
                  )}
                </span>
                <h3 className="flex items-baseline gap-[var(--space-3)]">
                  <span className={on ? "label" : "label-muted"} aria-hidden="true">{s.n}</span>
                  <button
                    type="button"
                    aria-label={`Step ${s.n}: ${s.title}`}
                    aria-current={on ? "step" : undefined}
                    onClick={() => setActive(i)}
                    className={`cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] text-[length:inherit] tracking-[inherit] outline-none after:absolute after:inset-0 after:content-[''] ${on ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
                  >
                    {s.title}
                  </button>
                </h3>
                <p>{s.body}</p>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="relative isolate grid place-items-center overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--bg)] p-[var(--space-5)] md:p-[var(--space-7)]">
        <Singularity />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: "radial-gradient(ellipse at center, transparent 20%, var(--bg) 100%), linear-gradient(to top, var(--bg), transparent 55%)", opacity: 0.8 }}
        />
        <div
          className="glass relative flex w-full max-w-[34rem] flex-col gap-[var(--space-5)] rounded-[var(--radius-lg)] p-[var(--space-5)]"
          style={{ background: "color-mix(in srgb, var(--surface) 82%, transparent)", boxShadow: "0 24px 64px -24px var(--glow-indigo)" }}
        >
          <div className="flex items-center justify-between gap-[var(--space-3)]">
            <span className="label flex items-center gap-[var(--space-2)]">
              <span aria-hidden="true" className="size-[6px] rounded-[var(--radius-pill)] bg-[var(--accent)]" />
              NEXUS AI
            </span>
            <span className="label-muted">Arduino · pin 13</span>
          </div>

          <ul className="m-0 grid list-none gap-[var(--space-3)] p-0" aria-label="Example troubleshooting conversation" aria-live="polite">
            {transcript.map((m) => {
              const visible = active >= m.step;
              const you = m.from === "you";
              return (
                <li
                  key={m.text}
                  aria-hidden={!visible}
                  className={`flex max-w-[88%] flex-col gap-[var(--space-2)] rounded-[var(--radius-md)] border px-[var(--space-4)] py-[var(--space-3)] ${you ? "justify-self-end border-[var(--border)] bg-[var(--border)]" : "justify-self-start border-[var(--accent-2)] bg-[var(--bg)]"}`}
                  style={{
                    opacity: visible ? 1 : 0,
                    transform: visible ? "none" : "translateY(8px)",
                    transition: `opacity ${ease}, transform ${ease}`,
                  }}
                >
                  <span className={you ? "label-muted" : "label"}>{you ? "You" : "NEXUS AI"}</span>
                  <span className="text-[var(--fg)]">{m.text}</span>
                  {m.code && (
                    <code className="rounded-[var(--radius-sm)] bg-[var(--surface)] px-[var(--space-3)] py-[var(--space-2)] font-[family-name:var(--font-mono)] text-[var(--accent)]">
                      {m.code}
                    </code>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-[var(--space-4)]">
            <span className="label-muted whitespace-nowrap">Step {steps[active].n} / 0{steps.length}</span>
            <div aria-hidden="true" className="flex flex-1 gap-[var(--space-1)]">
              {steps.map((s, i) => (
                <span
                  key={s.n}
                  className="h-[2px] flex-1 rounded-[var(--radius-pill)]"
                  style={{ background: i <= active ? "var(--accent)" : "var(--border)", transition: "background-color var(--dur-med) var(--ease-std)" }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
