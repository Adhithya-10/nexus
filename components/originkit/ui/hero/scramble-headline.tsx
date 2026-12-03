"use client";

import { useEffect, useState } from "react";
import Scrambletext from "@/components/originkit/ui/scrambletext";

type Line = { text: string; accentStop?: boolean };

const FONT = {
  fontFamily: "var(--font-display)",
  fontSize: "var(--text-display)",
  fontWeight: 600,
  lineHeight: "var(--lh-display)",
  textAlign: "left",
};

// Hex, Ω, µ and friends: what a word decodes through when hovered.
const GLYPHS = "0x3FΩµ∆λ±01ABCDEF#";

export default function ScrambleHeadline({ lines }: { lines: Line[] }) {
  const [still, setStill] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return (
    <div aria-hidden="true" className="flex flex-col gap-[0.04em]">
      {lines.map((line, i) => (
        <div key={line.text} className="flex items-baseline">
          <div className="w-max [&_span]:tracking-[var(--track-display)]!">
            <Scrambletext
              tag="div"
              words={line.text}
              color="var(--fg)"
              font={FONT}
              enterAnimation={{
                mode: still ? "none" : "random",
                restState: "solid",
                replay: false,
                position: "above",
                scrambleIntensity: 70,
                ease: { type: "tween", duration: 1.1 + i * 0.35, ease: [0.16, 1, 0.3, 1] },
                flickerEnabled: true,
                flickerColor: "var(--accent)",
                flickerIntensity: 60,
                flickerSpeed: 12,
              }}
              hoverAnimation={{
                type: still ? "none" : "diffusion",
                lines: "oneLine",
                radius: 3,
                collapse: true,
                collapseTime: 0.6,
                glitchChars: GLYPHS,
                glitchShuffle: true,
                flickerEnabled: true,
                flickerColor: "var(--accent)",
                flickerIntensity: 40,
                flickerSpeed: 10,
              }}
            />
          </div>
          {line.accentStop && (
            <span
              className="font-[family-name:var(--font-display)] text-[length:var(--text-display)] leading-[var(--lh-display)] font-semibold text-[var(--accent)]"
            >
              .
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
