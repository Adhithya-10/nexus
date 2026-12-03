"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { ChiselGemProps } from "@/components/originkit/ui/chisel-gem";

// Static Ω shown before the WebGL gem loads, while the motion gate is closed, or on low quality.
function Glyph({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-0 grid place-items-center select-none"
      style={{
        fontFamily: "var(--font-display)",
        fontSize: Math.round(size * 0.55),
        fontWeight: 600,
        color: "var(--accent)",
        textShadow: `0 0 ${Math.round(size / 5)}px rgba(99,102,241,0.7)`,
      }}
    >
      Ω
    </span>
  );
}

const ChiselGem = dynamic(() => import("@/components/originkit/ui/chisel-gem"), {
  ssr: false,
  loading: () => <Glyph size={40} />,
});

// WebGL colours can't read CSS variables, so these hexes mirror the page tokens:
// --accent #22d3ee, --accent-2 #6366f1, --accent-fg #03141a, --fg #f2f5fa.
const GEM: ChiselGemProps = {
  gem: "tide",
  symbol: "text",
  word: "Ω",
  background: "rgba(0,0,0,0)",
  font: { fontFamily: "Inter", fontWeight: 700 },
  stoneTide: { glass: "#22d3ee", depth: "#6366f1", wall: "#03141a", veils: "#6366f1", glow: "#22d3ee" },
  coreTide: { color: "#22d3ee", light: "#f2f5fa", glow: 1 },
  breakable: false,
  drag: false,
};

/** size: the square it fills, in px (120 by default; the toolkit wears it at 40 as a maker's mark). */
export default function GemStage({ size = 120, className = "" }: { size?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gate = (window as any).originkitMotion;
    if (!gate?.watch) {
      setLive(true);
      return;
    }
    const stop = gate.watch(el, ({ active, quality }: { active: boolean; quality: string }) => {
      setLive(active && quality !== "low");
    });
    return () => stop?.();
  }, []);

  return (
    <div
      ref={ref}
      role="img"
      aria-label="A glowing Omega symbol inside a faceted crystal"
      className={`relative shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {live ? <ChiselGem {...GEM} /> : <Glyph size={size} />}
    </div>
  );
}
