// Schematic export: a standalone SVG document (inline styles, system fonts, no external resources) drawn from the
// same symbol geometry as the interactive view (symbols.ts), plus PNG rasterisation in the browser.
// Also hosts the schematic "decorations" (wire paths, junction dots, dangling ends) used by both.

import type { CircuitDoc, End } from "@/lib/nexus/circuit/model";
import { endKey } from "@/lib/nexus/circuit/model";
import { schBounds, schEndPos, schWirePath } from "@/lib/nexus/circuit/edit";
import { buildNetlist, schPinPos } from "@/lib/nexus/circuit/nets";
import { specOf } from "@/lib/nexus/circuit/parts";
import { formatSI } from "@/lib/nexus/units";
import { partBounds, partTransform, symbolShapes, symbolTexts, type Shape, type SymText } from "./symbols";
import type { SolvedResult } from "./types";

// ---------- Shared decorations ----------

export type WirePath = { readonly id: string; readonly path: ReadonlyArray<[number, number]>; readonly a: End; readonly b: End };

export type Decor = {
  readonly wires: ReadonlyArray<WirePath>;
  /** Junction dots: a node where ≥3 wire ends meet, or a pin with ≥2 schematic wires. Never at a mere crossing. */
  readonly dots: ReadonlyArray<[number, number]>;
  /** Junction nodes with a single wire: a wire ending in empty space. */
  readonly dangling: ReadonlyArray<[number, number]>;
};

export function schematicDecor(doc: CircuitDoc): Decor {
  const wires: WirePath[] = [];
  const count = new Map<string, number>();
  for (const l of doc.links) {
    if (!l.sch || l.a.t === "hole" || l.b.t === "hole") continue;
    const path = schWirePath(doc, l);
    if (!path) continue;
    wires.push({ id: l.id, path, a: l.a, b: l.b });
    for (const e of [l.a, l.b]) count.set(endKey(e), (count.get(endKey(e)) ?? 0) + 1);
  }
  const dots: Array<[number, number]> = [];
  const dangling: Array<[number, number]> = [];
  for (const n of doc.nodes) {
    const k = count.get(`n:${n.id}`) ?? 0;
    if (k >= 3) dots.push([n.x, n.y]);
    else if (k === 1) dangling.push([n.x, n.y]);
  }
  for (const p of doc.parts)
    for (const pin of specOf(p.kind)?.pins ?? []) {
      if ((count.get(`p:${p.id}.${pin.id}`) ?? 0) >= 2) {
        const pos = schPinPos(p, pin.id);
        if (pos) dots.push(pos);
      }
    }
  return { wires, dots, dangling };
}

/** One voltage tag per non-ground net that has a value: anchored on a wire midpoint or a pin of that net. */
export function voltageTags(doc: CircuitDoc, result: SolvedResult, wires: ReadonlyArray<WirePath>): Array<{ net: string; key: string; x: number; y: number; text: string }> {
  const nl = buildNetlist(doc);
  const out: Array<{ net: string; key: string; x: number; y: number; text: string }> = [];
  const seen = new Set<string>();
  const keyOfEnd = (e: End) => nl.uf.find(endKey(e));
  const anchor = new Map<string, [number, number]>();
  for (const w of wires) {
    const k = keyOfEnd(w.a);
    if (anchor.has(k)) continue;
    // Midpoint of the longest segment.
    let best = 0;
    let at: [number, number] = w.path[0];
    for (let i = 0; i + 1 < w.path.length; i++) {
      const [ax, ay] = w.path[i];
      const [bx, by] = w.path[i + 1];
      const len = Math.abs(ax - bx) + Math.abs(ay - by);
      if (len > best) {
        best = len;
        at = [(ax + bx) / 2, (ay + by) / 2];
      }
    }
    anchor.set(k, at);
  }
  for (const n of result.nodes) {
    if (seen.has(n.key) || n.v === null || n.net === "0") continue;
    const net = nl.nets.find((x) => x.key === n.key);
    if (!net || net.ground) continue;
    let pos = anchor.get(n.key);
    if (!pos) {
      const pin = net.pins.find((e) => doc.parts.find((p) => p.id === e.part)?.kind !== "label");
      pos = pin ? (schEndPos(doc, pin) ?? undefined) : undefined;
    }
    if (!pos) continue;
    seen.add(n.key);
    out.push({ net: n.net, key: n.key, x: pos[0], y: pos[1], text: formatSI(n.v, "V", 4).text });
  }
  return out;
}

// ---------- Standalone SVG ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => String(Math.round(v * 1000) / 1000);

const COL = { bg: "#05080f", sym: "#d7dde8", wire: "#9fb3c8", ref: "#f2f5fa", value: "#d4a64a", muted: "#9aa4b6", tag: "#d4a64a", border: "#1a2335" };
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

export function shapeSvg(s: Shape, stroke: string, sw: number): string {
  const common = `stroke="${stroke}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"`;
  switch (s.t) {
    case "line":
      return `<line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" ${common}/>`;
    case "poly": {
      const pts = s.pts.map(([x, y]) => `${n(x)},${n(y)}`).join(" ");
      return `<${s.closed ? "polygon" : "polyline"} points="${pts}" fill="${s.fill ? stroke : "none"}" ${common}/>`;
    }
    case "path":
      return `<path d="${s.d}" fill="${s.fill ? stroke : "none"}" ${common}/>`;
    case "circle":
      return `<circle cx="${n(s.cx)}" cy="${n(s.cy)}" r="${n(s.r)}" fill="${s.fill ? stroke : "none"}" ${common}/>`;
  }
}

function textSvg(t: SymText): string {
  const fill = t.role === "value" ? COL.value : t.role === "ref" || t.role === "label" ? COL.ref : COL.muted;
  const family = t.role === "ref" || t.role === "label" ? SANS : MONO;
  const weight = t.role === "ref" ? ` font-weight="600"` : "";
  return `<text x="${n(t.x)}" y="${n(t.y)}" font-size="${n(t.size)}" font-family="${family}"${weight} fill="${fill}" text-anchor="${t.anchor}" dominant-baseline="middle">${esc(t.text)}</text>`;
}

/** A standalone, self-contained SVG document of the schematic (no external CSS or fonts required). */
export function schematicToSvg(doc: CircuitDoc, opts: { result?: SolvedResult | null; title?: string } = {}): string {
  const b = schBounds(doc) ?? [0, 0, 40, 24];
  // Include label flags and texts in the frame.
  let [x0, y0, x1, y1] = b;
  for (const p of doc.parts) {
    const [a, c, d, e] = partBounds(p);
    x0 = Math.min(x0, a - 1);
    y0 = Math.min(y0, c - 2);
    x1 = Math.max(x1, d + 8);
    y1 = Math.max(y1, e + 2);
  }
  const m = 3;
  const titleH = 4.5;
  x0 -= m;
  y0 -= m;
  x1 += m;
  y1 += m + titleH;
  const w = Math.max(30, x1 - x0);
  const h = Math.max(18, y1 - y0);
  const sw = 0.16;
  const parts: string[] = [];
  parts.push(`<rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" fill="${COL.bg}"/>`);
  // Wires, ratsnest-free (export shows the drawn schematic; undrawn connections are listed in the netlist).
  const decor = schematicDecor(doc);
  for (const wp of decor.wires) parts.push(`<polyline points="${wp.path.map(([x, y]) => `${n(x)},${n(y)}`).join(" ")}" fill="none" stroke="${COL.wire}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  for (const [x, y] of decor.dots) parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="0.38" fill="${COL.wire}"/>`);
  for (const [x, y] of decor.dangling) parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="0.3" fill="none" stroke="${COL.muted}" stroke-width="${n(sw * 0.8)}"/>`);
  for (const p of doc.parts) {
    const shapes = symbolShapes(p)
      .map((s) => shapeSvg(s, COL.sym, sw))
      .join("");
    parts.push(`<g transform="${partTransform(p)}">${shapes}</g>`);
    for (const t of symbolTexts(p)) parts.push(textSvg(t));
  }
  if (opts.result) {
    for (const t of voltageTags(doc, opts.result, decor.wires)) {
      const tw = t.text.length * 0.55 + 0.8;
      parts.push(
        `<g><rect x="${n(t.x + 0.4)}" y="${n(t.y - 1.9)}" width="${n(tw)}" height="1.3" rx="0.3" fill="${COL.bg}" stroke="${COL.tag}" stroke-width="0.06"/><text x="${n(t.x + 0.4 + tw / 2)}" y="${n(t.y - 1.25)}" font-size="0.85" font-family="${MONO}" fill="${COL.tag}" text-anchor="middle" dominant-baseline="middle">${esc(t.text)}</text></g>`,
      );
    }
  }
  // Title block.
  const tbW = 22;
  const tx = x0 + w - tbW - 1;
  const ty = y0 + h - titleH;
  const date = new Date().toISOString().slice(0, 10);
  parts.push(
    `<g><rect x="${n(tx)}" y="${n(ty)}" width="${n(tbW)}" height="${n(titleH - 1)}" fill="none" stroke="${COL.border}" stroke-width="0.08"/>` +
      `<text x="${n(tx + 0.8)}" y="${n(ty + 1.3)}" font-size="1.05" font-family="${SANS}" font-weight="600" fill="${COL.ref}" dominant-baseline="middle">${esc(opts.title ?? "Untitled circuit")}</text>` +
      `<text x="${n(tx + 0.8)}" y="${n(ty + 2.6)}" font-size="0.75" font-family="${MONO}" fill="${COL.muted}" dominant-baseline="middle">NEXUS Build · ${date}${opts.result ? " · DC operating point" : ""}</text></g>`,
  );
  const px = 12;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${Math.round(w * px)}" height="${Math.round(h * px)}" viewBox="${n(x0)} ${n(y0)} ${n(w)} ${n(h)}">\n<title>${esc(opts.title ?? "Schematic")}</title>\n${parts.join("\n")}\n</svg>\n`;
}

/** Rasterises an SVG string to a PNG blob at the given scale (browser only). */
export function svgToPng(svg: string, scale = 2): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") return reject(new Error("PNG export needs a browser"));
    const wm = /width="(\d+(?:\.\d+)?)"/.exec(svg);
    const hm = /height="(\d+(?:\.\d+)?)"/.exec(svg);
    const w = wm ? Number(wm[1]) : 800;
    const h = hm ? Number(hm[1]) : 600;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D is not available");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The browser could not encode the PNG"))), "image/png");
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The schematic SVG could not be loaded for rasterising"));
    };
    img.src = url;
  });
}
