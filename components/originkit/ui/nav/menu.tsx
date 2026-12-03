"use client";

import { useEffect, useState } from "react";

type Item = { label: string; href: string };

export default function Menu({ links, cta }: { links: Item[]; cta: Item }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const bar = "absolute left-[11px] right-[11px] h-0.5 rounded-full bg-[var(--fg)] transition-transform duration-[var(--dur-med)] ease-[var(--ease-out)]";

  return (
    <div className="min-[860px]:hidden">
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="nav-sheet"
        onClick={() => setOpen((v) => !v)}
        className="relative size-10 cursor-pointer rounded-full border border-[var(--border)] bg-transparent hover:border-[var(--accent-2)]"
      >
        <span className={`${bar} top-[15px] ${open ? "translate-y-[4px] rotate-45" : ""}`} />
        <span className={`${bar} top-[23px] ${open ? "-translate-y-[4px] -rotate-45" : ""}`} />
      </button>
      {open && (
        <div
          id="nav-sheet"
          className="absolute inset-x-0 top-full mt-[var(--space-2)] flex flex-col gap-[var(--space-2)] rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--glass)] p-[var(--space-3)] backdrop-blur-[16px] transition duration-[var(--dur-med)] ease-[var(--ease-out)] starting:-translate-y-2 starting:opacity-0"
        >
          <ul className="m-0 flex list-none flex-col p-0">
            {links.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="flex h-12 items-center rounded-[var(--radius-sm)] px-[var(--space-4)] font-[family-name:var(--font-display)] text-[18px] font-medium text-[var(--fg)] hover:bg-[var(--surface)]"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <a href={cta.href} onClick={() => setOpen(false)} className="btn btn-primary h-12 w-full rounded-[var(--radius-pill)]!">
            {cta.label} <span aria-hidden="true" className="arrow">→</span>
          </a>
        </div>
      )}
    </div>
  );
}
