"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const DigitalRainCurtain = dynamic(() => import("@/components/originkit/ui/digital-rain-curtain"), { ssr: false });

type Palette = { bg: string; base: string; accent: string };

/** Reads the page tokens once on the client; the piece parses plain colours, not var(). */
function readPalette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const get = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return { bg: get("--bg", "#05080f"), base: get("--muted", "#9aa4b6"), accent: get("--accent-2", "#6366f1") };
}

/** Decorative rain curtain: starts only when the motion gate says it is active, fades into --bg top and bottom. */
export default function RainLayer() {
  const ref = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [started, setStarted] = useState(false);
  const [quality, setQuality] = useState<"low" | "high">("high");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPalette(readPalette(el));
    const motion = (window as any).originkitMotion;
    if (!motion?.watch) {
      setStarted(true);
      return;
    }
    const stop = motion.watch(el, ({ active, quality: q }: { active: boolean; quality: string }) => {
      if (active) setStarted(true);
      setQuality(q === "low" ? "low" : "high");
    });
    return () => stop?.();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="absolute inset-0"
      style={{
        maskImage: "linear-gradient(to bottom, transparent 0%, #000 28%, #000 72%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 28%, #000 72%, transparent 100%)",
      }}
    >
      {started && palette && (
        <DigitalRainCurtain
          background={palette.bg}
          baseColor={palette.base}
          accentColor={palette.accent}
          density={quality === "low" ? 60 : 100}
          hover={60}
          wind={5}
          downpour={0}
          tap={30}
          style={{ opacity: 0.55 }}
        />
      )}
    </div>
  );
}
