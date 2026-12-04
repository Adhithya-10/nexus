"use client";

// Project Hub building blocks: a focus-trapped modal / drawer, a confirmation dialog, toasts, badges, a styled select
// and the favourite star. Overlays are portalled to <body>; while one is open the workspace shell is inert, so screen
// readers and Tab only reach the dialog. Animations stop when the workspace's reduced-motion setting is on.

import { useEffect, useId, useRef, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { CATEGORY_LABEL, DIFFICULTY_LABEL, DIFFICULTIES, type Category, type Difficulty } from "@/lib/nexus/projects/format";
import { IClose, panelBtn, primaryBtn, tbBtn } from "@/components/originkit/ui/build/editor/ui";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";

/** Renders into <body> and makes the workspace shell inert while mounted (counted, so overlays can nest). */
const noSubscribe = () => () => {};

function Overlay({ children, modal = true }: { children: ReactNode; modal?: boolean }) {
  const reduced = useReducedMotion();
  // False while hydrating (the server rendered nothing here), true afterwards and for overlays opened later.
  const client = useSyncExternalStore(noSubscribe, () => true, () => false);
  useEffect(() => {
    if (!modal) return;
    const app = document.querySelector<HTMLElement>(".nx-app");
    if (!app) return;
    const n = Number(app.dataset.pjOverlays ?? 0) + 1;
    app.dataset.pjOverlays = String(n);
    app.inert = true;
    return () => {
      const m = Number(app.dataset.pjOverlays ?? 1) - 1;
      if (m <= 0) {
        delete app.dataset.pjOverlays;
        app.inert = false;
      } else app.dataset.pjOverlays = String(m);
    };
  }, [modal]);
  if (!client) return null;
  return createPortal(<div className={`nx-app-overlay ${reduced ? "pj-still" : ""}`}>{children}</div>, document.body);
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside `root`, closes on Escape (innermost overlay only) and gives focus back on close. */
function useFocusTrap(root: RefObject<HTMLElement | null>, onClose: () => void, initial?: RefObject<HTMLElement | null>) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      const el = initial?.current ?? root.current?.querySelector<HTMLElement>("[data-autofocus]") ?? root.current?.querySelector<HTMLElement>(FOCUSABLE) ?? root.current;
      el?.focus();
    }, 0);
    return () => {
      window.clearTimeout(t);
      // After the shell stops being inert (the overlay's own cleanup runs after this one).
      window.setTimeout(() => {
        if (prev && document.contains(prev) && !prev.closest("[inert]")) prev.focus();
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (e: ReactKeyboardEvent) => {
    if (e.key === "Tab") e.stopPropagation();
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      close.current();
      return;
    }
    if (e.key !== "Tab" || !root.current) return;
    const els = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!els.length) {
      e.preventDefault();
      return;
    }
    const first = els[0];
    const last = els[els.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === root.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
}

export function Modal({ title, onClose, children, footer, wide = false, initialFocus, describedBy }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; initialFocus?: RefObject<HTMLElement | null>; describedBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const onKeyDown = useFocusTrap(ref, onClose, initialFocus);
  return (
    <Overlay>
    <div className="pj-fade fixed inset-0 z-[70] grid place-items-center bg-black/65 p-3 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`pj-pop instrument flex max-h-[88dvh] w-full flex-col overflow-hidden outline-none ${wide ? "max-w-[640px]" : "max-w-[460px]"}`}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] pl-4 pr-1.5">
          <h2 id={`${id}-t`} className="m-0 truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          <button type="button" onClick={onClose} className={`${tbBtn} size-9`} aria-label="Close">
            <IClose />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--border)] px-4 py-3">{footer}</div>}
      </div>
    </div>
    </Overlay>
  );
}

export function ConfirmDialog({ title, body, confirmLabel, danger = false, onConfirm, onClose }: { title: string; body: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  return (
    <Modal
      title={title}
      onClose={onClose}
      initialFocus={cancel}
      describedBy={`${id}-b`}
      footer={
        <>
          <button ref={cancel} type="button" className={`${panelBtn} h-9 px-3`} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? "inline-flex h-9 cursor-pointer items-center rounded-[var(--radius-sm)] border border-[#ff7a85]/50 bg-[#ff7a85]/12 px-3 text-[12.5px] font-medium text-[#ffb3b9] transition-colors hover:bg-[#ff7a85]/20" : `${primaryBtn} h-9`}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div id={`${id}-b`} className="flex flex-col gap-2 text-[14px] leading-[1.55] text-[var(--muted)]">
        {body}
      </div>
    </Modal>
  );
}

/** A right-hand panel (full width on phones) with the same focus handling as Modal. */
export function Drawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = useFocusTrap(ref, onClose, ref);
  return (
    <Overlay>
    <div className="pj-fade fixed inset-0 z-[60] flex justify-end bg-black/55" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="pj-drawer flex h-full w-full max-w-[620px] flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-[-30px_0_80px_-40px_rgba(0,0,0,0.9)] outline-none"
      >
        {children}
      </div>
    </div>
    </Overlay>
  );
}

// ---------- Toasts ----------

export type HubToast = { readonly id: number; readonly message: string; readonly tone: "info" | "warn" | "error"; readonly action?: { readonly label: string; readonly run: () => void } };

export function Toasts({ toasts, onDismiss }: { toasts: ReadonlyArray<HubToast>; onDismiss: (id: number) => void }) {
  return (
    <Overlay modal={false}>
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-3 z-[80] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pj-pop pointer-events-auto flex w-full max-w-[420px] items-start gap-3 rounded-[var(--radius-md)] border bg-[#0a1020]/96 px-3.5 py-2.5 text-[13px] leading-[1.5] text-[var(--fg)] shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md ${
            t.tone === "error" ? "border-[#ff7a85]/45" : t.tone === "warn" ? "border-[var(--gold)]/45" : "border-[var(--border)]"
          }`}
        >
          <span className="min-w-0 flex-1">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="shrink-0 cursor-pointer rounded-[6px] border border-[var(--accent)]/40 bg-transparent px-2 py-0.5 font-medium text-[var(--accent)] hover:bg-[rgba(34,211,238,0.08)]"
              onClick={() => {
                t.action!.run();
                onDismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" className="-mr-1 shrink-0 cursor-pointer bg-transparent p-0.5 text-[var(--muted)] hover:text-[var(--fg)]" aria-label="Dismiss" onClick={() => onDismiss(t.id)}>
            <IClose width={14} height={14} />
          </button>
        </div>
      ))}
    </div>
    </Overlay>
  );
}

// ---------- Badges ----------

const CAT_CLS: Readonly<Record<Category, string>> = {
  analog: "border-[var(--accent)]/40 text-[var(--accent)]",
  digital: "border-[#6366f1]/55 text-[#a5b4fc]",
  embedded: "border-[var(--gold)]/45 text-[var(--gold)]",
  education: "border-[#f2f5fa]/25 text-[var(--fg)]",
  mixed: "border-[#6366f1]/40 text-[#c7d2fe]",
};

export function CategoryBadge({ category }: { category: Category }) {
  return <span className={`inline-flex h-5 shrink-0 items-center rounded-[5px] border px-1.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.08em] ${CAT_CLS[category]}`}>{CATEGORY_LABEL[category]}</span>;
}

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const level = DIFFICULTIES.indexOf(difficulty) + 1;
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-[5px] border border-[var(--border)] px-1.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]">
      <span aria-hidden="true" className="flex gap-[2px]">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`size-[5px] rounded-full ${i <= level ? "bg-[var(--gold)]" : "bg-[var(--border)]"}`} />
        ))}
      </span>
      {DIFFICULTY_LABEL[difficulty]}
    </span>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="inline-flex h-5 max-w-[140px] shrink-0 items-center truncate rounded-[var(--radius-pill)] bg-[rgba(242,245,250,0.05)] px-2 text-[11px] text-[var(--muted)]">#{children}</span>;
}

// ---------- Controls ----------

export function Select<T extends string>({ label, value, options, onChange, hideLabel = false, className = "" }: { label: string; value: T; options: ReadonlyArray<{ v: T; label: string }>; onChange: (v: T) => void; hideLabel?: boolean; className?: string }) {
  const id = useId();
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "shrink-0 text-[12.5px] text-[var(--muted)]"}>
        {label}
      </label>
      <select id={id} className="pj-select" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.v} value={o.v}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

export function Star({ on, name, onToggle, size = 16 }: { on: boolean; name: string; onToggle: () => void; size?: number }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      title={on ? "Favourite" : "Add to favourites"}
      onClick={onToggle}
      className={`inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-transparent bg-transparent transition-colors hover:border-[var(--border)] ${on ? "text-[var(--gold)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
    >
      <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round">
        <path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" />
      </svg>
    </button>
  );
}

export const chipCls = (on: boolean) =>
  `inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-[12.5px] transition-colors ${
    on ? "border-[var(--accent)]/60 bg-[rgba(34,211,238,0.09)] text-[var(--fg)]" : "border-[var(--border)] bg-transparent text-[var(--muted)] hover:border-[#2a3550] hover:text-[var(--fg)]"
  }`;

export const inputCls =
  "h-9 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-3 text-[14px] text-[var(--fg)] outline-none transition-colors placeholder:text-[var(--muted)]/70 hover:border-[#2a3550] focus-visible:border-[var(--accent)]";

/** "4 Dec 2026, 10:00" in the visitor's locale. */
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
