"use client";

import { useEffect, useState } from "react";
import PeelSticker from "@/components/originkit/ui/peel-sticker";

type Look = { src: string; fg: string; accent: string; accentFg: string; bg: string };

// The sticker is a canvas piece that parses colours in JS, so the page's tokens are read once from :root.
// The die-cut artwork (a chip body with pins) is drawn here from those tokens, so it never carries its own colours.
function drawChip(t: { surface: string; fg: string; muted: string; accent: string; mono: string }) {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 400;
  const g = c.getContext("2d");
  if (!g) return "";
  g.fillStyle = t.muted;
  const pin = (n: number, span: number, fn: (p: number) => [number, number, number, number]) => {
    for (let i = 0; i < n; i++) g.fillRect(...fn(40 + (span / n) * (i + 0.5)));
  };
  pin(8, 560, (p) => [p - 13, 10, 26, 34]);
  pin(8, 560, (p) => [p - 13, 356, 26, 34]);
  for (let i = 0; i < 5; i++) {
    const y = 40 + (320 / 5) * (i + 0.5);
    g.fillRect(10, y - 13, 34, 26);
    g.fillRect(596, y - 13, 34, 26);
  }
  g.fillStyle = t.surface;
  g.beginPath();
  g.roundRect(40, 40, 560, 320, 28);
  g.fill();
  g.strokeStyle = t.accent;
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = t.accent;
  g.beginPath();
  g.arc(78, 78, 8, 0, Math.PI * 2);
  g.fill();
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillStyle = t.fg;
  g.font = `600 40px ${t.mono}`;
  g.fillText("NX-01 · REV 0.1", 320, 175);
  g.fillStyle = t.accent;
  g.font = `600 27px ${t.mono}`;
  g.fillText("MADE FOR THE BENCH", 320, 238);
  return c.toDataURL("image/png");
}

export default function ChipSticker() {
  const [look, setLook] = useState<Look | null>(null);

  useEffect(() => {
    const s = getComputedStyle(document.documentElement);
    const v = (name: string, fb: string) => s.getPropertyValue(name).trim() || fb;
    const tokens = {
      surface: v("--surface", "#0c1220"),
      fg: v("--fg", "#f2f5fa"),
      muted: v("--muted", "#9aa4b6"),
      accent: v("--accent", "#22d3ee"),
      accentFg: v("--accent-fg", "#03141a"),
      bg: v("--bg", "#05080f"),
      mono: v("--font-mono", "ui-monospace, Menlo, monospace"),
    };
    const src = drawChip(tokens);
    if (src) setLook({ src, fg: tokens.fg, accent: tokens.accent, accentFg: tokens.accentFg, bg: tokens.bg });
  }, []);

  if (!look) return null;
  return (
    <PeelSticker
      image={{ src: look.src, alt: "" }}
      background="transparent"
      backText="Keep experimenting."
      caption=""
      border={16}
      outerRadius={22}
      shine={60}
      style={{ aspectRatio: "auto" }}
      advanced={{
        borderColor: look.fg,
        backColor: look.accent,
        backTextColor: look.accentFg,
        backTextSize: 17,
        shadowColor: look.bg,
      }}
    />
  );
}
