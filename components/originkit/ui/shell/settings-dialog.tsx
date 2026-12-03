"use client";

// Workspace settings, saved locally (versioned, lib/nexus/storage PREFS).

import { useEffect, useRef, type ReactNode } from "react";

import { DEFAULT_PREFS, type Prefs } from "@/lib/nexus/storage";
import { IconClose } from "./icons";
import { usePrefs, useProgress, useRecent } from "./store";

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] border-b border-[var(--border)] py-[var(--space-4)] last:border-b-0">
      <div className="min-w-0">
        <div className="text-[15px] text-[var(--fg)]">{label}</div>
        {hint && <div className="text-[13px] text-[var(--muted)]">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="nx-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" aria-pressed={o.v === value} onClick={() => onChange(o.v)} className="h-8! px-3!">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [prefs, setPrefs] = usePrefs();
  const [, setProgress] = useProgress();
  const [, setRecent] = useRecent();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs((p) => ({ ...p, [k]: v }));

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="nx-settings-title"
      className="nx-dialog m-auto w-[min(520px,calc(100vw-24px))] rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--fg)] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)] backdrop:bg-black/60"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] py-[var(--space-3)] pl-[var(--space-5)] pr-[var(--space-3)]">
        <h2 id="nx-settings-title" className="text-[18px] font-medium tracking-[-0.01em]">Workspace settings</h2>
        <button type="button" onClick={onClose} aria-label="Close settings" className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border-0 bg-transparent text-[var(--muted)] hover:text-[var(--fg)]">
          <IconClose />
        </button>
      </div>
      <div className="px-[var(--space-5)]">
        <Row label="Instrument grid" hint="Graticule and canvas grid lines">
          <Seg label="Instrument grid" value={prefs.showGrid ? "on" : "off"} options={[{ v: "on", label: "On" }, { v: "off", label: "Off" }]} onChange={(v) => set("showGrid", v === "on")} />
        </Row>
        <Row label="Reduced motion" hint="Pauses live traces and transitions">
          <Seg label="Reduced motion" value={prefs.reducedMotion} options={[{ v: "system", label: "System" }, { v: "on", label: "On" }, { v: "off", label: "Off" }]} onChange={(v) => set("reducedMotion", v)} />
        </Row>
        <Row label="Density" hint="Spacing of panels and controls">
          <Seg label="Density" value={prefs.density} options={[{ v: "comfortable", label: "Comfortable" }, { v: "compact", label: "Compact" }]} onChange={(v) => set("density", v)} />
        </Row>
        <Row label="Readout precision" hint="Significant figures in results">
          <Seg label="Readout precision" value={prefs.digits} options={[{ v: 3, label: "3" }, { v: 4, label: "4" }, { v: 5, label: "5" }]} onChange={(v) => set("digits", v)} />
        </Row>
        <Row label="Local data" hint="Progress, recent tools and settings live only in this browser">
          <div className="flex gap-[var(--space-2)]">
            <button type="button" className="btn btn-ghost h-9! px-3! text-[13px]!" onClick={() => setPrefs(DEFAULT_PREFS)}>Reset settings</button>
            <button
              type="button"
              className="btn btn-ghost h-9! px-3! text-[13px]!"
              onClick={() => {
                if (window.confirm("Clear learning progress and recent tools from this browser?")) {
                  setProgress({ lessons: {} });
                  setRecent([]);
                }
              }}
            >
              Clear progress
            </button>
          </div>
        </Row>
      </div>
      <p className="border-t border-[var(--border)] px-[var(--space-5)] py-[var(--space-3)] text-[12px] text-[var(--muted)]">
        Shortcuts: <kbd>⌘K</kbd> or <kbd>/</kbd> search · <kbd>[</kbd> sidebar · <kbd>]</kbd> properties · <kbd>Esc</kbd> close
      </p>
    </dialog>
  );
}
