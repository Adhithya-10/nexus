"use client";

import { useEffect, useState } from "react";
import GlassBeadSphere from "@/components/originkit/ui/glass-bead-sphere";

// The sphere's colour props are parsed in JS, so the page's tokens are read once from :root.
const TOKENS = { accent: "#22d3ee", deep: "#6366f1", shade: "#1a2335" };

export default function Mark() {
  const [c, setC] = useState(TOKENS);
  useEffect(() => {
    const s = getComputedStyle(document.documentElement);
    const get = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
    setC({ accent: get("--accent", TOKENS.accent), deep: get("--accent-2", TOKENS.deep), shade: get("--border", TOKENS.shade) });
  }, []);

  return (
    <span aria-hidden="true" className="block size-7 shrink-0 overflow-hidden rounded-full">
      <GlassBeadSphere
        background="transparent"
        count={260}
        dissolve={0}
        scale={96}
        speed={28}
        dragSens={0}
        lightColor={c.accent}
        deepColor={c.deep}
        advanced={{
          hover: 0,
          cobaltColor: c.deep,
          midColor: c.accent,
          paleColor: c.accent,
          violetColor: c.accent,
          tealColor: c.accent,
          dustColor: c.deep,
          innerColor: c.deep,
          shadowColor: c.shade,
        }}
        style={{ width: 28, height: 28, aspectRatio: "1 / 1" }}
      />
    </span>
  );
}
