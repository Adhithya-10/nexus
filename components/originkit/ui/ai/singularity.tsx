"use client";

import { useEffect, useRef, useState } from "react";
import NeonSingularity from "@/components/originkit/ui/neon-singularity";

// The WebGL tunnel only exists while it is on screen and the page's motion gate allows it.
export default function Singularity() {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [low, setLow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let seen = false;
    let gate = true;
    const apply = () => setLive(seen && gate);
    const io = new IntersectionObserver(
      ([e]) => {
        seen = e.isIntersecting;
        apply();
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    const stop = (window as any).originkitMotion?.watch(el, ({ active, quality }: { active: boolean; quality: string }) => {
      gate = active;
      setLow(quality === "low");
      apply();
    });
    return () => {
      io.disconnect();
      stop?.();
    };
  }, []);

  return (
    <div ref={ref} aria-hidden="true" className="absolute inset-0 overflow-hidden">
      {live && (
        <NeonSingularity
          background="var(--bg, #05080f)"
          baseColor="var(--accent-2, #6366f1)"
          accentColor="var(--accent, #22d3ee)"
          speed={low ? 20 : 40}
          scale={100}
          style={{ minWidth: 0, minHeight: 0 }}
          advanced={{
            glowColor: "var(--accent-2, #6366f1)",
            dimColor: "var(--border, #1a2335)",
            hazeColor: "var(--bg, #05080f)",
            brightness: 105,
            edgeLevel: 70,
            haze: 20,
            vignette: 55,
            bloom: low ? 0 : 45,
          }}
        />
      )}
    </div>
  );
}
