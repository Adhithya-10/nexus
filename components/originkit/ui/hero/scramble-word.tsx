"use client";

import { useRef, useState } from "react";

const GLYPHS = "0123456789xFΩµ#<>/";

export default function ScrambleWord({ text }: { text: string }) {
  const [shown, setShown] = useState(text);
  const running = useRef(false);

  const run = () => {
    if (running.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    running.current = true;
    let frame = 0;
    const total = text.length * 3;
    const tick = () => {
      frame++;
      const settled = Math.floor(frame / 3);
      setShown(
        text
          .split("")
          .map((c, i) => (i < settled || c === "." ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0]))
          .join("")
      );
      if (frame < total) requestAnimationFrame(tick);
      else {
        setShown(text);
        running.current = false;
      }
    };
    requestAnimationFrame(tick);
  };

  return (
    <span className="relative inline-block cursor-default" onMouseEnter={run}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-block tabular-nums">{shown}</span>
    </span>
  );
}
