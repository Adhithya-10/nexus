"use client";

// Small, dense controls for the Build editor: toolbar buttons, menus, badges, panel sections, readouts and icons.

import { useModalFocus } from "../../shared/modal-focus";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type SVGProps } from "react";

import type { SimSupport } from "@/lib/nexus/circuit/parts";
import { formatSI } from "@/lib/nexus/units";

// ---------- Icons (20 × 20, hairline) ----------

type P = SVGProps<SVGSVGElement>;
const ic = (p: P, d: ReactNode) => (
  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {d}
  </svg>
);
export const IUndo = (p: P) => ic(p, <path d="M7 5 3 9l4 4M3.5 9H12a5 5 0 0 1 0 10h-2" />);
export const IRedo = (p: P) => ic(p, <path d="m13 5 4 4-4 4M16.5 9H8a5 5 0 0 0 0 10h2" />);
export const ISelect = (p: P) => ic(p, <path d="M5 3v12.5l3.6-3.4 2.6 5.4 2-1-2.6-5.2H16z" />);
export const IWire = (p: P) => ic(p, <><circle cx="4.5" cy="15.5" r="1.6" /><circle cx="15.5" cy="4.5" r="1.6" /><path d="M6 15.5h4.5V4.5H14" /></>);
export const IProbe = (p: P) => ic(p, <path d="m12.5 3 4.5 4.5-6 6-4.5-4.5zM6.5 13.5 3 17M9 7.5l3.5 3.5" />);
export const IPlay = (p: P) => ic(p, <path d="M6 4.5v11l9-5.5z" />);
export const IZoomIn = (p: P) => ic(p, <><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4M9 6.5v5M6.5 9h5" /></>);
export const IZoomOut = (p: P) => ic(p, <><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4M6.5 9h5" /></>);
export const IFit = (p: P) => ic(p, <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />);
export const IRotate = (p: P) => ic(p, <path d="M15.5 9.5A5.5 5.5 0 1 1 10 4h3.5M11.5 1.5 14 4l-2.5 2.5" />);
export const IFlip = (p: P) => ic(p, <path d="M10 2.5v15M7.5 5 3 14h4.5zM12.5 5l4.5 9h-4.5z" />);
export const IDuplicate = (p: P) => ic(p, <><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13H7" /></>);
export const ITrash = (p: P) => ic(p, <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.8 11h7.4l.8-11M8.5 9v5M11.5 9v5" />);
export const IFile = (p: P) => ic(p, <path d="M5 2.5h6.5L15.5 6.5v11h-10.5zM11.5 2.5v4h4" />);
export const IPalette = (p: P) => ic(p, <><rect x="3" y="3" width="5.5" height="5.5" rx="1" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1" /><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1" /></>);
export const IProps = (p: P) => ic(p, <path d="M3 5.5h8M14 5.5h3M3 14.5h3M9 14.5h8M11 3.5v4M6 12.5v4" />);
export const IChevron = (p: P) => ic(p, <path d="m7 8 3 3 3-3" />);
export const IMore = (p: P) => ic(p, <><circle cx="5" cy="10" r=".9" /><circle cx="10" cy="10" r=".9" /><circle cx="15" cy="10" r=".9" /></>);
export const IKeyboard = (p: P) => ic(p, <><rect x="2.5" y="5" width="15" height="10" rx="1.5" /><path d="M5.5 8h1M9.5 8h1M13.5 8h1M6 12h8" /></>);
export const IClose = (p: P) => ic(p, <path d="m5 5 10 10M15 5 5 15" />);

// ---------- Buttons ----------

export const tbBtn =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-transparent bg-transparent px-2 text-[12.5px] text-[var(--muted)] transition-colors hover:border-[var(--border)] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-transparent aria-pressed:border-[var(--accent)]/50 aria-pressed:bg-[rgba(34,211,238,0.08)] aria-pressed:text-[var(--fg)]";

export function TB({ label, children, onClick, pressed, disabled, kbd, className = "" }: { label: string; children: ReactNode; onClick?: () => void; pressed?: boolean; disabled?: boolean; kbd?: string; className?: string }) {
  return (
    <button type="button" className={`${tbBtn} ${className}`} onClick={onClick} aria-pressed={pressed} disabled={disabled} title={kbd ? `${label}  ${kbd}` : label} aria-label={label}>
      {children}
    </button>
  );
}

export const panelBtn =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 text-[12.5px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40";

export const primaryBtn =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-transparent bg-[var(--accent)] px-3 text-[12.5px] font-medium text-[var(--accent-fg)] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] transition-colors hover:bg-[#67e8f9] disabled:opacity-50";

// ---------- Menus ----------

export type MenuItem = { label: string; hint?: string; onSelect: () => void; disabled?: boolean; separator?: false } | { separator: true; label?: string };

/** A dropdown menu with keyboard support (arrow keys, Escape) that closes on outside click. */
export function Menu({ label, trigger, items, align = "left", className = "" }: { label: string; trigger: ReactNode; items: ReadonlyArray<MenuItem>; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    window.setTimeout(() => ref.current?.querySelector<HTMLButtonElement>("[role=menuitem]:not([disabled])")?.focus(), 0);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const onMenuKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const els = [...(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not([disabled])") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    els[(i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length]?.focus();
  };
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button ref={btnRef} type="button" className={tbBtn} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} aria-label={label} title={label}>
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className={`absolute top-[calc(100%+6px)] z-50 flex max-h-[min(72dvh,600px)] min-w-[236px] flex-col overflow-y-auto overscroll-contain rounded-[var(--radius-md)] border border-[var(--border)] bg-[#0a1020]/98 p-1 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md ${align === "right" ? "right-0" : "left-0"}`}
        >
          {items.map((it, i) =>
            it.separator ? (
              <div key={i} className="mx-1 my-1 shrink-0 border-t border-[var(--border)] pt-1.5">
                {it.label && <span className="px-2 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">{it.label}</span>}
              </div>
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  // Focus the menu button first, so a dialog this opens returns focus there when it closes.
                  btnRef.current?.focus();
                  setOpen(false);
                  it.onSelect();
                }}
                className="flex h-8 shrink-0 cursor-pointer items-center justify-between gap-4 rounded-[var(--radius-sm)] px-2 text-left text-[13px] text-[var(--fg)] outline-none hover:bg-[rgba(242,245,250,0.06)] focus-visible:bg-[rgba(34,211,238,0.1)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="truncate">{it.label}</span>
                {it.hint && <span className="shrink-0 font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Badges ----------

const SIM_TAG: Record<SimSupport, { label: string; cls: string; title: string }> = {
  supported: { label: "DC model", cls: "border-[var(--accent)]/35 text-[var(--accent)]", title: "Has a DC simulation model" },
  "design-only": { label: "Design-only", cls: "border-[var(--gold)]/35 text-[var(--gold)]/90", title: "Can be placed, wired and exported; blocks DC simulation (no model yet)" },
  annotation: { label: "Net label", cls: "border-[var(--border)] text-[var(--muted)]", title: "Connectivity only" },
};

export function SimTag({ sim, className = "" }: { sim: SimSupport; className?: string }) {
  const t = SIM_TAG[sim];
  return (
    <span title={t.title} className={`inline-flex h-[18px] shrink-0 items-center rounded-[4px] border px-1.5 font-[family-name:var(--font-mono)] text-[9.5px] uppercase leading-none tracking-[0.06em] ${t.cls} ${className}`}>
      {t.label}
    </span>
  );
}

export const SEV: Record<"error" | "warning" | "info", { label: string; dot: string; text: string; border: string }> = {
  error: { label: "Error", dot: "bg-[#ff7a85]", text: "text-[#ff9aa2]", border: "border-[#ff7a85]/40" },
  warning: { label: "Warning", dot: "bg-[var(--gold)]", text: "text-[var(--gold)]", border: "border-[var(--gold)]/40" },
  info: { label: "Info", dot: "bg-[var(--muted)]", text: "text-[var(--muted)]", border: "border-[var(--border)]" },
};

export function SevChip({ severity }: { severity: "error" | "warning" | "info" }) {
  const s = SEV[severity];
  return <span className={`mt-[2px] inline-flex h-[18px] shrink-0 items-center rounded-[4px] border px-1.5 font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.06em] ${s.text} ${s.border}`}>{s.label}</span>;
}

// ---------- Panel layout ----------

export function Section({ title, children, aside, defaultOpen = true, id }: { title: string; children: ReactNode; aside?: ReactNode; defaultOpen?: boolean; id?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section id={id} className="border-b border-[var(--border)]">
      <div className="flex h-9 items-center justify-between gap-2 px-3">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-w-0 cursor-pointer items-center gap-1.5 bg-transparent p-0 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)] hover:text-[var(--fg)]">
          <IChevron width={13} height={13} className={`transition-transform ${open ? "" : "-rotate-90"}`} />
          <span className="truncate">{title}</span>
        </button>
        {aside}
      </div>
      {open && <div className="flex flex-col gap-2.5 px-3 pb-3.5">{children}</div>}
    </section>
  );
}

export function Row({ label, children, mono = true, tone }: { label: ReactNode; children: ReactNode; mono?: boolean; tone?: "accent" | "gold" | "muted" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[12.5px] leading-[1.45]">
      <span className="shrink-0 text-[var(--muted)]">{label}</span>
      <span
        className={`min-w-0 truncate text-right ${mono ? "font-[family-name:var(--font-mono)] tabular-nums" : ""} ${
          tone === "accent" ? "text-[var(--accent)]" : tone === "gold" ? "text-[var(--gold)]" : tone === "muted" ? "text-[var(--muted)]" : "text-[var(--fg)]"
        }`}
      >
        {children}
      </span>
    </div>
  );
}

// ---------- Formatting ----------

/** Transistor operating regions (lib/nexus/sim/devices.ts BjtRegion / MosRegion) in words. */
export const REGION_LABEL: Record<string, string> = {
  cutoff: "Cut-off",
  "forward-active": "Forward active",
  "reverse-active": "Reverse active",
  saturation: "Saturation",
  triode: "Triode (linear)",
};

export const si = (v: number | null | undefined, unit: string, digits = 4) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : formatSI(Math.abs(v) < 1e-15 ? 0 : v, unit, digits).text);

export const fieldCls =
  "h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)] tabular-nums outline-none transition-colors hover:border-[#2a3550] focus-visible:border-[var(--accent)] aria-invalid:border-[var(--gold)]";

/** Triggers a browser download of text or a blob. */
export function download(name: string, data: string | Blob, type = "text/plain") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileSafe = (s: string) => s.trim().replace(/[^\w\-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "circuit";

/** Modal dialog with backdrop, Escape to close and focus on open. */
export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref, onClose);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`instrument flex max-h-[86dvh] w-full flex-col overflow-hidden outline-none ${wide ? "max-w-[720px]" : "max-w-[480px]"}`}
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border)] pl-4 pr-1.5">
          <h2 className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">{title}</h2>
          <button type="button" onClick={onClose} className={tbBtn} aria-label="Close">
            <IClose />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

/** A minimal glyph per part kind for the palette (stroke = currentColor, 28 × 16). */
export function PartGlyph({ kind }: { kind: string }) {
  const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const g: Record<string, ReactNode> = {
    resistor: <path {...s} d="M1 8h5l1.5-3 3 6 3-6 3 6 3-6 3 6L24.5 8H27" />,
    capacitor: <path {...s} d="M1 8h11.5M12.5 3.5v9M15.5 3.5v9M15.5 8H27" />,
    inductor: <path {...s} d="M1 8h4c0-4 4.5-4 4.5 0 0-4 4.5-4 4.5 0 0-4 4.5-4 4.5 0 0-4 4.5-4 4.5 0H27" />,
    pot: <path {...s} d="M1 10h5l1.5-3 3 6 3-6 3 6 3-6 3 6L24.5 10H27M14 1.5v4.5M12.5 4.5 14 6.5l1.5-2" />,
    vsource: <><circle {...s} cx="14" cy="8" r="6" /><path {...s} d="M1 8h7M20 8h7M11.5 6.5h2M12.5 5.5v2M14.5 9.5h2" /></>,
    isource: <><circle {...s} cx="14" cy="8" r="6" /><path {...s} d="M1 8h7M20 8h7M10.5 8h6.5M15 6l2 2-2 2" /></>,
    ground: <path {...s} d="M14 1v7M8 8h12M10 11h8M12 14h4" />,
    led: <><path {...s} d="M1 8h9M18 8h9M10 3.5v9l7.5-4.5zM18 3.5v9" /><path {...s} d="M19.5 3l2.5-2.5M21.5 5l2.5-2.5" /></>,
    diode: <path {...s} d="M1 8h9M18 8h9M10 3.5v9l7.5-4.5zM18 3.5v9" />,
    switch: <><circle {...s} cx="8" cy="8" r="1.2" /><circle {...s} cx="20" cy="8" r="1.2" /><path {...s} d="M1 8h5.8M21.2 8H27M9 7.3l9.5-4.3" /></>,
    label: <path {...s} d="M3 8h3l3-4h14v8H9z" />,
    npn: <><circle {...s} cx="15" cy="8" r="6.5" /><path {...s} d="M1 8h11M12 4v8M12 6.5l5-3.5M12 9.5l5 3.5M15.5 12l1.5 1-1.8.2" /></>,
    nmos: <><path {...s} d="M1 10h9M10 5v10M12.5 4v3M12.5 7.5v3M12.5 11v3M12.5 5.5H18V1M12.5 12.5H18V15M12.5 9H18v3.5" /></>,
    ne555: <><rect {...s} x="7" y="2" width="14" height="12" rx="1" /><path {...s} d="M3 5h4M3 11h4M21 5h4M21 11h4" /></>,
    "74hc00": <><rect {...s} x="7" y="2" width="14" height="12" rx="1" /><path {...s} d="M3 4.5h4M3 8h4M3 11.5h4M21 4.5h4M21 8h4M21 11.5h4" /></>,
    "arduino-uno": <><rect {...s} x="3" y="2" width="22" height="12" rx="1.5" /><path {...s} d="M7 5h9M7 11h13" strokeDasharray="1 1.5" /></>,
    esp32: <><rect {...s} x="6" y="1.5" width="16" height="13" rx="1.5" /><rect {...s} x="10" y="4" width="8" height="6" /></>,
  };
  return (
    <svg width={28} height={16} viewBox="0 0 28 16" aria-hidden="true">
      {g[kind] ?? <rect {...s} x="6" y="3" width="16" height="10" rx="1" />}
    </svg>
  );
}
