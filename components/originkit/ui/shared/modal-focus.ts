"use client";

// Focus management for modal dialogs (Phase 14 M7): on open, focus moves into the dialog (its autofocus control or the
// dialog itself); Tab and Shift+Tab stay inside it; Escape closes it from anywhere on the page; on close, focus goes back
// to whatever opened it (or, when that is gone, to the nearest menu button that opened it).

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useModalFocus(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  // Captured on the first render, before a child's autoFocus moves focus into the dialog.
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);
  if (openerRef.current === undefined && typeof document !== "undefined") {
    const a = document.activeElement;
    openerRef.current = a instanceof HTMLElement && a !== document.body ? a : null;
  }
  useEffect(() => {
    const opener = openerRef.current ?? null;
    const box = ref.current;
    if (box && !box.contains(document.activeElement)) (box.querySelector<HTMLElement>("[autofocus]") ?? box).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const els = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!els.length) {
        e.preventDefault();
        return;
      }
      const first = els[0];
      const last = els[els.length - 1];
      const inside = ref.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const back = opener && opener.isConnected ? opener : null;
      // Restore after React has removed the dialog (and any menu that opened it).
      window.setTimeout(() => back?.focus({ preventScroll: true }), 0);
    };
  }, [ref]);
}
