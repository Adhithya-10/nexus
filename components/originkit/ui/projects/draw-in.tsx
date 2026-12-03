"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

// Arms the wiring diagram's draw-in once hydrated, then plays it when the diagram scrolls into view.
// Server HTML (and reduced motion) shows the diagram fully drawn.
export default function DrawIn({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "armed" | "in">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      setState("in");
      return;
    }
    setState("armed");
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setState("in");
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} data-state={state} className={`nxp-dia ${className}`}>
      {children}
    </div>
  );
}
