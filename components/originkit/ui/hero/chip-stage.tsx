"use client";

// The hero's visual: PCB traces, the static SVG poster, the three.js NX-01 (loaded after first paint), the
// Assembled | Exploded toggle, a layer legend and the caption.

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import ChipFallback from "@/components/originkit/ui/hero/chip-fallback";
import PcbTraces from "@/components/originkit/ui/hero/pcb-traces";

const ChipCanvas = dynamic(() => import("@/components/originkit/ui/hero/chip-canvas"), { ssr: false, loading: () => null });

const LAYERS = ["Heat spreader", "Thermal interface", "Silicon die", "Substrate", "Contacts"];
const VIEWS = [
  { label: "Assembled", exploded: false },
  { label: "Exploded", exploded: true },
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export default function ChipStage() {
  // "scroll": the layers separate as the stage moves up the screen. "manual": the buttons decide, scroll is ignored.
  const [mode, setMode] = useState<"scroll" | "manual">("scroll");
  const [manualExploded, setManualExploded] = useState(false);
  const [scrollOpen, setScrollOpen] = useState(false);
  const [reduced, setReduced] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ setTarget: (p: number) => void } | null>(null);
  const progress = useRef(0);
  const [mount, setMount] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [labelsOn, setLabelsOn] = useState(false);

  // Mount the WebGL canvas once the browser is idle after first paint.
  useEffect(() => {
    const w = window as any;
    const go = () => setMount(true);
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(go, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(go, 250);
    return () => window.clearTimeout(t);
  }, []);

  // Reduced motion: no scroll-linked separation, the buttons alone.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => {
      setReduced(mq.matches);
      if (mq.matches) setMode("manual");
    };
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  // Scroll progress of the stage: 0 while it sits where it loads (or low on the screen), 1 once its centre has
  // risen to 28% of the viewport. Reads layout once per frame at most and writes no styles: it hands a number to
  // the WebGL scene and flips one state when the stack opens or closes.
  useEffect(() => {
    if (reduced || mode !== "scroll") return;
    const el = boxRef.current;
    if (!el) return;
    let raf = 0;
    const section = el.closest("section");
    const spacer = section?.querySelector<HTMLElement>(".nx-hero-spacer") ?? null;
    const measure = () => {
      raf = 0;
      const vh = window.innerHeight || 1;
      let p: number;
      if (section && spacer && spacer.offsetHeight > 0) {
        // pinned (large screens): the stage holds still; progress is how far through the pin we are
        p = clamp01(-section.getBoundingClientRect().top / (spacer.offsetHeight * 0.85));
      } else {
        // flowing (phones, tablets): progress follows the stage up the screen, and completes while its top
        // edge is still clear of the floating navigation bar
        const r = el.getBoundingClientRect();
        const center = r.top + r.height / 2;
        const restCenter = center + window.scrollY; // where the centre sits with the page at the top
        const start = Math.min(restCenter, vh * 0.62);
        const end = Math.max(vh * 0.28, 96 + r.height / 2);
        p = clamp01((start - center) / Math.max(vh * 0.16, start - end));
      }
      progress.current = p;
      apiRef.current?.setTarget(p);
      setScrollOpen(p > 0.5);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reduced, mode, mount]);

  const exploded = mode === "manual" ? manualExploded : scrollOpen;
  const choose = (on: boolean) => {
    setManualExploded(on);
    setMode("manual");
  };
  const follow = () => setMode("scroll");

  const live = ready && !failed;
  const projected = live && labelsOn;

  return (
    <div className="flex w-full min-w-0 flex-col gap-[var(--space-4)]">
      <div ref={boxRef} data-charged={exploded ? "" : undefined} className="nx-stage relative aspect-square w-full overflow-hidden sm:aspect-[5/4]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(closest-side at 50% 54%, rgba(99,102,241,0.16), rgba(34,211,238,0.05) 55%, transparent 100%)",
          }}
        />
        <PcbTraces />
        <div role="img" aria-label="NX-01, a conceptual NEXUS processor shown in 3D" className="absolute inset-0">
          <div
            aria-hidden="true"
            className="absolute inset-[6%]"
            style={{ opacity: live ? 0 : 1, transition: "opacity 700ms var(--ease-out)" }}
          >
            <ChipFallback exploded={exploded} />
          </div>
          {mount && !failed && (
            <div className="absolute inset-0" style={{ opacity: ready ? 1 : 0, transition: "opacity 700ms var(--ease-out)" }}>
              <ChipCanvas
                mode={mode}
                apiRef={apiRef}
                exploded={manualExploded}
                showLabels={labelsOn}
                onReady={() => {
                  setReady(true);
                  apiRef.current?.setTarget(progress.current);
                }}
                onFail={() => setFailed(true)}
                onLabels={(on: boolean) => setLabelsOn(on)}
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-[var(--space-4)] gap-y-[var(--space-3)]">
        <div
          role="group"
          aria-label="Processor view"
          className="relative inline-grid grid-cols-2 rounded-full p-1"
          style={{ border: "1px solid var(--border)", background: "var(--surface)" }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full"
            style={{
              background: "rgba(242,245,250,0.08)",
              boxShadow: "inset 0 0 0 1px rgba(242,245,250,0.10)",
              transform: exploded ? "translateX(100%)" : "translateX(0)",
              transition: "transform var(--dur-med) var(--ease-out)",
            }}
          />
          {VIEWS.map((v) => {
            const on = exploded === v.exploded;
            return (
              <button
                key={v.label}
                type="button"
                aria-pressed={on}
                onClick={() => choose(v.exploded)}
                className="relative h-11 min-w-[7.5rem] cursor-pointer rounded-full px-5 sm:h-10"
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 12,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: on ? "var(--fg)" : "var(--muted)",
                  transition: "color var(--dur-fast) var(--ease-std)",
                }}
              >
                {v.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-[var(--space-4)]">
          {mode === "manual" && !reduced ? (
            <button
              type="button"
              onClick={follow}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-1 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)] transition-colors duration-[var(--dur-fast)] hover:text-[var(--fg)]"
            >
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 1v10M3 3.5 6 1l3 2.5M3 8.5 6 11l3-2.5" />
              </svg>
              Follow scroll
            </button>
          ) : (
            !reduced && (
              <span className="label-muted" style={{ fontSize: 11 }}>
                Scroll to separate
              </span>
            )
          )}
          {live && (
            <span className="label-muted hidden sm:inline" style={{ fontSize: 11 }}>
              Drag to rotate
            </span>
          )}
        </div>
      </div>

      <ol
        className={exploded ? (projected ? "sr-only" : "flex flex-wrap gap-x-[var(--space-4)] gap-y-[var(--space-1)]") : "hidden"}
        aria-label="Layers, top to bottom"
      >
        {LAYERS.map((name, i) => (
          <li key={name} className="label-muted" style={{ fontSize: 11, textTransform: "uppercase" }}>
            <span style={{ color: "var(--accent)" }}>{String(i + 1).padStart(2, "0")}</span> {name}
          </li>
        ))}
      </ol>

      <p className="label-muted" style={{ fontSize: 11 }}>
        NX-01 · Conceptual NEXUS processor, not a commercial part
      </p>
    </div>
  );
}
