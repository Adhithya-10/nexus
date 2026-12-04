// Library thumbnails drawn from the project's real schematic: the same symbol geometry (symbols.ts) and wire routing
// (schematic-svg.ts schematicDecor) as the Build editor and its SVG export, without the title block and texts that
// would be illegible at card size. Pure string output (no React, no DOM); cached per project revision.

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { schematicDecor, shapeSvg } from "@/components/originkit/ui/build/editor/schematic-svg";
import { partBounds, partTransform, symbolShapes } from "@/components/originkit/ui/build/editor/symbols";

const n = (v: number) => String(Math.round(v * 1000) / 1000);

/** An SVG document of the schematic, framed 16:10, or null for an empty circuit. */
export function thumbnailSvg(doc: CircuitDoc, displayWidth = 320): string | null {
  if (!doc.parts.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const p of doc.parts) {
    const [a, b, c, d] = partBounds(p);
    add(a, b);
    add(c, d);
  }
  const decor = schematicDecor(doc);
  for (const w of decor.wires) for (const [x, y] of w.path) add(x, y);
  const m = 2;
  x0 -= m;
  y0 -= m;
  x1 += m;
  y1 += m;
  // Frame to 16:10 around the centre.
  let w = Math.max(8, x1 - x0);
  let h = Math.max(5, y1 - y0);
  if (w / h > 1.6) {
    const nh = w / 1.6;
    y0 -= (nh - h) / 2;
    h = nh;
  } else {
    const nw = h * 1.6;
    x0 -= (nw - w) / 2;
    w = nw;
  }
  // Keep strokes about 1.2 px on screen whatever the circuit's size.
  const sw = (1.2 * w) / displayWidth;
  const out: string[] = [];
  for (const wp of decor.wires)
    out.push(`<polyline points="${wp.path.map(([x, y]) => `${n(x)},${n(y)}`).join(" ")}" fill="none" stroke="#22d3ee" stroke-opacity="0.8" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const [x, y] of decor.dots) out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(sw * 2.2)}" fill="#22d3ee"/>`);
  for (const p of doc.parts) out.push(`<g transform="${partTransform(p)}">${symbolShapes(p).map((s) => shapeSvg(s, "#d7dde8", sw)).join("")}</g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x0)} ${n(y0)} ${n(w)} ${n(h)}" width="${displayWidth}" height="${Math.round(displayWidth / 1.6)}">${out.join("")}</svg>`;
}

const cache = new Map<string, string | null>();

/** A data: URI for an <img>, cached by project id and revision. */
export function thumbnailUri(id: string, revision: string, doc: CircuitDoc): string | null {
  const key = `${id}@${revision}`;
  if (cache.has(key)) return cache.get(key)!;
  let uri: string | null = null;
  try {
    const svg = thumbnailSvg(doc);
    uri = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
  } catch {
    uri = null; // A symbol the renderer does not know: show the placeholder rather than break the page.
  }
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  cache.set(key, uri);
  return uri;
}
