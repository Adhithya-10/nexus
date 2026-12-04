"use client";

// The NEXUS schematic editor canvas. One SVG in world (grid) coordinates under a pan/zoom transform; all hit-testing is
// geometric in world space, so snapping is exact and independent of DOM layout. It edits the shared CircuitDoc only
// through the pure commands of lib/nexus/circuit/edit.ts, one commit per gesture (drags are local until the drop).
//
// Connectivity rules shown here are the model's: a junction dot appears only where a junction node joins ≥3 wire
// ends or a pin carries ≥2 wires. Wires that merely cross are not connected and get no dot. A wire joins the middle
// of another wire only by tapping it (tapWire), which creates the junction node.

import { memo, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";

import { addNode, addPart, addWire, moveSch, onPath, schBounds, schEndPos, schWirePath, setParam, tapWire } from "@/lib/nexus/circuit/edit";
import { endKey, type CircuitDoc, type End, type Part } from "@/lib/nexus/circuit/model";
import { ratsnest, schPinPos } from "@/lib/nexus/circuit/nets";
import { defaultParams, paramOf, specOf } from "@/lib/nexus/circuit/parts";
import { formatSI } from "@/lib/nexus/units";
import { FOCUS_RING, neighbour, partKey, partLabel, wireKey, wireLabel, type ItemContext, type ItemKeyResult } from "./a11y";
import { schematicDecor, voltageTags } from "./schematic-svg";
import { ledColour, partBounds, partTransform, symbolShapes, symbolTexts, valueLabel, type Shape } from "./symbols";
import { EMPTY_SEL, PART_DRAG_MIME, type Selection, type ViewProps } from "./types";

// ---------- Constants ----------

const SYM = "#d7dde8";
const WIRE = "#9fb3c8";
const CYAN = "#22d3ee";
const GOLD = "#d4a64a";
const MUTED = "#9aa4b6";
const SW = 1.6; // screen px
const MIN_S = 2.5;
const MAX_S = 80;

type Vp = { tx: number; ty: number; s: number };
type Pt = [number, number];

type Hit =
  | { kind: "pin"; end: End; part: string; x: number; y: number }
  | { kind: "node"; end: End; node: string; x: number; y: number }
  | { kind: "wire"; link: string; x: number; y: number; a: End }
  | { kind: "part"; part: string }
  | { kind: "rats"; a: End; b: End }
  | null;

type Drag =
  | { kind: "pending"; sx: number; sy: number; tx0: number; ty0: number }
  | { kind: "pan"; sx: number; sy: number; tx0: number; ty0: number }
  | { kind: "move"; wx0: number; wy0: number; sx: number; sy: number; parts: string[]; nodes: string[]; dx: number; dy: number; moved: boolean; clickedId: string; wasSelected: boolean; shift: boolean }
  | { kind: "marquee"; ax: number; ay: number; bx: number; by: number; additive: boolean };

type Draft = { start: End | null; tap: { link: string; x: number; y: number } | null; sx: number; sy: number; points: Pt[] };

// ---------- Geometry ----------

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Nearest grid point that lies on an orthogonal segment. */
function snapOnSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): Pt {
  if (ay === by) return [Math.max(Math.min(ax, bx), Math.min(Math.max(ax, bx), Math.round(px))), ay];
  if (ax === bx) return [ax, Math.max(Math.min(ay, by), Math.min(Math.max(ay, by), Math.round(py)))];
  return [Math.round(px), Math.round(py)];
}

const same = (a: Pt, b: Pt) => a[0] === b[0] && a[1] === b[1];

function orth(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (prev && prev[0] !== p[0] && prev[1] !== p[1]) out.push([p[0], prev[1]]);
    if (!prev || !same(prev, p)) out.push(p);
  }
  return out;
}

const fmtI = (i: number) => formatSI(Math.abs(i), "A", 3).text;

// ---------- Part glyph (memoised) ----------

function ShapeEl({ s, stroke, emit }: { s: Shape; stroke: string; emit?: string }) {
  const c = s.role === "emit" && emit ? emit : stroke;
  const common = { stroke: c, strokeWidth: SW, vectorEffect: "non-scaling-stroke" as const, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (s.t) {
    case "line":
      return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...common} />;
    case "poly": {
      const pts = s.pts.map((p) => p.join(",")).join(" ");
      return s.closed ? <polygon points={pts} fill={s.fill ? c : "none"} {...common} /> : <polyline points={pts} fill="none" {...common} />;
    }
    case "path":
      return <path d={s.d} fill={s.fill ? c : "none"} {...common} />;
    case "circle":
      return <circle cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ? c : "none"} {...common} />;
  }
}

const PartGlyph = memo(function PartGlyph({ part, selected, emit, ghost }: { part: Part; selected: boolean; emit?: string; ghost?: boolean }) {
  const stroke = selected ? CYAN : SYM;
  const shapes = symbolShapes(part);
  const texts = symbolTexts(part);
  const name = specOf(part.kind)?.name ?? part.kind;
  const val = valueLabel(part);
  return (
    <g role="img" aria-label={`${part.ref} ${name}${val ? ` ${val}` : ""}`} opacity={ghost ? 0.45 : 1} style={selected ? { filter: "drop-shadow(0 0 3px rgba(34,211,238,0.55))" } : undefined}>
      <g transform={partTransform(part)}>
        {shapes.map((s, i) => (
          <ShapeEl key={i} s={s} stroke={stroke} emit={emit} />
        ))}
      </g>
      {texts.map((t, i) => (
        <text
          key={i}
          x={t.x}
          y={t.y}
          fontSize={t.size}
          textAnchor={t.anchor}
          dominantBaseline="middle"
          fill={t.role === "value" ? GOLD : t.role === "ref" || t.role === "label" ? (selected ? CYAN : "var(--fg)") : MUTED}
          fontFamily={t.role === "ref" || t.role === "label" ? "var(--font-display)" : "var(--font-mono)"}
          fontWeight={t.role === "ref" ? 600 : 400}
          style={{ userSelect: "none", pointerEvents: "none" }}
        >
          {t.text}
        </text>
      ))}
    </g>
  );
});

// ---------- View ----------

export default function SchematicView(props: ViewProps) {
  const { doc, netlist, result, selection, tool, overlays, reducedMotion, beginner, highlightNet } = props;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [vp, setVp] = useState<Vp>({ tx: 60, ty: 60, s: 14 });
  const vpRef = useRef(vp);
  vpRef.current = vp;
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setDragBoth = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const [draft, setDraftState] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const setDraft = (d: Draft | null) => {
    draftRef.current = d;
    setDraftState(d);
  };
  const [vertFirst, setVertFirst] = useState(false);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [hover, setHover] = useState<Hit>(null);
  const spaceRef = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; mx: number; my: number } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Keyboard focus on parts and wires (see a11y.ts). Items are focused by Tab only: a click keeps focusing the canvas.
  const [focused, setFocused] = useState<{ kind: "part" | "wire"; id: string } | null>(null);
  const itemEls = useRef(new Map<string, SVGGElement>());
  const pendingFocus = useRef<string | null>(null);
  const itemRef = (key: string) => (el: SVGGElement | null) => {
    if (el) itemEls.current.set(key, el);
    else itemEls.current.delete(key);
  };

  // Cancel an in-progress wire when the tool changes away from "wire".
  useEffect(() => {
    if (tool.kind !== "wire" && draftRef.current) setDraft(null);
  }, [tool.kind]);

  // ---------- Display document (live drag preview) ----------

  const displayDoc: CircuitDoc = useMemo(() => {
    if (drag?.kind === "move" && (drag.dx || drag.dy)) return moveSch(doc, drag.parts, drag.dx, drag.dy, drag.nodes);
    return doc;
  }, [doc, drag]);

  const decor = useMemo(() => schematicDecor(displayDoc), [displayDoc]);
  const ratsPairs = useMemo(() => ratsnest(doc, "sch", (e) => schEndPos(doc, e)), [doc]);
  const rats = useMemo(
    () =>
      ratsPairs
        .map(([a, b]) => {
          const pa = schEndPos(displayDoc, a);
          const pb = schEndPos(displayDoc, b);
          return pa && pb ? { a, b, pa, pb } : null;
        })
        .filter((x): x is { a: End; b: End; pa: [number, number]; pb: [number, number] } => x !== null),
    [ratsPairs, displayDoc],
  );

  const netKey = useCallback((e: End) => netlist.uf.find(endKey(e)), [netlist]);
  const unconnected = useMemo(() => new Set(netlist.unconnected.map(endKey)), [netlist]);

  // ---------- Coordinates ----------

  const local = (clientX: number, clientY: number): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top];
  };
  const toWorld = (sx: number, sy: number): Pt => {
    const v = vpRef.current;
    return [(sx - v.tx) / v.s, (sy - v.ty) / v.s];
  };

  const zoomAbout = useCallback((f: number, sx: number, sy: number) => {
    setVp((v) => {
      const s = Math.max(MIN_S, Math.min(MAX_S, v.s * f));
      const k = s / v.s;
      return { s, tx: sx - (sx - v.tx) * k, ty: sy - (sy - v.ty) * k };
    });
  }, []);

  const fit = useCallback(() => {
    const el = svgRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const d = propsRef.current.doc;
    let b = schBounds(d);
    if (b) {
      for (const p of d.parts) {
        const [x0, y0, x1, y1] = partBounds(p);
        b = [Math.min(b[0], x0 - 1), Math.min(b[1], y0 - 2.5), Math.max(b[2], x1 + 6), Math.max(b[3], y1 + 2.5)];
      }
    }
    const [x0, y0, x1, y1] = b ?? [0, 0, 50, 30];
    const w = Math.max(10, x1 - x0);
    const h = Math.max(8, y1 - y0);
    const s = Math.max(MIN_S, Math.min(28, Math.min((r.width - 48) / w, (r.height - 48) / h)));
    setVp({ s, tx: r.width / 2 - ((x0 + x1) / 2) * s, ty: r.height / 2 - ((y0 + y1) / 2) * s });
  }, []);

  useImperativeHandle(
    props.handleRef,
    () => ({
      fit,
      zoom: (f: number) => {
        const r = svgRef.current?.getBoundingClientRect();
        if (r) zoomAbout(f, r.width / 2, r.height / 2);
      },
      center: () => {
        const r = svgRef.current?.getBoundingClientRect();
        if (!r) return [20, 15];
        const [x, y] = toWorld(r.width / 2, r.height / 2);
        return [Math.round(x), Math.round(y)];
      },
    }),
    [fit, zoomAbout],
  );

  // Fit once on mount, after layout.
  useEffect(() => {
    const id = requestAnimationFrame(() => fit());
    return () => cancelAnimationFrame(id);
  }, [fit]);

  // Wheel zoom (non-passive so the page does not scroll).
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [sx, sy] = local(e.clientX, e.clientY);
      if (e.shiftKey) {
        setVp((v) => ({ ...v, tx: v.tx - e.deltaY - e.deltaX, ty: v.ty }));
        return;
      }
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAbout(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), sx, sy);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAbout]);

  // ---------- Hit testing (world space) ----------

  const tol = () => Math.max(0.3, 7 / vpRef.current.s);

  const hitPin = (wx: number, wy: number, d: CircuitDoc): Hit => {
    let best: Hit = null;
    let bd = tol() * 1.15;
    for (const p of d.parts)
      for (const pin of specOf(p.kind)?.pins ?? []) {
        const pos = schPinPos(p, pin.id);
        if (!pos) continue;
        const dist = Math.hypot(pos[0] - wx, pos[1] - wy);
        if (dist < bd) {
          bd = dist;
          best = { kind: "pin", end: { t: "pin", part: p.id, pin: pin.id }, part: p.id, x: pos[0], y: pos[1] };
        }
      }
    return best;
  };
  const hitNode = (wx: number, wy: number, d: CircuitDoc): Hit => {
    for (const n of d.nodes) if (Math.hypot(n.x - wx, n.y - wy) < tol()) return { kind: "node", end: { t: "node", node: n.id }, node: n.id, x: n.x, y: n.y };
    return null;
  };
  const hitWire = (wx: number, wy: number): Hit => {
    let best: Hit = null;
    let bd = tol();
    for (const w of decor.wires)
      for (let i = 0; i + 1 < w.path.length; i++) {
        const [ax, ay] = w.path[i];
        const [bx, by] = w.path[i + 1];
        const dist = segDist(wx, wy, ax, ay, bx, by);
        if (dist < bd) {
          bd = dist;
          const [x, y] = snapOnSeg(wx, wy, ax, ay, bx, by);
          best = { kind: "wire", link: w.id, x, y, a: w.a };
        }
      }
    return best;
  };
  const hitPart = (wx: number, wy: number, d: CircuitDoc): Hit => {
    let best: Hit = null;
    let area = Infinity;
    for (const p of d.parts) {
      const [x0, y0, x1, y1] = partBounds(p);
      const m = 0.35;
      if (wx >= x0 - m && wx <= x1 + m && wy >= y0 - m && wy <= y1 + m) {
        const a = (x1 - x0) * (y1 - y0);
        if (a < area) {
          area = a;
          best = { kind: "part", part: p.id };
        }
      }
    }
    return best;
  };
  const hitRats = (wx: number, wy: number): Hit => {
    for (const r of rats) if (segDist(wx, wy, r.pa[0], r.pa[1], r.pb[0], r.pb[1]) < tol() * 0.8) return { kind: "rats", a: r.a, b: r.b };
    return null;
  };

  /** Targets that can carry a wire end, in priority order. */
  const hitConnect = (wx: number, wy: number): Hit => hitPin(wx, wy, doc) ?? hitNode(wx, wy, doc) ?? hitWire(wx, wy);
  const hitSelect = (wx: number, wy: number): Hit => hitNode(wx, wy, doc) ?? hitPart(wx, wy, doc) ?? (hitPin(wx, wy, doc) as Hit) ?? hitWire(wx, wy) ?? hitRats(wx, wy);

  const hitNetKey = (h: Hit): string | null => {
    if (!h) return null;
    if (h.kind === "pin" || h.kind === "node") return netKey(h.end);
    if (h.kind === "wire") return netKey(h.a);
    return null;
  };

  // ---------- Selection helpers ----------

  const toggle = (list: ReadonlyArray<string>, id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const selectOnly = (s: Partial<Selection>) => props.select({ ...EMPTY_SEL, ...s });

  // ---------- Wire tool ----------

  const withCorner = (pts: Pt[], from: Pt, to: Pt): Pt[] => {
    if (!vertFirst) return pts;
    const last = pts[pts.length - 1] ?? from;
    return last[0] !== to[0] && last[1] !== to[1] ? [...pts, [last[0], to[1]]] : pts;
  };

  const finishWire = (d0: Draft, target: { end?: End; tap?: Pt; free?: Pt }, endPos: Pt) => {
    let d = props.doc;
    let start: End;
    if (d0.start) start = d0.start;
    else if (d0.tap) {
      const r = tapWire(d, d0.tap.link, d0.tap.x, d0.tap.y);
      if (!r.ok) return props.notify(r.message ?? "Could not start on that wire", "warn");
      d = r.doc;
      start = { t: "node", node: r.id! };
    } else return;
    let end: End;
    if (target.end) end = target.end;
    else if (target.tap) {
      const [x, y] = target.tap;
      if (d0.tap && d0.tap.x === x && d0.tap.y === y) return setDraft(null);
      const link = d.links.find((l) => {
        const p = l.sch ? schWirePath(d, l) : null;
        return p && onPath(p, x, y) >= 0;
      });
      if (!link) return props.notify("That point is not on a wire", "warn");
      const r = tapWire(d, link.id, x, y);
      if (r.ok) {
        d = r.doc;
        end = { t: "node", node: r.id! };
      } else {
        // The point is an existing wire end (a pin or junction): connect to that end directly.
        const p = schWirePath(d, link)!;
        const atA = p[0][0] === x && p[0][1] === y;
        end = atA ? link.a : link.b;
      }
    } else if (target.free) {
      const r = addNode(d, target.free[0], target.free[1]);
      d = r.doc;
      end = { t: "node", node: r.id! };
    } else return;
    if (endKey(start) === endKey(end)) return setDraft(null);
    let pts = withCorner(d0.points, [d0.sx, d0.sy], endPos);
    pts = pts.filter((p, i) => !(i === 0 && same(p, [d0.sx, d0.sy])));
    while (pts.length && same(pts[pts.length - 1], endPos)) pts = pts.slice(0, -1);
    const r = addWire(d, start, end, { sch: { points: pts } });
    if (!r.ok) return props.notify(r.message ?? "Could not add the wire", "warn");
    props.commit(r.doc);
    setDraft(null);
  };

  const wireClick = (wx: number, wy: number) => {
    const h = hitConnect(wx, wy);
    const g: Pt = [Math.round(wx), Math.round(wy)];
    const d0 = draftRef.current;
    if (!d0) {
      if (h?.kind === "pin" || h?.kind === "node") setDraft({ start: h.end, tap: null, sx: h.x, sy: h.y, points: [] });
      else if (h?.kind === "wire") setDraft({ start: null, tap: { link: h.link, x: h.x, y: h.y }, sx: h.x, sy: h.y, points: [] });
      else props.notify("Start a wire on a pin, a junction or an existing wire.", "info");
      return;
    }
    if (h?.kind === "pin" || h?.kind === "node") return finishWire(d0, { end: h.end }, [h.x, h.y]);
    if (h?.kind === "wire") return finishWire(d0, { tap: [h.x, h.y] }, [h.x, h.y]);
    const last = d0.points[d0.points.length - 1] ?? [d0.sx, d0.sy];
    if (same(last, g)) return;
    setDraft({ ...d0, points: [...withCorner(d0.points, [d0.sx, d0.sy], g), g] });
  };

  // ---------- Tool clicks ----------

  const toolClick = (wx: number, wy: number) => {
    const t = props.tool;
    if (t.kind === "place") {
      const r = addPart(props.doc, t.part, { sch: { x: Math.round(wx), y: Math.round(wy), rot: 0 } });
      if (!r.ok) return props.notify(r.message ?? "Could not place the part", "warn");
      props.commit(r.doc, r.message);
      selectOnly({ parts: [r.id!] });
      props.setTool({ kind: "select" });
      return;
    }
    if (t.kind === "probe") {
      const k = hitNetKey(hitConnect(wx, wy));
      if (k) props.probe(k);
      else props.notify("Click a pin, a wire or a junction to probe its net.", "info");
      return;
    }
    if (t.kind === "wire") return wireClick(wx, wy);
  };

  // ---------- Pointer handlers ----------

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    svgRef.current?.focus({ preventScroll: true });
    const [sx, sy] = local(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, { x: sx, y: sy });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      setDragBoth(null);
      return;
    }
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // Not an active pointer (e.g. a synthetic event): capture is an optimisation only.
    }
    const v = vpRef.current;
    if (e.button === 1 || spaceRef.current) {
      e.preventDefault();
      setDragBoth({ kind: "pan", sx, sy, tx0: v.tx, ty0: v.ty });
      return;
    }
    if (e.button !== 0) return;
    const [wx, wy] = toWorld(sx, sy);
    if (props.tool.kind !== "select") {
      setDragBoth({ kind: "pending", sx, sy, tx0: v.tx, ty0: v.ty });
      return;
    }
    const h = hitSelect(wx, wy);
    const sel = props.selection;
    if (h?.kind === "part" || h?.kind === "pin") {
      const id = h.part;
      const was = sel.parts.includes(id);
      let parts: ReadonlyArray<string> = sel.parts;
      let nodes: ReadonlyArray<string> = sel.nodes;
      if (e.shiftKey) {
        parts = toggle(sel.parts, id);
        props.select({ ...sel, parts });
      } else if (!was) {
        parts = [id];
        nodes = [];
        selectOnly({ parts });
      }
      if (parts.includes(id)) setDragBoth({ kind: "move", wx0: wx, wy0: wy, sx, sy, parts: [...parts], nodes: [...nodes], dx: 0, dy: 0, moved: false, clickedId: id, wasSelected: was, shift: e.shiftKey });
      return;
    }
    if (h?.kind === "node") {
      const id = h.node;
      const was = sel.nodes.includes(id);
      let parts: ReadonlyArray<string> = sel.parts;
      let nodes: ReadonlyArray<string> = sel.nodes;
      if (e.shiftKey) {
        nodes = toggle(sel.nodes, id);
        props.select({ ...sel, nodes });
      } else if (!was) {
        parts = [];
        nodes = [id];
        selectOnly({ nodes });
      }
      if (nodes.includes(id)) setDragBoth({ kind: "move", wx0: wx, wy0: wy, sx, sy, parts: [...parts], nodes: [...nodes], dx: 0, dy: 0, moved: false, clickedId: id, wasSelected: was, shift: e.shiftKey });
      return;
    }
    if (h?.kind === "wire") {
      if (e.shiftKey) props.select({ ...sel, links: toggle(sel.links, h.link) });
      else selectOnly({ links: [h.link] });
      return;
    }
    if (h?.kind === "rats") {
      const r = addWire(props.doc, h.a, h.b, { sch: { points: [] } });
      if (r.ok) {
        props.commit(r.doc, "Connection drawn in the schematic.");
        selectOnly({ links: [r.id!] });
      } else props.notify(r.message ?? "Could not route that connection", "warn");
      return;
    }
    if (e.shiftKey) setDragBoth({ kind: "marquee", ax: wx, ay: wy, bx: wx, by: wy, additive: true });
    else setDragBoth({ kind: "pending", sx, sy, tx0: v.tx, ty0: v.ty });
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const [sx, sy] = local(e.clientX, e.clientY);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: sx, y: sy });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const p0 = pinch.current;
      setVp((v) => {
        const s = Math.max(MIN_S, Math.min(MAX_S, v.s * (d / (p0.d || d))));
        const k = s / v.s;
        return { s, tx: mx - (p0.mx - v.tx) * k, ty: my - (p0.my - v.ty) * k };
      });
      pinch.current = { d, mx, my };
      return;
    }
    const [wx, wy] = toWorld(sx, sy);
    const dr = dragRef.current;
    if (dr) {
      if (dr.kind === "pending" && Math.hypot(sx - dr.sx, sy - dr.sy) > 3) setDragBoth({ ...dr, kind: "pan" });
      else if (dr.kind === "pan") setVp((v) => ({ ...v, tx: dr.tx0 + sx - dr.sx, ty: dr.ty0 + sy - dr.sy }));
      else if (dr.kind === "move") {
        const dx = Math.round(wx - dr.wx0);
        const dy = Math.round(wy - dr.wy0);
        const moved = dr.moved || Math.hypot(sx - dr.sx, sy - dr.sy) > 3;
        if (dx !== dr.dx || dy !== dr.dy || moved !== dr.moved) setDragBoth({ ...dr, dx, dy, moved });
      } else if (dr.kind === "marquee") setDragBoth({ ...dr, bx: wx, by: wy });
      if (dr.kind !== "pending") return;
    }
    // Hover feedback.
    const t = props.tool;
    const h = t.kind === "wire" || t.kind === "probe" ? hitConnect(wx, wy) : t.kind === "select" ? hitSelect(wx, wy) : null;
    setHover((prev) => {
      const same2 = JSON.stringify(prev) === JSON.stringify(h);
      return same2 ? prev : h;
    });
    const k = hitNetKey(h);
    if (k !== hoverNetRef.current) {
      hoverNetRef.current = k;
      props.hoverNet(k);
    }
    const snapped: Pt = h && (h.kind === "pin" || h.kind === "node" || h.kind === "wire") ? [h.x, h.y] : [Math.round(wx), Math.round(wy)];
    setCursor((c) => (c && same(c, snapped) ? c : snapped));
  };
  const hoverNetRef = useRef<string | null>(null);

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const dr = dragRef.current;
    setDragBoth(null);
    if (!dr) return;
    const [sx, sy] = local(e.clientX, e.clientY);
    const [wx, wy] = toWorld(sx, sy);
    if (dr.kind === "pending") {
      if (props.tool.kind === "select") {
        if (props.selection.parts.length || props.selection.links.length || props.selection.nodes.length) props.select(EMPTY_SEL);
      } else toolClick(wx, wy);
      return;
    }
    if (dr.kind === "move") {
      if (dr.dx || dr.dy) props.commit(moveSch(props.doc, dr.parts, dr.dx, dr.dy, dr.nodes));
      else if (!dr.moved && dr.wasSelected && !dr.shift && (props.selection.parts.length + props.selection.nodes.length > 1)) {
        const isPart = props.doc.parts.some((p) => p.id === dr.clickedId);
        selectOnly(isPart ? { parts: [dr.clickedId] } : { nodes: [dr.clickedId] });
      }
      return;
    }
    if (dr.kind === "marquee") {
      const x0 = Math.min(dr.ax, dr.bx);
      const x1 = Math.max(dr.ax, dr.bx);
      const y0 = Math.min(dr.ay, dr.by);
      const y1 = Math.max(dr.ay, dr.by);
      const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      const parts = props.doc.parts.filter((p) => {
        const [a, b, c, d] = partBounds(p);
        return inside(a, b) && inside(c, d);
      }).map((p) => p.id);
      const nodes = props.doc.nodes.filter((n) => inside(n.x, n.y)).map((n) => n.id);
      const links = decor.wires.filter((w) => w.path.every(([x, y]) => inside(x, y))).map((w) => w.id);
      const sel = props.selection;
      props.select(
        dr.additive
          ? { parts: [...new Set([...sel.parts, ...parts])], nodes: [...new Set([...sel.nodes, ...nodes])], links: [...new Set([...sel.links, ...links])] }
          : { parts, nodes, links },
      );
    }
  };

  const onPointerLeave = () => {
    if (!dragRef.current) {
      setHover(null);
      setCursor(null);
      if (hoverNetRef.current !== null) {
        hoverNetRef.current = null;
        props.hoverNet(null);
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const [sx, sy] = local(e.clientX, e.clientY);
    const [wx, wy] = toWorld(sx, sy);
    const t = props.tool;
    if (t.kind === "wire") {
      const d0 = draftRef.current;
      if (!d0) return;
      const h = hitConnect(wx, wy);
      if (h) return; // single clicks already handled pins, nodes and wires
      const g: Pt = [Math.round(wx), Math.round(wy)];
      const trimmed = { ...d0, points: d0.points.filter((p) => !same(p, g)) };
      // Drop a corner that was only added for the bend at g.
      return finishWire(trimmed, { free: g }, g);
    }
    if (t.kind === "select") {
      const h = hitPart(wx, wy, props.doc);
      if (h?.kind === "part") {
        const p = props.doc.parts.find((x) => x.id === h.part);
        if (p?.kind === "switch") {
          const r = setParam(props.doc, p.id, "closed", paramOf(p, "closed") !== true);
          if (r.ok) props.commit(r.doc, `${p.ref} ${paramOf(p, "closed") !== true ? "closed" : "opened"}.`);
        }
      }
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (e.key === " ") {
      spaceRef.current = true;
      e.preventDefault();
      return;
    }
    const d0 = draftRef.current;
    if (e.key === "Escape") {
      if (d0) {
        setDraft(null);
        e.stopPropagation();
        e.preventDefault();
      } else if (props.tool.kind !== "select") {
        props.setTool({ kind: "select" });
        e.stopPropagation();
      }
      return;
    }
    if (d0 && (e.key === "Backspace" || e.key === "Delete")) {
      e.preventDefault();
      e.stopPropagation();
      setDraft(d0.points.length ? { ...d0, points: d0.points.slice(0, -1) } : null);
      return;
    }
    if (d0 && e.key === "/") {
      e.preventDefault();
      e.stopPropagation();
      setVertFirst((v) => !v);
    }
  };
  const onKeyUp = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (e.key === " ") spaceRef.current = false;
  };

  // ---------- Drag and drop from the palette ----------

  const onDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes(PART_DRAG_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };
  const onDrop = (e: React.DragEvent) => {
    const kind = e.dataTransfer.getData(PART_DRAG_MIME);
    if (!kind) return;
    e.preventDefault();
    const [sx, sy] = local(e.clientX, e.clientY);
    const [wx, wy] = toWorld(sx, sy);
    const r = addPart(props.doc, kind, { sch: { x: Math.round(wx), y: Math.round(wy), rot: 0 } });
    if (!r.ok) return props.notify(r.message ?? "Could not place the part", "warn");
    props.commit(r.doc, r.message);
    selectOnly({ parts: [r.id!] });
  };

  // ---------- Derived rendering data ----------

  const hlKey = highlightNet ?? hitNetKey(hover);
  const selParts = useMemo(() => new Set(selection.parts), [selection.parts]);
  const selLinks = useMemo(() => new Set(selection.links), [selection.links]);
  const selNodes = useMemo(() => new Set(selection.nodes), [selection.nodes]);

  const wireNet = useMemo(() => new Map(decor.wires.map((w) => [w.id, netKey(w.a)])), [decor, netKey]);

  // ---------- Keyboard access to parts and wires ----------

  // After a keyboard delete, focus moves to the neighbouring item (or the canvas) once the new document renders.
  useEffect(() => {
    const k = pendingFocus.current;
    if (!k) return;
    pendingFocus.current = null;
    const el = k === "svg" ? null : itemEls.current.get(k);
    (el ?? svgRef.current)?.focus({ preventScroll: true });
  }, [doc]);

  // Keep the focused item on screen (Tab onto an item outside the view, or arrows moving it out).
  useEffect(() => {
    if (!focused) return;
    let b: [number, number, number, number] | null = null;
    if (focused.kind === "part") {
      const p = doc.parts.find((x) => x.id === focused.id);
      if (p) b = partBounds(p);
    } else {
      const w = decor.wires.find((x) => x.id === focused.id);
      if (w?.path.length) {
        const xs = w.path.map((q) => q[0]);
        const ys = w.path.map((q) => q[1]);
        b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      }
    }
    const el = svgRef.current;
    if (!b || !el) return;
    const r = el.getBoundingClientRect();
    const v = vpRef.current;
    const m = 24;
    const [x0, y0, x1, y1] = [b[0] * v.s + v.tx, b[1] * v.s + v.ty, b[2] * v.s + v.tx, b[3] * v.s + v.ty];
    if (x0 >= m && y0 >= m && x1 <= r.width - m && y1 <= r.height - m) return;
    const cx = (b[0] + b[2]) / 2;
    const cy = (b[1] + b[3]) / 2;
    setVp({ ...v, tx: r.width / 2 - cx * v.s, ty: r.height / 2 - cy * v.s });
  }, [focused, doc, decor]);

  const itemKey = (e: React.KeyboardEvent<SVGGElement>, kind: "part" | "wire", id: string) => {
    if (props.tool.kind !== "select" || dragRef.current) return;
    const ctx: ItemContext = { view: "sch", doc: props.doc, selection: props.selection, commit: props.commit, select: props.select, notify: props.notify };
    const r: ItemKeyResult = kind === "part" ? partKey(e, id, ctx) : wireKey(e, id, ctx);
    if (!r.deleted) return;
    const next =
      kind === "part"
        ? neighbour(props.doc.parts.map((p) => p.id), id, new Set(r.deleted.parts))
        : neighbour(decor.wires.map((w) => w.id), id, new Set(r.deleted.links));
    pendingFocus.current = next ? `${kind === "part" ? "p" : "w"}:${next}` : "svg";
  };
  const itemFocus = (kind: "part" | "wire", id: string) => () => setFocused({ kind, id });
  const itemBlur = () => setFocused(null);
  // A click must not move focus off the canvas onto the item (pointer behaviour and Space-to-pan stay as they were).
  const keepCanvasFocus = (e: React.MouseEvent) => e.preventDefault();

  const resById = useMemo(() => new Map((result?.parts ?? []).map((r) => [r.id, r])), [result]);
  const tags = useMemo(() => (result && overlays.voltages ? voltageTags(displayDoc, result, decor.wires) : []), [result, overlays.voltages, displayDoc, decor]);

  const currents = useMemo(() => {
    if (!result || !overlays.currents) return [];
    const out: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; tx: number; ty: number; anchor: "start" | "middle" | "end"; text: string; dur: number }> = [];
    for (const p of displayDoc.parts) {
      const spec = specOf(p.kind);
      const r = resById.get(p.id);
      if (!spec || !r || spec.pins.length !== 2 || r.i === null || Math.abs(r.i) < 1e-9) continue;
      const a = schPinPos(p, spec.pins[0].id)!;
      const b = schPinPos(p, spec.pins[1].id)!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const sgn = Math.sign(r.i);
      const ux = ((b[0] - a[0]) / len) * sgn;
      const uy = ((b[1] - a[1]) / len) * sgn;
      const [x0, y0, x1, y1] = partBounds(p);
      const horiz = x1 - x0 >= y1 - y0;
      const cx = horiz ? (x0 + x1) / 2 : x0 - 1.3;
      const cy = horiz ? y0 - 2.1 : (y0 + y1) / 2;
      const L = 1.1;
      // Speed ∝ log of |I|: 1 µA → slow, 1 A → fast (relative only).
      const mag = Math.log10(Math.abs(r.i) / 1e-6);
      const dur = Math.max(0.35, 2.4 - mag * 0.35);
      out.push({
        id: p.id,
        x1: cx - ux * L,
        y1: cy - uy * L,
        x2: cx + ux * L,
        y2: cy + uy * L,
        tx: horiz ? cx + 1.6 : cx - 0.6,
        ty: horiz ? cy : cy + 2.1,
        anchor: horiz ? "start" : "end",
        text: fmtI(r.i),
        dur,
      });
    }
    return out;
  }, [result, overlays.currents, displayDoc, resById]);

  // Draft preview path.
  const preview = useMemo(() => {
    if (!draft) return null;
    const end = cursor ?? [draft.sx, draft.sy];
    const pts = withCorner(draft.points, [draft.sx, draft.sy], end);
    return orth([[draft.sx, draft.sy], ...pts, end]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, cursor, vertFirst]);

  const ghost = useMemo<Part | null>(() => {
    if (tool.kind !== "place" || !cursor) return null;
    const spec = specOf(tool.part);
    if (!spec) return null;
    return { id: "__ghost", ref: `${spec.prefix}?`, kind: tool.part, params: defaultParams(tool.part), sch: { x: cursor[0], y: cursor[1], rot: 0 } };
  }, [tool, cursor]);

  const s = vp.s;
  const cursorStyle: CSSProperties["cursor"] =
    drag?.kind === "pan" ? "grabbing" : spaceRef.current ? "grab" : tool.kind === "wire" || tool.kind === "place" || tool.kind === "probe" ? "crosshair" : hover?.kind === "part" || hover?.kind === "node" ? "move" : hover?.kind === "rats" ? "pointer" : "default";

  const minor = s;
  const major = s * 10;
  const hint =
    tool.kind === "wire"
      ? draft
        ? "Click empty grid to bend · click a pin, junction or wire to finish · double-click to end in free space · / flips the corner · Backspace undoes a bend · Esc cancels"
        : "Wire: click a pin, a junction or an existing wire to start"
      : tool.kind === "place"
        ? "Click to place · Esc cancels"
        : tool.kind === "probe"
          ? `Probe ${tool.slot.toUpperCase()}: click a pin, wire or junction`
          : beginner
            ? "Drag to pan · scroll to zoom · Shift-drag to select an area · double-click a switch to toggle it"
            : null;

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-[#04070d]" onDragOver={onDragOver} onDrop={onDrop}>
      <svg
        ref={svgRef}
        role="application"
        aria-label={`Schematic editor: ${doc.parts.length} parts, ${decor.wires.length} wires. Tab to a part or wire; Enter selects, arrow keys move (Shift: 5 steps), R rotates, Delete removes. Escape cancels.`}
        aria-roledescription="schematic canvas"
        tabIndex={0}
        className="block h-full w-full touch-none select-none outline-none focus-visible:outline-none"
        style={{ cursor: cursorStyle }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id={`${uid}-mi`} width={minor} height={minor} patternUnits="userSpaceOnUse" x={vp.tx % minor} y={vp.ty % minor}>
            <circle cx={0.5} cy={0.5} r={0.75} fill="#9fb3c8" opacity={s >= 7 ? 0.22 : 0} />
          </pattern>
          <pattern id={`${uid}-ma`} width={major} height={major} patternUnits="userSpaceOnUse" x={vp.tx % major} y={vp.ty % major}>
            <circle cx={0.75} cy={0.75} r={1.1} fill="#9fb3c8" opacity={0.42} />
          </pattern>
          <style>{`.${uid}-flow{stroke-dasharray:3 5;animation:${uid}-march var(--d,1s) linear infinite}@keyframes ${uid}-march{to{stroke-dashoffset:-16}}`}</style>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${uid}-mi)`} />
        <rect width="100%" height="100%" fill={`url(#${uid}-ma)`} />

        <g transform={`translate(${vp.tx} ${vp.ty}) scale(${s})`}>
          {/* Ratsnest: connected (on the breadboard) but not drawn here. */}
          {rats.map((r, i) => (
            <line key={`r${i}`} x1={r.pa[0]} y1={r.pa[1]} x2={r.pb[0]} y2={r.pb[1]} stroke={hover?.kind === "rats" && hover.a === r.a ? CYAN : GOLD} strokeOpacity={0.75} strokeWidth={1.1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke">
              <title>Connected on the breadboard — not drawn yet. Click to draw it.</title>
            </line>
          ))}

          {/* Wires */}
          {decor.wires.map((w) => {
            const sel = selLinks.has(w.id);
            const hl = hlKey !== null && wireNet.get(w.id) === hlKey;
            const pts = w.path.map((p) => p.join(",")).join(" ");
            return (
              <g key={w.id}>
                {sel && <polyline points={pts} fill="none" stroke={CYAN} strokeOpacity={0.22} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
                <polyline points={pts} fill="none" stroke={sel || hl ? CYAN : hover?.kind === "wire" && hover.link === w.id ? "#c7d7e6" : WIRE} strokeWidth={SW} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}

          {/* Junction dots (never at plain crossings) and dangling ends */}
          {decor.dots.map(([x, y], i) => (
            <circle key={`d${i}`} cx={x} cy={y} r={0.36} fill={WIRE} />
          ))}
          {decor.dangling.map(([x, y], i) => (
            <circle key={`g${i}`} cx={x} cy={y} r={0.32} fill="none" stroke={GOLD} strokeWidth={1.2} vectorEffect="non-scaling-stroke">
              <title>Wire ends in empty space</title>
            </circle>
          ))}
          {displayDoc.nodes
            .filter((n) => selNodes.has(n.id))
            .map((n) => (
              <circle key={`sn${n.id}`} cx={n.x} cy={n.y} r={0.6} fill="none" stroke={CYAN} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
            ))}

          {/* Parts */}
          {displayDoc.parts.map((p) => {
            const r = resById.get(p.id);
            const emit = p.kind === "led" && r?.brightness !== undefined && r.brightness > 0.02 ? ledColour(p) : undefined;
            const selected = selParts.has(p.id);
            return (
              <g
                key={p.id}
                ref={itemRef(`p:${p.id}`)}
                data-part={p.id}
                role="button"
                tabIndex={0}
                aria-label={partLabel(p)}
                aria-pressed={selected}
                onFocus={itemFocus("part", p.id)}
                onBlur={itemBlur}
                onKeyDown={(e) => itemKey(e, "part", p.id)}
                onMouseDown={keepCanvasFocus}
                style={{ outline: "none", ...(emit ? { filter: `drop-shadow(0 0 ${2 + 5 * Math.min(1, r!.brightness!)}px ${ledColour(p)})` } : {}) }}
              >
                <PartGlyph part={p} selected={selected} emit={emit} />
              </g>
            );
          })}

          {/* Wires as keyboard targets (after the parts, so Tab visits parts first). Drawn above, so no pointer events here. */}
          <g pointerEvents="none">
            {decor.wires.map((w) => {
              const pts = w.path.map((q) => q.join(",")).join(" ");
              const isFocused = focused?.kind === "wire" && focused.id === w.id;
              return (
                <g
                  key={w.id}
                  ref={itemRef(`w:${w.id}`)}
                  role="button"
                  tabIndex={0}
                  aria-label={wireLabel(displayDoc, netlist, w)}
                  aria-pressed={selLinks.has(w.id)}
                  onFocus={itemFocus("wire", w.id)}
                  onBlur={itemBlur}
                  onKeyDown={(e) => itemKey(e, "wire", w.id)}
                  style={{ outline: "none" }}
                >
                  <polyline points={pts} fill="none" stroke="transparent" strokeWidth={SW} vectorEffect="non-scaling-stroke" />
                  {isFocused && (
                    <>
                      <polyline points={pts} fill="none" stroke={FOCUS_RING} strokeOpacity={0.3} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                      <polyline points={pts} fill="none" stroke={FOCUS_RING} strokeWidth={2} strokeDasharray="5 3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </>
                  )}
                </g>
              );
            })}
          </g>

          {/* Keyboard focus ring on the focused part. */}
          {focused?.kind === "part" &&
            (() => {
              const p = displayDoc.parts.find((x) => x.id === focused.id);
              if (!p) return null;
              const [x0, y0, x1, y1] = partBounds(p);
              const pad = 0.7;
              return (
                <rect
                  x={x0 - pad}
                  y={y0 - pad}
                  width={x1 - x0 + 2 * pad}
                  height={y1 - y0 + 2 * pad}
                  rx={0.5}
                  fill="none"
                  stroke={FOCUS_RING}
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              );
            })()}

          {/* Pin markers: unconnected (open ring), highlighted net (cyan dot) */}
          {displayDoc.parts.flatMap((p) =>
            (specOf(p.kind)?.pins ?? []).map((pin) => {
              const pos = schPinPos(p, pin.id)!;
              const k = `p:${p.id}.${pin.id}`;
              const open = unconnected.has(k);
              const hl = hlKey !== null && netlist.ofPin.get(k)?.key === hlKey;
              if (!open && !hl) return null;
              return hl ? (
                <circle key={k} cx={pos[0]} cy={pos[1]} r={0.3} fill={CYAN} />
              ) : (
                <circle key={k} cx={pos[0]} cy={pos[1]} r={0.28} fill="#04070d" stroke={MUTED} strokeWidth={1} vectorEffect="non-scaling-stroke">
                  <title>{`${p.ref} ${pin.name}: not connected`}</title>
                </circle>
              );
            }),
          )}

          {/* Hover target ring */}
          {hover && (hover.kind === "pin" || hover.kind === "node" || (hover.kind === "wire" && tool.kind !== "select")) && (
            <circle cx={hover.x} cy={hover.y} r={0.7} fill="none" stroke={CYAN} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
          )}

          {/* Results overlays */}
          {currents.map((c) => (
            <g key={`i${c.id}`} style={{ pointerEvents: "none" }}>
              <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke={CYAN} strokeOpacity={0.35} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
              <line
                x1={c.x1}
                y1={c.y1}
                x2={c.x2}
                y2={c.y2}
                stroke={CYAN}
                strokeWidth={1.6}
                vectorEffect="non-scaling-stroke"
                className={reducedMotion ? undefined : `${uid}-flow`}
                style={{ ["--d" as string]: `${c.dur}s` } as CSSProperties}
              />
              <polygon
                points={(() => {
                  const ux = c.x2 - c.x1;
                  const uy = c.y2 - c.y1;
                  const m = Math.hypot(ux, uy) || 1;
                  const [dx, dy] = [ux / m, uy / m];
                  const bx = c.x2 - dx * 0.55;
                  const by = c.y2 - dy * 0.55;
                  return `${c.x2},${c.y2} ${bx - dy * 0.3},${by + dx * 0.3} ${bx + dy * 0.3},${by - dx * 0.3}`;
                })()}
                fill={CYAN}
              />
              <text x={c.tx} y={c.ty} fontSize={0.85} fontFamily="var(--font-mono)" fill={CYAN} textAnchor={c.anchor} dominantBaseline="middle">
                {c.text}
              </text>
              <title>Conventional current from the calculated DC solution (direction and magnitude), not a physical simulation of electrons.</title>
            </g>
          ))}
          {tags.map((t) => {
            const w = t.text.length * 0.52 + 0.8;
            const hl = hlKey === t.key;
            return (
              <g key={`v${t.key}`} style={{ pointerEvents: "none" }}>
                <rect x={t.x + 0.4} y={t.y - 1.9} width={w} height={1.3} rx={0.3} fill="#04070d" fillOpacity={0.92} stroke={hl ? CYAN : GOLD} strokeOpacity={0.8} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <text x={t.x + 0.4 + w / 2} y={t.y - 1.23} fontSize={0.82} fontFamily="var(--font-mono)" fill={GOLD} textAnchor="middle" dominantBaseline="middle">
                  {t.text}
                </text>
              </g>
            );
          })}

          {/* Wire draft */}
          {preview && (
            <>
              <polyline points={preview.map((p) => p.join(",")).join(" ")} fill="none" stroke={CYAN} strokeWidth={SW} strokeDasharray="5 3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              <circle cx={draft!.sx} cy={draft!.sy} r={0.3} fill={CYAN} />
            </>
          )}

          {/* Marquee */}
          {drag?.kind === "marquee" && (
            <rect
              x={Math.min(drag.ax, drag.bx)}
              y={Math.min(drag.ay, drag.by)}
              width={Math.abs(drag.bx - drag.ax)}
              height={Math.abs(drag.by - drag.ay)}
              fill="rgba(34,211,238,0.06)"
              stroke={CYAN}
              strokeDasharray="4 3"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}

          {ghost && <PartGlyph part={ghost} selected={false} ghost />}
        </g>
      </svg>

      {doc.parts.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <p className="m-0 max-w-[36ch] text-center text-[14px] text-[var(--muted)]">Drag parts from the palette onto the grid, or tap a part and then the canvas. Wire them with the wire tool (W).</p>
        </div>
      )}
      {hint && (
        <div className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-120px)] rounded-[var(--radius-xs)] border border-[var(--border)] bg-[rgba(5,8,15,0.85)] px-2 py-1 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
          {hint}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-2 right-2 rounded-[var(--radius-xs)] border border-[var(--border)] bg-[rgba(5,8,15,0.85)] px-2 py-1 font-[family-name:var(--font-mono)] text-[11px] tabular-nums text-[var(--muted)]">
        {cursor ? `${cursor[0]}, ${cursor[1]} · ` : ""}
        {Math.round((s / 10) * 100)}%
      </div>
    </div>
  );
}
