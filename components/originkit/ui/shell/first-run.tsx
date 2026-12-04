"use client";

// The workspace's getting-started guide (Phase 14): how NEXUS fits together, and six real entry points that each open an
// editable example. Dismissing it is remembered in this browser (prefs.introDismissed); it then folds to one line that
// brings it back. Nothing here tracks or invents progress.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { usePrefs } from "@/components/originkit/ui/shell/store";

const STEPS = [
  { n: "1", title: "Learn", line: "Short lessons with live models: change a value and the numbers follow." },
  { n: "2", title: "Build", line: "Draw the circuit on a breadboard or a schematic; both are the same netlist." },
  { n: "3", title: "Simulate", line: "Solve it in DC, AC or transient, probe it, sweep it, vary it." },
  { n: "4", title: "Make", line: "Lay out a board, export files, or run Arduino firmware beside it." },
];

const ENTRIES = [
  { title: "Learn electronics", line: "Start with voltage, current and resistance.", href: "/learn/voltage-current-resistance", tag: "Lesson" },
  { title: "Explore components", line: "21 parts with pinouts and separate rating tables.", href: "/components", tag: "Library" },
  { title: "Build a first circuit", line: "An LED and its resistor, ready to edit.", href: "/build?example=led-resistor", tag: "Example" },
  { title: "Run a simulation", line: "An RC low-pass in AC: read its −3 dB point.", href: "/simulate?lab=ac&example=ac-rc-lowpass", tag: "Example" },
  { title: "Try embedded", line: "Blink on an emulated Arduino Uno (ATmega328P).", href: "/embedded?example=uno-blink", tag: "Example" },
  { title: "Create a PCB", line: "Turn the LED circuit into a two-layer board.", href: "/build?example=led-resistor&tab=pcb", tag: "Example" },
];

export default function FirstRunGuide() {
  const [prefs, setPrefs] = usePrefs();
  // The server HTML (and the first client render) always shows the full guide, so first-time visitors see it at once
  // with no layout shift; only after hydration does a saved "hidden" preference fold it (the shift is theirs alone).
  const [ready, setReady] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const reopened = useRef(false);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (reopened.current && !prefs.introDismissed) heading.current?.focus();
  }, [prefs.introDismissed]);
  if (ready && prefs.introDismissed)
    return (
      <p className="m-0 text-[14px] text-[var(--muted)]">
        <button
          type="button"
          className="inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] bg-transparent px-0 text-[var(--accent)] underline-offset-4 hover:underline"
          onClick={() => {
            reopened.current = true;
            setPrefs((p) => ({ ...p, introDismissed: false }));
          }}
        >
          Show the getting-started guide
        </button>
      </p>
    );

  return (
    <section aria-labelledby="nx-intro-title" className="instrument @container flex flex-col gap-[var(--space-5)] p-[var(--space-5)] md:p-[var(--space-6)]">
      <div className="flex flex-wrap items-start justify-between gap-[var(--space-3)]">
        <div className="flex max-w-[62ch] flex-col gap-[var(--space-2)]">
          <span className="label">Getting started</span>
          <h2 id="nx-intro-title" ref={heading} tabIndex={-1} className="m-0 text-[clamp(22px,2.4vw,28px)] leading-[1.15] tracking-[-0.02em] outline-none">
            How NEXUS works
          </h2>
          <p className="m-0 text-[16px] leading-[1.6] text-[var(--muted)]">
            Every example below is a real, editable circuit or program, solved by the same engines you use for your own work. Your projects and progress stay in this browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPrefs((p) => ({ ...p, introDismissed: true }))}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-[var(--space-4)] text-[14px] text-[var(--fg)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          Hide this guide
        </button>
      </div>

      <ol className="m-0 grid list-none grid-cols-1 gap-[var(--space-4)] p-0 @md:grid-cols-2 @4xl:grid-cols-4" aria-label="The NEXUS workflow">
        {STEPS.map((s) => (
          <li key={s.n} className="flex gap-[var(--space-3)] border-l border-[var(--border)] pl-[var(--space-3)]">
            <span aria-hidden="true" className="font-[family-name:var(--font-mono)] text-[12px] leading-[1.6] text-[var(--accent)]">
              0{s.n}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-[15px] font-medium text-[var(--fg)]">{s.title}</span>
              <span className="text-[14px] leading-[1.5] text-[var(--muted)]">{s.line}</span>
            </span>
          </li>
        ))}
      </ol>

      <ul className="m-0 grid list-none grid-cols-1 gap-[var(--space-3)] p-0 @md:grid-cols-2 @3xl:grid-cols-3" aria-label="Where to start">
        {ENTRIES.map((e) => (
          <li key={e.href}>
            <Link
              href={e.href}
              className="group flex h-full flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-2)] p-[var(--space-4)] text-[var(--fg)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--fg)] focus-visible:border-[var(--accent)]"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-medium">{e.title}</span>
                <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">{e.tag}</span>
              </span>
              <span className="text-[14px] leading-[1.5] text-[var(--muted)]">{e.line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
