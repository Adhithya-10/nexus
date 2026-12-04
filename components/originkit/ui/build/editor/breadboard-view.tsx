"use client";

// The breadboard canvas: an 830-point "black edition" solderless board with realistic parts, jumper wires, net
// highlighting and DC result overlays. It edits the shared CircuitDoc only through lib/nexus/circuit/edit.ts commands
// handed to props.commit; drags and the rubber-band wire are local visual state until the drop.
//
// World units are hole pitches (0.1 in). Interaction:
//   select tool  click part = select (shift adds) · drag part = move, snapped to holes, seats on drop
//                drag from a free hole or a supply post = draw a jumper · drag on empty space = pan
//                click a switch = toggle it
//   wire tool    click hole/post, then another hole/post (or drag between them) · Esc cancels
//   place tool   click drops the part · probe tool: click anything on a net
//   everywhere   wheel / pinch = zoom about the pointer · middle-drag or Space+drag = pan

import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";

import { boardHoles, busOf, COLUMNS, describeBus, holeAt, holeById, holesOnBus, RAILS, railX, ROW_Y, STRIP_ROWS_BOTTOM, STRIP_ROWS_TOP, CHANNEL_Y, type Hole } from "@/lib/nexus/circuit/board";
import { addPart, addWire, leadHoles, moveBb, occupiedHoles, setParam } from "@/lib/nexus/circuit/edit";
import { endKey, linkTouchesPart, rotateOffset, type BbPlacement, type CircuitDoc, type End, type Link, type Part } from "@/lib/nexus/circuit/model";
import { ratsnest } from "@/lib/nexus/circuit/nets";
import { paramOf, specOf } from "@/lib/nexus/circuit/parts";
import { formatSI } from "@/lib/nexus/units";

import { FOCUS_RING, neighbour, partKey, wireKey, wireLabel, type ItemContext } from "./a11y";
import { BbDefs, PartArt } from "./bb-art";
import { accessibleName, BB_COLOURS, BOARD_BOX, endPos, localBox, pinAt, unionBox, valueLabel, worldBox, type Box } from "./bb-geometry";
import { EMPTY_SEL, PART_DRAG_MIME, type SolvedResult, type ViewProps } from "./types";

type ViewT = { x: number; y: number; k: number };
const BASE_K = 18;
const MIN_K = 4;
const MAX_K = 90;
const HOLE = 0.44;

// ---------- Static board layer ----------

const holeRect = (h: Hole, s = HOLE) => `M${h.x - s / 2} ${h.y - s / 2}h${s}v${s}h${-s}z`;

const BoardLayer = memo(function BoardLayer({ split }: { split: boolean }) {
  const holes = boardHoles(split);
  const holePath = holes.map((h) => holeRect(h)).join("");
  const clipPath = holes.map((h) => `M${h.x - 0.13} ${h.y + 0.08}h0.26v0.09h-0.26z`).join("");
  const [x0, y0, x1, y1] = BOARD_BOX;
  const cols: number[] = [1];
  for (let c = 5; c <= COLUMNS; c += 5) cols.push(c);
  const railLine = (y: number, colour: string) => {
    if (!split) return <line x1={railX(1) - 0.6} y1={y} x2={railX(50) + 0.6} y2={y} stroke={colour} strokeWidth={0.09} strokeLinecap="round" opacity={0.85} />;
    return (
      <>
        <line x1={railX(1) - 0.6} y1={y} x2={railX(25) + 0.6} y2={y} stroke={colour} strokeWidth={0.09} strokeLinecap="round" opacity={0.85} />
        <line x1={railX(26) - 0.6} y1={y} x2={railX(50) + 0.6} y2={y} stroke={colour} strokeWidth={0.09} strokeLinecap="round" opacity={0.85} />
      </>
    );
  };
  return (
    <g aria-hidden="true">
      <rect x={x0 + 0.25} y={y0 + 0.4} width={x1 - x0} height={y1 - y0} rx={0.7} fill="#000" opacity={0.55} />
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={0.7} fill="url(#nxbb-board)" stroke={BB_COLOURS.bodyEdge} strokeWidth={0.08} />
      <rect x={x0 + 0.12} y={y0 + 0.1} width={x1 - x0 - 0.24} height={0.5} rx={0.25} fill="#fff" opacity={0.035} />
      {/* Rail / terminal-area separations and the centre channel. */}
      <rect x={x0 + 0.3} y={1.9} width={x1 - x0 - 0.6} height={0.18} rx={0.09} fill="#0b0d11" opacity={0.7} />
      <rect x={x0 + 0.3} y={13.92} width={x1 - x0 - 0.6} height={0.18} rx={0.09} fill="#0b0d11" opacity={0.7} />
      <rect x={x0 + 0.3} y={CHANNEL_Y - 0.42} width={x1 - x0 - 0.6} height={0.84} rx={0.12} fill="#090b0e" />
      <rect x={x0 + 0.3} y={CHANNEL_Y - 0.42} width={x1 - x0 - 0.6} height={0.12} fill="#000" opacity={0.6} />
      {/* Rail stripes: red + outside the blue − on top, mirrored at the bottom. */}
      {railLine(-0.62, BB_COLOURS.railRed)}
      {railLine(1.62, BB_COLOURS.railBlue)}
      {railLine(14.38, BB_COLOURS.railRed)}
      {railLine(16.62, BB_COLOURS.railBlue)}
      {RAILS.map((r) => (
        <g key={r.id} fontSize={0.62} fill={r.polarity === "+" ? BB_COLOURS.railRed : BB_COLOURS.railBlue} textAnchor="middle">
          <text x={1.15} y={r.y + 0.22}>{r.polarity}</text>
          <text x={63.05} y={r.y + 0.22}>{r.polarity}</text>
        </g>
      ))}
      <path d={holePath} fill={BB_COLOURS.hole} stroke="#20242c" strokeWidth={0.04} />
      <path d={clipPath} fill={BB_COLOURS.clip} opacity={0.55} />
      <g fontSize={0.5} fill={BB_COLOURS.label} textAnchor="middle">
        {[...STRIP_ROWS_TOP, ...STRIP_ROWS_BOTTOM].map((r) => (
          <g key={r}>
            <text x={0.05} y={ROW_Y[r] + 0.18}>{r}</text>
            <text x={64.0} y={ROW_Y[r] + 0.18}>{r}</text>
          </g>
        ))}
        {cols.map((c) => (
          <g key={c}>
            <text x={c} y={2.4}>{c}</text>
            <text x={c} y={14.05}>{c}</text>
          </g>
        ))}
      </g>
    </g>
  );
});

// ---------- Jumper wire geometry ----------

function jumperPath(a: [number, number], b: [number, number], points?: ReadonlyArray<readonly [number, number]>): string {
  if (points && points.length) return `M${a[0]} ${a[1]}` + points.map(([x, y]) => `L${x} ${y}`).join("") + `L${b[0]} ${b[1]}`;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return `M${a[0]} ${a[1]}`;
  // A gentle arc, bowing upward (towards −y) like a jumper lifted off the board.
  const bow = Math.min(2.2, len * 0.22);
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const cx = (a[0] + b[0]) / 2 + nx * bow;
  const cy = (a[1] + b[1]) / 2 + ny * bow;
  return `M${a[0]} ${a[1]}Q${cx} ${cy} ${b[0]} ${b[1]}`;
}

/** Point at parameter t on the default jumper path (for mid-labels). */
const midOf = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// ---------- View ----------

type Drag = {
  ids: string[];
  base: Map<string, BbPlacement>;
  start: [number, number];
  dx: number;
  dy: number;
  moved: boolean;
  clicked: string;
};
type Wiring = { from: End; fromPos: [number, number]; viaDrag: boolean; startScreen: [number, number] };
type Pan = { start: [number, number]; view: ViewT; moved: boolean; clearOnClick: boolean };

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function BreadboardView(props: ViewProps) {
  const { doc, netlist, result, selection, tool, overlays, reducedMotion, beginner } = props;
  const split = doc.board.splitRails;
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ViewT>({ x: 40, y: 80, k: BASE_K });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const fittedRef = useRef(false);

  const [hover, setHover] = useState<{ end: End | null; screen: [number, number] } | null>(null);
  const [ratsHover, setRatsHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [wiring, setWiring] = useState<Wiring | null>(null);
  const wiringRef = useRef<Wiring | null>(null);
  const [pointer, setPointer] = useState<[number, number] | null>(null);
  const panRef = useRef<Pan | null>(null);
  const [panning, setPanning] = useState(false);
  const spaceRef = useRef(false);
  const touches = useRef(new Map<number, [number, number]>());
  const pinchRef = useRef<{ d: number; mid: [number, number]; view: ViewT } | null>(null);

  const propsRef = useRef(props);
  propsRef.current = props;

  const setDragS = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const setWiringS = (w: Wiring | null) => {
    wiringRef.current = w;
    setWiring(w);
  };

  // ---------- Coordinates ----------

  const toWorld = useCallback((cx: number, cy: number): [number, number] => {
    const r = svgRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    if (!r) return [0, 0];
    return [(cx - r.left - v.x) / v.k, (cy - r.top - v.y) / v.k];
  }, []);

  // ---------- Tray (parts not on the breadboard) ----------

  const tray = useMemo(() => {
    const items = doc.parts.filter((p) => !p.bb && specOf(p.kind) && specOf(p.kind)!.bb !== "none" && p.kind !== "ground");
    if (!items.length) return null;
    let minY = BOARD_BOX[1];
    for (const p of doc.parts) if (p.bb) minY = Math.min(minY, worldBox(p.kind, p.bb)[1]);
    const boxes = items.map((p) => localBox(p.kind));
    const lowest = Math.max(...boxes.map((b) => b[3]));
    const highest = Math.min(...boxes.map((b) => b[1]));
    const pinY = minY - 2.2 - lowest;
    const at = new Map<string, BbPlacement>();
    let cursor = 0.5;
    items.forEach((p, i) => {
      const b = boxes[i];
      at.set(p.id, { x: cursor - b[0], y: pinY, rot: 0 });
      cursor += b[2] - b[0] + 1.6;
    });
    const box: Box = [-0.5, pinY + highest - 1.0, Math.max(cursor, 14), pinY + lowest + 0.8];
    return { items, at, box };
  }, [doc.parts]);

  /** Where a part is drawn right now: dragged, in the tray, or at its stored placement. */
  const placementOf = useCallback(
    (p: Part): BbPlacement | undefined => {
      const base = drag?.base.get(p.id);
      if (base) return { ...base, x: base.x + drag!.dx, y: base.y + drag!.dy };
      return p.bb ?? tray?.at.get(p.id);
    },
    [drag, tray],
  );

  // ---------- Fit / zoom ----------

  const bounds = useCallback((): Box => {
    let b: Box = BOARD_BOX;
    for (const p of propsRef.current.doc.parts) if (p.bb) b = unionBox(b, worldBox(p.kind, p.bb));
    if (tray) b = unionBox(b, [tray.box[0], tray.box[1] - 1.2, tray.box[2], tray.box[3]]);
    return b;
  }, [tray]);

  const fit = useCallback(() => {
    const [w, h] = sizeRef.current;
    if (!w || !h) return;
    const [x0, y0, x1, y1] = bounds();
    const pad = 2;
    const k = Math.max(MIN_K, Math.min(MAX_K, Math.min(w / (x1 - x0 + 2 * pad), h / (y1 - y0 + 2 * pad))));
    setView({ k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k });
  }, [bounds]);

  const zoomAt = useCallback((f: number, sx: number, sy: number) => {
    setView((v) => {
      const k = Math.max(MIN_K, Math.min(MAX_K, v.k * f));
      const r = k / v.k;
      return { k, x: sx - (sx - v.x) * r, y: sy - (sy - v.y) * r };
    });
  }, []);

  useImperativeHandle(
    props.handleRef,
    () => ({
      fit,
      zoom: (f: number) => zoomAt(f, sizeRef.current[0] / 2, sizeRef.current[1] / 2),
      center: () => {
        const v = viewRef.current;
        return [(sizeRef.current[0] / 2 - v.x) / v.k, (sizeRef.current[1] / 2 - v.y) / v.k];
      },
    }),
    [fit, zoomAt],
  );

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize([r.width, r.height]);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!fittedRef.current && size[0] > 0 && size[1] > 0) {
      fittedRef.current = true;
      fit();
    }
  }, [size, fit]);

  // Wheel: pinch / ctrl+wheel / mouse wheel zoom; two-finger trackpad scroll pans.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      // Mouse wheels send large whole-number steps (or line/page modes); trackpads send small, fractional or 2-axis
      // deltas. Pinch arrives as ctrl+wheel.
      const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
      if (!e.ctrlKey && !mouseWheel) {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
        return;
      }
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), sx, sy);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Keys: Escape cancels; Space held = pan.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === "Escape") {
        if (wiringRef.current) setWiringS(null);
        if (dragRef.current) setDragS(null);
        if (propsRef.current.tool.kind !== "select") propsRef.current.setTool({ kind: "select" });
      }
      if (e.key === " " && document.activeElement === svgRef.current) {
        spaceRef.current = true;
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " ") spaceRef.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // A tool change cancels a half-drawn wire.
  useEffect(() => {
    if (tool.kind !== "wire" && wiringRef.current && !wiringRef.current.viaDrag) setWiringS(null);
  }, [tool.kind]);

  // ---------- Nets ----------

  /** Net root of every bus (strip / rail conductor). A bus with no links is its own singleton root. */
  const busRoot = useMemo(() => {
    const m = new Map<string, string>();
    for (const h of boardHoles(split)) if (!m.has(h.bus)) m.set(h.bus, netlist.uf.find(`@bus:${h.bus}`));
    return m;
  }, [netlist, split]);

  const netOfEnd = useCallback(
    (e: End): string => {
      if (e.t === "hole") {
        const bus = busOf(e.hole, split);
        return bus ? busRoot.get(bus)! : netlist.uf.find(endKey(e));
      }
      return netlist.uf.find(endKey(e));
    },
    [busRoot, netlist, split],
  );

  const netName = useCallback((key: string) => netlist.nets.find((n) => n.key === key), [netlist]);

  const hoverNet = hover?.end ? netOfEnd(hover.end) : null;
  const highlightKey = hoverNet ?? props.highlightNet;
  const lastHoverNet = useRef<string | null>(null);
  useEffect(() => {
    if (hoverNet !== lastHoverNet.current) {
      lastHoverNet.current = hoverNet;
      propsRef.current.hoverNet(hoverNet && netlist.nets.some((n) => n.key === hoverNet) ? hoverNet : null);
    }
  }, [hoverNet, netlist]);

  // ---------- Hit testing ----------

  const offBoardPins = useMemo(() => {
    const out: Array<{ end: End; pos: [number, number]; part: Part; name: string }> = [];
    for (const p of doc.parts) {
      const spec = specOf(p.kind);
      if (!spec || spec.bb !== "off-board" || !p.bb) continue;
      for (const pin of spec.pins) {
        const pos = pinAt(p.kind, pin.id, p.bb);
        if (pos) out.push({ end: { t: "pin", part: p.id, pin: pin.id }, pos, part: p, name: pin.name });
      }
    }
    return out;
  }, [doc.parts]);

  const hitPin = useCallback(
    (w: [number, number]) => {
      let best: (typeof offBoardPins)[number] | null = null;
      let bd = 0.5;
      for (const p of offBoardPins) {
        const d = Math.hypot(p.pos[0] - w[0], p.pos[1] - w[1]);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    },
    [offBoardPins],
  );

  const hitHole = useCallback(
    (w: [number, number]): Hole | undefined => {
      const h = holeAt(Math.round(w[0]), Math.round(w[1]), split);
      if (!h) return undefined;
      return Math.abs(h.x - w[0]) <= 0.48 && Math.abs(h.y - w[1]) <= 0.48 ? h : undefined;
    },
    [split],
  );

  const used = useMemo(() => occupiedHoles(doc), [doc]);

  // ---------- Commands ----------

  const commitDrag = useCallback((d: Drag) => {
    const p = propsRef.current;
    let next: CircuitDoc = p.doc;
    // Lift every moving part first so they can swap holes among themselves, then drop them in place.
    d.ids.forEach((id, i) => {
      next = moveBb(next, id, { x: 10000 + i * 20, y: 10000, rot: d.base.get(id)!.rot }).doc;
    });
    const msgs: string[] = [];
    for (const id of d.ids) {
      const b = d.base.get(id)!;
      const r = moveBb(next, id, { x: b.x + d.dx, y: b.y + d.dy, rot: b.rot });
      next = r.doc;
      if (r.message) msgs.push(r.message);
    }
    p.commit(next, msgs.length ? msgs.join(" ") : undefined);
  }, []);

  const finishWire = useCallback((to: End) => {
    const w = wiringRef.current;
    const p = propsRef.current;
    setWiringS(null);
    if (!w) return;
    if (endKey(w.from) === endKey(to)) return;
    const r = addWire(p.doc, w.from, to, { bb: { colour: p.wireColour } });
    if (!r.ok) p.notify(r.message ?? "Could not add the wire", "warn");
    else p.commit(r.doc);
  }, []);

  const placeAt = useCallback((kind: string, w: [number, number]) => {
    const p = propsRef.current;
    const spec = specOf(kind);
    if (!spec) return;
    if (spec.bb === "none") {
      p.notify(`${spec.name} is schematic-only: place it in the schematic view.`, "info");
      return;
    }
    const r = addPart(p.doc, kind, { bb: { x: Math.round(w[0]), y: Math.round(w[1]), rot: 0 } });
    if (!r.ok) {
      p.notify(r.message ?? "Could not place the part", "warn");
      return;
    }
    p.commit(r.doc, r.message);
    if (r.id) p.select({ parts: [r.id], links: [], nodes: [] });
  }, []);

  // ---------- Pointer handling ----------

  const endUnder = useCallback(
    (w: [number, number]): End | null => {
      const pin = hitPin(w);
      if (pin) return pin.end;
      const h = hitHole(w);
      return h ? { t: "hole", hole: h.id } : null;
    },
    [hitPin, hitHole],
  );

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current!;
    svg.focus({ preventScroll: true });
    const w = toWorld(e.clientX, e.clientY);
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()];
        pinchRef.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], view: viewRef.current };
        setDragS(null);
        panRef.current = null;
        setPanning(false);
        return;
      }
    }
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // Not an active pointer (synthetic event): capture is an optimisation only.
    }
    const sx = e.clientX;
    const sy = e.clientY;
    if (e.button === 1 || spaceRef.current) {
      e.preventDefault();
      panRef.current = { start: [sx, sy], view: viewRef.current, moved: false, clearOnClick: false };
      setPanning(true);
      return;
    }
    if (e.button !== 0) return;
    const p = propsRef.current;
    const target = e.target as Element;
    const partEl = target.closest("[data-part]");
    const linkEl = target.closest("[data-link]");
    const ratsEl = target.closest("[data-rats]");

    if (p.tool.kind === "place") {
      placeAt(p.tool.part, w);
      p.setTool({ kind: "select" });
      return;
    }

    if (p.tool.kind === "probe") {
      let key: string | null = null;
      if (partEl) {
        const part = p.doc.parts.find((x) => x.id === partEl.getAttribute("data-part"));
        const at = part && placementOf(part);
        if (part && at) {
          let bd = Infinity;
          for (const pin of specOf(part.kind)?.pins ?? []) {
            const pos = pinAt(part.kind, pin.id, at)!;
            const d = Math.hypot(pos[0] - w[0], pos[1] - w[1]);
            if (d < bd) {
              bd = d;
              key = netlist.uf.find(`p:${part.id}.${pin.id}`);
            }
          }
        }
      } else if (linkEl) {
        const l = p.doc.links.find((x) => x.id === linkEl.getAttribute("data-link"));
        if (l) key = netOfEnd(l.a);
      } else {
        const end = endUnder(w);
        if (end) key = netOfEnd(end);
      }
      if (key && netlist.nets.some((n) => n.key === key)) p.probe(key);
      else p.notify("That point is not connected to any part.", "info");
      return;
    }

    // Completing a click-click wire.
    if (wiringRef.current) {
      const end = endUnder(w);
      if (end) finishWire(end);
      else if (!partEl && !linkEl) setWiringS(null);
      return;
    }

    const pinHit = hitPin(w);
    const holeHit = !partEl && !linkEl ? hitHole(w) : undefined;
    const freeHole = holeHit && !used.has(holeHit.id) ? holeHit : undefined;
    const startWire = (from: End, pos: [number, number]) => {
      setWiringS({ from, fromPos: pos, viaDrag: p.tool.kind !== "wire", startScreen: [sx, sy] });
      setPointer(pos);
    };

    if (p.tool.kind === "wire") {
      if (pinHit) return startWire(pinHit.end, pinHit.pos);
      if (holeHit) {
        if (used.has(holeHit.id)) return p.notify(`Hole ${holeHit.label} is already used: one lead or wire per hole.`, "warn");
        return startWire({ t: "hole", hole: holeHit.id }, [holeHit.x, holeHit.y]);
      }
    } else {
      // Select tool: a post or a free hole starts a dragged jumper.
      if (pinHit) return startWire(pinHit.end, pinHit.pos);
      if (freeHole) return startWire({ t: "hole", hole: freeHole.id }, [freeHole.x, freeHole.y]);
    }

    if (ratsEl && p.tool.kind === "select") return;

    if (linkEl) {
      const id = linkEl.getAttribute("data-link")!;
      const has = p.selection.links.includes(id);
      if (e.shiftKey) p.select({ ...p.selection, links: has ? p.selection.links.filter((x) => x !== id) : [...p.selection.links, id] });
      else p.select({ parts: [], links: [id], nodes: [] });
      return;
    }

    if (partEl) {
      const id = partEl.getAttribute("data-part")!;
      const has = p.selection.parts.includes(id);
      if (e.shiftKey) {
        p.select({ ...p.selection, parts: has ? p.selection.parts.filter((x) => x !== id) : [...p.selection.parts, id] });
        return;
      }
      const ids = has ? p.selection.parts.filter((x) => p.doc.parts.some((q) => q.id === x && (q.bb || tray?.at.has(x)))) : [id];
      if (!has) p.select({ parts: [id], links: [], nodes: [] });
      const base = new Map<string, BbPlacement>();
      for (const pid of ids) {
        const part = p.doc.parts.find((q) => q.id === pid);
        const at = part && (part.bb ?? tray?.at.get(pid));
        if (at) base.set(pid, at);
      }
      setDragS({ ids: [...base.keys()], base, start: w, dx: 0, dy: 0, moved: false, clicked: id });
      return;
    }

    panRef.current = { start: [sx, sy], view: viewRef.current, moved: false, clearOnClick: true };
    setPanning(true);
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, [e.clientX, e.clientY]);
      const pinch = pinchRef.current;
      if (pinch && touches.current.size === 2) {
        const [a, b] = [...touches.current.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const r = svgRef.current!.getBoundingClientRect();
        const v0 = pinch.view;
        const k = Math.max(MIN_K, Math.min(MAX_K, v0.k * (d / pinch.d)));
        const wx = (pinch.mid[0] - r.left - v0.x) / v0.k;
        const wy = (pinch.mid[1] - r.top - v0.y) / v0.k;
        setView({ k, x: mid[0] - r.left - wx * k, y: mid[1] - r.top - wy * k });
        return;
      }
    }
    const w = toWorld(e.clientX, e.clientY);
    const pan = panRef.current;
    if (pan) {
      const dx = e.clientX - pan.start[0];
      const dy = e.clientY - pan.start[1];
      if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
      if (pan.moved) setView({ ...pan.view, x: pan.view.x + dx, y: pan.view.y + dy });
      return;
    }
    const d = dragRef.current;
    if (d) {
      const dx = Math.round(w[0] - d.start[0]);
      const dy = Math.round(w[1] - d.start[1]);
      if (dx !== d.dx || dy !== d.dy || (!d.moved && (dx || dy))) setDragS({ ...d, dx, dy, moved: d.moved || dx !== 0 || dy !== 0 });
      return;
    }
    if (wiringRef.current) setPointer(w);
    // Hover: off-board pin, else a hole.
    const r = svgRef.current!.getBoundingClientRect();
    // Over a part or wire, only its posts count (the holes underneath are covered).
    const overItem = (e.target as Element).closest("[data-part],[data-link]");
    const end = overItem ? (hitPin(w)?.end ?? null) : endUnder(w);
    const screen: [number, number] = [e.clientX - r.left, e.clientY - r.top];
    setHover((h) => {
      const same = h && ((h.end && end && endKey(h.end) === endKey(end)) || (!h.end && !end));
      if (same && h && Math.abs(h.screen[0] - screen[0]) < 24 && Math.abs(h.screen[1] - screen[1]) < 24) return h;
      return end ? { end, screen } : null;
    });
  };

  const onPointerUp = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      touches.current.delete(e.pointerId);
      if (touches.current.size < 2) pinchRef.current = null;
    }
    const svg = svgRef.current!;
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    const p = propsRef.current;
    const pan = panRef.current;
    if (pan) {
      panRef.current = null;
      setPanning(false);
      if (!pan.moved && pan.clearOnClick && p.tool.kind === "select") p.select(EMPTY_SEL);
      return;
    }
    const d = dragRef.current;
    if (d) {
      setDragS(null);
      if (d.moved && (d.dx !== 0 || d.dy !== 0)) commitDrag(d);
      else if (d.moved) return;
      else {
        const part = p.doc.parts.find((x) => x.id === d.clicked);
        if (part?.kind === "switch") {
          const r = setParam(p.doc, part.id, "closed", !(paramOf(part, "closed") === true));
          if (r.ok) p.commit(r.doc, `${part.ref} ${paramOf(part, "closed") === true ? "opened" : "closed"}.`);
        }
      }
      return;
    }
    const wire = wiringRef.current;
    if (wire) {
      const moved = Math.hypot(e.clientX - wire.startScreen[0], e.clientY - wire.startScreen[1]) > 6;
      if (!moved) {
        // A click on a hole with the select tool is not a wire: treat it as a click on empty board.
        if (wire.viaDrag) {
          setWiringS(null);
          p.select(EMPTY_SEL);
        }
        return;
      }
      const end = endUnder(toWorld(e.clientX, e.clientY));
      if (end && endKey(end) !== endKey(wire.from)) finishWire(end);
      else if (wire.viaDrag) setWiringS(null);
    }
  };

  const onPointerLeave = () => setHover(null);

  // ---------- HTML5 drop from the palette ----------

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
    placeAt(kind, toWorld(e.clientX, e.clientY));
  };

  // ---------- Derived drawing data ----------

  const resultById = useMemo(() => new Map((result?.parts ?? []).map((r) => [r.id, r])), [result]);

  const posOverride = useCallback((p: Part) => placementOf(p), [placementOf]);

  const wires = useMemo(() => {
    const out: Array<{ l: Link; a: [number, number]; b: [number, number]; d: string }> = [];
    for (const l of doc.links) {
      if (l.kind !== "wire" || !(l.bb || l.a.t === "hole" || l.b.t === "hole")) continue;
      const a = endPos(doc, l.a, posOverride);
      const b = endPos(doc, l.b, posOverride);
      if (!a || !b) continue;
      out.push({ l, a, b, d: jumperPath(a, b, l.bb?.points) });
    }
    return out;
  }, [doc, posOverride]);

  const rats = useMemo(() => {
    if (drag) return [];
    return ratsnest(doc, "bb", (e) => endPos(doc, e))
      .map(([a, b]) => [endPos(doc, a), endPos(doc, b)] as const)
      .filter((x): x is readonly [[number, number], [number, number]] => !!x[0] && !!x[1]);
  }, [doc, drag]);

  // Holes to highlight: hovered bus (amber-ish), highlighted net (cyan), drag targets (green / amber).
  const busHighlight = useMemo(() => {
    if (!hover?.end || hover.end.t !== "hole") return "";
    const bus = busOf(hover.end.hole, split);
    return bus ? holesOnBus(bus, split).map((h) => holeRect(h, HOLE + 0.1)).join("") : "";
  }, [hover, split]);

  const netHighlight = useMemo(() => {
    if (!highlightKey) return "";
    return boardHoles(split)
      .filter((h) => busRoot.get(h.bus) === highlightKey)
      .map((h) => holeRect(h, HOLE + 0.14))
      .join("");
  }, [highlightKey, busRoot, split]);

  const dragTargets = useMemo(() => {
    if (!drag || !drag.moved) return null;
    const except = new Set(doc.links.filter((l) => l.kind === "seat" && drag.ids.some((id) => linkTouchesPart(l, id))).map((l) => l.id));
    const occ = occupiedHoles(doc, except);
    const ok: string[] = [];
    const bad: string[] = [];
    const claimed = new Set<string>();
    for (const id of drag.ids) {
      const part = doc.parts.find((p) => p.id === id);
      if (!part || specOf(part.kind)?.bb !== "board") continue;
      const b = drag.base.get(id)!;
      const leads = leadHoles(part.kind, { x: b.x + drag.dx, y: b.y + drag.dy, rot: b.rot });
      const holes = leads.map((l) => holeAt(l.x, l.y, split));
      const near = leads.some((l) => l.y > -2 && l.y < 18 && l.x > -1 && l.x < 65);
      if (!near) continue;
      const good = holes.every((h, i) => h && h.x === leads[i].x && h.y === leads[i].y && !occ.has(h.id) && !claimed.has(h.id));
      leads.forEach((l, i) => {
        const h = holes[i];
        const rect = `M${l.x - 0.3} ${l.y - 0.3}h0.6v0.6h-0.6z`;
        (good ? ok : bad).push(rect);
        if (h) claimed.add(h.id);
      });
    }
    return { ok: ok.join(""), bad: bad.join("") };
  }, [drag, doc, split]);

  const selParts = useMemo(() => new Set(selection.parts), [selection.parts]);
  const selLinks = useMemo(() => new Set(selection.links), [selection.links]);

  // ---------- Keyboard access to parts and jumpers (a11y.ts) ----------
  // Items are focused by Tab only (a click keeps focusing the canvas, so pointer behaviour and Space-to-pan are as before).

  const [focused, setFocused] = useState<{ kind: "part" | "wire"; id: string } | null>(null);
  const itemEls = useRef(new Map<string, SVGGElement>());
  const pendingFocus = useRef<string | null>(null);
  const wiresRef = useRef(wires);
  wiresRef.current = wires;

  const items: ItemHandlers = useMemo(
    () => ({
      ref: (key: string) => (el: SVGGElement | null) => {
        if (el) itemEls.current.set(key, el);
        else itemEls.current.delete(key);
      },
      focus: (kind: "part" | "wire", id: string) => setFocused({ kind, id }),
      blur: () => setFocused(null),
      keepCanvasFocus: (e: React.MouseEvent) => e.preventDefault(),
      key: (e: React.KeyboardEvent<SVGGElement>, kind: "part" | "wire", id: string) => {
        const p = propsRef.current;
        if (p.tool.kind !== "select" || dragRef.current || wiringRef.current) return;
        const ctx: ItemContext = { view: "bb", doc: p.doc, selection: p.selection, commit: p.commit, select: p.select, notify: p.notify };
        const r = kind === "part" ? partKey(e, id, ctx) : wireKey(e, id, ctx);
        if (!r.deleted) return;
        const drawn = (prefix: string, ids: string[]) => ids.filter((x) => itemEls.current.has(`${prefix}:${x}`));
        const next =
          kind === "part"
            ? neighbour(drawn("p", p.doc.parts.map((x) => x.id)), id, new Set(r.deleted.parts))
            : neighbour(drawn("w", wiresRef.current.map((w) => w.l.id)), id, new Set(r.deleted.links));
        pendingFocus.current = next ? `${kind === "part" ? "p" : "w"}:${next}` : "svg";
      },
    }),
    [],
  );

  // After a keyboard delete, focus moves to the neighbouring item (or the canvas) once the new document renders.
  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    const el = key === "svg" ? null : itemEls.current.get(key);
    (el ?? svgRef.current)?.focus({ preventScroll: true });
  }, [doc]);

  // Keep the focused item on screen (Tab onto an item outside the view, or arrows moving it out).
  useEffect(() => {
    if (!focused) return;
    let b: Box | null = null;
    if (focused.kind === "part") {
      const part = doc.parts.find((x) => x.id === focused.id);
      const at = part && placementOf(part);
      if (part && at) b = worldBox(part.kind, at);
    } else {
      const w = wires.find((x) => x.l.id === focused.id);
      if (w) b = [Math.min(w.a[0], w.b[0]), Math.min(w.a[1], w.b[1]), Math.max(w.a[0], w.b[0]), Math.max(w.a[1], w.b[1])];
    }
    const [sw, sh] = sizeRef.current;
    if (!b || !sw || !sh) return;
    const v = viewRef.current;
    const m = 24;
    const [x0, y0, x1, y1] = [b[0] * v.k + v.x, b[1] * v.k + v.y, b[2] * v.k + v.x, b[3] * v.k + v.y];
    if (x0 >= m && y0 >= m && x1 <= sw - m && y1 <= sh - m) return;
    setView({ ...v, x: sw / 2 - ((b[0] + b[2]) / 2) * v.k, y: sh / 2 - ((b[1] + b[3]) / 2) * v.k });
  }, [focused, doc, wires, placementOf]);

  // Pins on the highlighted net (rings).
  const netPins = useMemo(() => {
    if (!highlightKey) return [] as Array<[number, number]>;
    const net = netlist.nets.find((n) => n.key === highlightKey);
    if (!net) return [];
    const out: Array<[number, number]> = [];
    for (const e of net.pins) {
      const part = doc.parts.find((p) => p.id === e.part);
      const at = part && placementOf(part);
      if (!part || !at || specOf(part.kind)?.bb === "none") continue;
      const pos = pinAt(part.kind, e.pin, at);
      if (pos) out.push(pos);
    }
    return out;
  }, [highlightKey, netlist, doc.parts, placementOf]);

  // Voltage tags: one per non-ground net, at the first pin of that net that is drawn here.
  const vTags = useMemo(() => {
    if (!result || !overlays.voltages) return [];
    const out: Array<{ key: string; x: number; y: number; text: string; name: string }> = [];
    for (const n of result.nodes) {
      if (n.v === null || n.net === "0") continue;
      const net = netlist.nets.find((x) => x.key === n.key);
      if (!net || net.ground) continue;
      for (const e of net.pins) {
        const part = doc.parts.find((p) => p.id === e.part);
        if (!part?.bb || specOf(part.kind)?.bb === "none") continue;
        const pos = pinAt(part.kind, e.pin, part.bb);
        if (!pos) continue;
        out.push({ key: n.key, x: pos[0], y: pos[1], text: formatSI(n.v, "V", 4).text, name: n.net });
        break;
      }
    }
    return out;
  }, [result, overlays.voltages, netlist, doc.parts]);

  // ---------- Render ----------

  const k = view.k;
  const showValues = k >= 15;
  const cursor = panning
    ? "grabbing"
    : tool.kind === "wire" || tool.kind === "probe" || wiring
      ? "crosshair"
      : tool.kind === "place"
        ? "copy"
        : drag?.moved
          ? "grabbing"
          : "default";

  const hoverInfo = (() => {
    if (!hover?.end || drag || panning) return null;
    const key = netOfEnd(hover.end);
    const net = netName(key);
    const v = net && result ? result.nodes.find((n) => n.key === key)?.v : undefined;
    let head = "";
    let sub = "";
    if (hover.end.t === "hole") {
      const h = holeById(hover.end.hole, split);
      if (!h) return null;
      head = h.label;
      sub = describeBus(h.bus);
    } else {
      const e = hover.end;
      if (e.t !== "pin") return null;
      const pin = offBoardPins.find((p) => p.end.t === "pin" && p.end.part === e.part && p.end.pin === e.pin);
      if (!pin) return null;
      head = `${pin.part.ref} · ${pin.name}`;
      sub = beginner ? "Drag from here to run a jumper wire" : "post";
    }
    return { head, sub, net: net?.name, v };
  })();

  const ariaLabel = `Breadboard view: ${doc.parts.filter((p) => p.bb).length} parts on the canvas, ${wires.length} jumper wires.${tool.kind === "wire" ? " Wire tool: click two holes to connect them." : ""}`;

  return (
    <div
      ref={wrapRef}
      className="relative h-full w-full overflow-hidden"
      style={{ background: "radial-gradient(120% 90% at 50% 40%, #0b111c 0%, #05080f 70%)" }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <svg
        ref={svgRef}
        role="application"
        aria-label={ariaLabel}
        tabIndex={0}
        width="100%"
        height="100%"
        className="block select-none outline-none"
        style={{ touchAction: "none", cursor, fontFamily: "var(--font-mono)" } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <linearGradient id="nxbb-board" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1b1f26" />
            <stop offset="0.5" stopColor={BB_COLOURS.body} />
            <stop offset="1" stopColor="#111419" />
          </linearGradient>
          <pattern id="nxbb-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="#1a2335" opacity="0.55" />
          </pattern>
          <BbDefs />
          <style>{`
            @keyframes nxbb-flow { from { transform: translateX(0px); } to { transform: translateX(0.55px); } }
            .nxbb-flow { animation: nxbb-flow var(--nxbb-dur, 1s) linear infinite; }
            .nxbb-part:hover .nxbb-hit { stroke: rgba(34,211,238,0.35); }
          `}</style>
        </defs>
        <rect width="100%" height="100%" fill="url(#nxbb-dots)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${k})`}>
          {tray && (
            <g>
              <rect x={tray.box[0]} y={tray.box[1]} width={tray.box[2] - tray.box[0]} height={tray.box[3] - tray.box[1]} rx={0.5} fill="rgba(12,18,32,0.55)" stroke="#2a3550" strokeWidth={0.06} strokeDasharray="0.3 0.25" />
              <text x={tray.box[0] + 0.3} y={tray.box[1] - 0.45} fontSize={0.6} fill="#9aa4b6">
                Not on the breadboard · drag onto the board (connections are kept)
              </text>
            </g>
          )}
          <BoardLayer split={split} />
          {busHighlight && <path d={busHighlight} fill="none" stroke="#f2f5fa" strokeOpacity={0.55} strokeWidth={0.07} pointerEvents="none" />}
          {netHighlight && <path d={netHighlight} fill="rgba(34,211,238,0.16)" stroke={BB_COLOURS.accent} strokeWidth={0.07} pointerEvents="none" />}

          <PartsLayer
            doc={doc}
            placementOf={placementOf}
            selParts={selParts}
            focusId={focused?.kind === "part" ? focused.id : null}
            items={items}
            dragging={drag?.moved ? drag.ids : null}
            result={result}
            resultById={resultById}
            overlays={overlays}
            reducedMotion={reducedMotion}
            showValues={showValues}
          />

          {dragTargets && (
            <g pointerEvents="none">
              <path d={dragTargets.ok} fill="rgba(52,211,153,0.28)" stroke={BB_COLOURS.ok} strokeWidth={0.07} />
              <path d={dragTargets.bad} fill="rgba(245,165,36,0.22)" stroke={BB_COLOURS.warn} strokeWidth={0.07} />
            </g>
          )}

          {/* Jumper wires. */}
          <g>
            {wires.map(({ l, a, b, d }) => {
              const sel = selLinks.has(l.id);
              const inNet = highlightKey !== null && netOfEnd(l.a) === highlightKey;
              const colour = l.bb?.colour ?? "#f5c542";
              const isFocused = focused?.kind === "wire" && focused.id === l.id;
              return (
                <g
                  key={l.id}
                  data-link={l.id}
                  ref={items.ref(`w:${l.id}`)}
                  role="button"
                  tabIndex={0}
                  aria-label={wireLabel(doc, netlist, l, "Jumper")}
                  aria-pressed={sel}
                  onFocus={() => items.focus("wire", l.id)}
                  onBlur={items.blur}
                  onKeyDown={(e) => items.key(e, "wire", l.id)}
                  onMouseDown={items.keepCanvasFocus}
                  style={{ cursor: tool.kind === "select" ? "pointer" : undefined, outline: "none" }}
                >
                  {isFocused && <path d={d} fill="none" stroke={FOCUS_RING} strokeOpacity={0.35} strokeWidth={0.95} strokeLinecap="round" pointerEvents="none" />}
                  <path d={d} fill="none" stroke="transparent" strokeWidth={0.8} />
                  {(sel || inNet) && <path d={d} fill="none" stroke={BB_COLOURS.accent} strokeOpacity={sel ? 0.9 : 0.55} strokeWidth={0.62} strokeLinecap="round" />}
                  <path d={d} fill="none" stroke="#000" strokeOpacity={0.45} strokeWidth={0.36} strokeLinecap="round" transform="translate(0.1 0.16)" />
                  <path d={d} fill="none" stroke={colour} strokeWidth={0.32} strokeLinecap="round" />
                  <path d={d} fill="none" stroke="#fff" strokeOpacity={0.22} strokeWidth={0.08} strokeLinecap="round" transform="translate(-0.04 -0.06)" />
                  <circle cx={a[0]} cy={a[1]} r={0.16} fill="url(#nxbb-metal)" />
                  <circle cx={b[0]} cy={b[1]} r={0.16} fill="url(#nxbb-metal)" />
                  {isFocused && <path d={d} fill="none" stroke={FOCUS_RING} strokeWidth={0.08} strokeDasharray="0.3 0.18" strokeLinecap="round" pointerEvents="none" />}
                  <title>{`Jumper ${a && l.a.t === "hole" ? l.a.hole : "post"} → ${l.b.t === "hole" ? l.b.hole : "post"}`}</title>
                </g>
              );
            })}
          </g>

          {/* Ratsnest: connected electrically (schematic, labels) but not wired here. */}
          {rats.map(([a, b], i) => (
            <g key={i} data-rats={i} onPointerEnter={() => setRatsHover(i)} onPointerLeave={() => setRatsHover((h) => (h === i ? null : h))}>
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="transparent" strokeWidth={0.6} />
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={BB_COLOURS.accent} strokeOpacity={ratsHover === i ? 0.95 : 0.6} strokeWidth={0.07} strokeDasharray="0.32 0.24" />
              {ratsHover === i && (
                <text x={midOf(a, b)[0]} y={midOf(a, b)[1] - 0.45} fontSize={0.5} textAnchor="middle" fill={BB_COLOURS.accent} paintOrder="stroke" stroke="#05080f" strokeWidth={0.18}>
                  Connected in the schematic · add a jumper
                </text>
              )}
            </g>
          ))}

          {/* Highlighted net: rings on its pins. */}
          {netPins.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={0.42} fill="none" stroke={BB_COLOURS.accent} strokeWidth={0.09} pointerEvents="none" />
          ))}

          {/* Voltage tags. */}
          {vTags.map((t) => {
            const label = `${t.name}  ${t.text}`;
            const w = label.length * 0.31 + 0.7;
            return (
              <g key={t.key} transform={`translate(${t.x} ${t.y})`} pointerEvents="none">
                <line x1={0} y1={0} x2={0.35} y2={-0.75} stroke={BB_COLOURS.gold} strokeWidth={0.05} strokeOpacity={0.8} />
                <circle r={0.11} fill={BB_COLOURS.gold} />
                <rect x={0.35} y={-1.25} width={w} height={0.82} rx={0.41} fill="rgba(5,8,15,0.88)" stroke={BB_COLOURS.gold} strokeOpacity={0.55} strokeWidth={0.05} />
                <text x={0.35 + w / 2} y={-0.69} fontSize={0.5} textAnchor="middle" fill={BB_COLOURS.gold} style={{ fontVariantNumeric: "tabular-nums" }}>
                  {label}
                </text>
              </g>
            );
          })}

          {/* Rubber-band jumper being drawn. */}
          {wiring && pointer && (
            <g pointerEvents="none">
              <path d={jumperPath(wiring.fromPos, pointer)} fill="none" stroke={props.wireColour} strokeOpacity={0.85} strokeWidth={0.3} strokeLinecap="round" />
              <circle cx={wiring.fromPos[0]} cy={wiring.fromPos[1]} r={0.3} fill="none" stroke={BB_COLOURS.accent} strokeWidth={0.08} />
              <circle cx={pointer[0]} cy={pointer[1]} r={0.18} fill={props.wireColour} />
            </g>
          )}
        </g>
      </svg>

      {/* Hover tooltip. */}
      {hoverInfo && hover && (
        <div
          className="pointer-events-none absolute z-10 max-w-[260px] rounded-[var(--radius-sm)] border border-[var(--border)] bg-[rgba(8,12,20,0.94)] px-2.5 py-1.5 text-[12px] leading-snug shadow-[0_8px_24px_-8px_rgba(0,0,0,0.8)]"
          style={{ left: Math.min(hover.screen[0] + 14, size[0] - 240), top: Math.max(4, hover.screen[1] - 54) }}
        >
          <div className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{hoverInfo.head}</div>
          <div className="text-[var(--muted)]">{hoverInfo.sub}</div>
          {hoverInfo.net && (
            <div className="font-[family-name:var(--font-mono)] text-[var(--accent)]">
              net {hoverInfo.net}
              {hoverInfo.v !== undefined && hoverInfo.v !== null && <span className="text-[var(--gold)]"> · {formatSI(hoverInfo.v, "V", 4).text}</span>}
            </div>
          )}
        </div>
      )}

      {/* Wire-in-progress hint. */}
      {wiring && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[rgba(8,12,20,0.9)] px-3 py-1 text-[12px] text-[var(--muted)]">
          {wiring.viaDrag ? "Release on a hole or post to connect" : "Click a second hole or post · Esc to cancel"}
        </div>
      )}

      {result && overlays.currents && (
        <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[rgba(8,12,20,0.85)] px-2 py-1 text-[11px] text-[var(--muted)]">
          <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
            <path d="M2 2l3 3-3 3M8 2l3 3-3 3M14 2l3 3-3 3" fill="none" stroke="#22d3ee" strokeWidth="1.4" />
          </svg>
          Calculated DC currents (conventional direction, not simulated electrons)
        </div>
      )}
    </div>
  );
}

// ---------- Parts layer ----------

type ItemHandlers = {
  ref(key: string): (el: SVGGElement | null) => void;
  focus(kind: "part" | "wire", id: string): void;
  blur(): void;
  keepCanvasFocus(e: React.MouseEvent): void;
  key(e: React.KeyboardEvent<SVGGElement>, kind: "part" | "wire", id: string): void;
};

type PartsLayerProps = {
  doc: CircuitDoc;
  placementOf: (p: Part) => BbPlacement | undefined;
  selParts: ReadonlySet<string>;
  focusId: string | null;
  items: ItemHandlers;
  dragging: ReadonlyArray<string> | null;
  result: SolvedResult | null;
  resultById: ReadonlyMap<string, SolvedResult["parts"][number]>;
  overlays: ViewProps["overlays"];
  reducedMotion: boolean;
  showValues: boolean;
};

/** Draw order: board parts, then off-board blocks; the dragged ones last so they float above. */
const PartsLayer = memo(function PartsLayer({ doc, placementOf, selParts, focusId, items, dragging, resultById, overlays, reducedMotion, showValues }: PartsLayerProps) {
  const drawn = doc.parts
    .map((p) => ({ p, at: placementOf(p), spec: specOf(p.kind) }))
    .filter((x): x is { p: Part; at: BbPlacement; spec: NonNullable<ReturnType<typeof specOf>> } => !!x.at && !!x.spec && x.spec.bb !== "none" && !(x.p.kind === "ground" && !x.p.bb));
  const order = (x: (typeof drawn)[number]) => (dragging?.includes(x.p.id) ? 2 : x.spec.bb === "off-board" ? 1 : 0);
  drawn.sort((a, b) => order(a) - order(b));
  return (
    <g>
      {drawn.map(({ p, at, spec }) => {
        const r = resultById.get(p.id);
        const box = localBox(p.kind);
        const selected = selParts.has(p.id);
        const wb = worldBox(p.kind, at);
        const lift = dragging?.includes(p.id);
        // Current chevrons: along the first→second terminal axis, direction from the sign of the calculated current.
        let flow: { x: number; y: number; dir: number; dur: number; text: string } | null = null;
        if (r && overlays.currents && r.i !== null && Math.abs(r.i) > 1e-9 && spec.pins.length >= 2 && spec.sim === "supported") {
          const p0 = spec.pins[0].bb;
          const p1 = spec.pins[1].bb;
          const t = Math.max(0, Math.min(1, (Math.log10(Math.abs(r.i)) + 9) / 9));
          const below = p.kind === "vsource" || p.kind === "isource";
          flow = {
            x: (p0[0] + p1[0]) / 2,
            y: below ? box[3] + 0.5 : box[1] - 0.45,
            dir: (Math.sign(r.i) || 1) * Math.sign(p1[0] - p0[0] || 1),
            dur: 2.6 - 2.1 * t,
            text: formatSI(Math.abs(r.i), "A", 3).text,
          };
        }
        const flowWorld = flow ? rotateOffset(flow.x, flow.y, at.rot) : null;
        return (
          <g key={p.id}>
            <g
              data-part={p.id}
              className="nxbb-part"
              ref={items.ref(`p:${p.id}`)}
              role="button"
              tabIndex={0}
              aria-label={accessibleName(p)}
              aria-pressed={selected}
              onFocus={() => items.focus("part", p.id)}
              onBlur={items.blur}
              onKeyDown={(e) => items.key(e, "part", p.id)}
              onMouseDown={items.keepCanvasFocus}
              transform={`translate(${at.x} ${at.y}) rotate(${at.rot})`}
              style={{ cursor: "grab", outline: "none", opacity: lift ? 0.92 : 1, filter: lift ? "drop-shadow(0 6px 6px rgba(0,0,0,0.6))" : undefined }}
            >
              <rect className="nxbb-hit" x={box[0] - 0.15} y={box[1] - 0.15} width={box[2] - box[0] + 0.3} height={box[3] - box[1] + 0.3} rx={0.3} fill="transparent" stroke="transparent" strokeWidth={0.06} />
              {/* The drawing's own labels repeat what the part's name says; hidden so screen readers hear the name once. */}
              <g aria-hidden="true">
                <PartArt part={p} brightness={r?.brightness} current={p.kind === "vsource" ? r?.i : undefined} />
              </g>
              {selected && (
                <rect x={box[0] - 0.25} y={box[1] - 0.25} width={box[2] - box[0] + 0.5} height={box[3] - box[1] + 0.5} rx={0.35} fill="rgba(34,211,238,0.06)" stroke={BB_COLOURS.accent} strokeWidth={0.08} pointerEvents="none" />
              )}
              {focusId === p.id && (
                <rect x={box[0] - 0.45} y={box[1] - 0.45} width={box[2] - box[0] + 0.9} height={box[3] - box[1] + 0.9} rx={0.45} fill="none" stroke={FOCUS_RING} strokeWidth={0.1} strokeDasharray="0.35 0.2" pointerEvents="none" />
              )}
              {flow && (
                <g transform={`translate(${flow.x} ${flow.y}) scale(${flow.dir} 1)`} pointerEvents="none">
                  <g className={reducedMotion ? undefined : "nxbb-flow"} style={{ ["--nxbb-dur" as string]: `${flow.dur.toFixed(2)}s` } as CSSProperties}>
                    {[-0.825, -0.275, 0.275].map((x, i) => (
                      <path key={i} d={`M${x - 0.12} -0.2L${x + 0.1} 0L${x - 0.12} 0.2`} fill="none" stroke={BB_COLOURS.accent} strokeWidth={0.1} strokeLinecap="round" strokeLinejoin="round" opacity={i === 1 ? 0.95 : 0.55} />
                    ))}
                  </g>
                </g>
              )}
            </g>
            {/* Upright labels in world space. */}
            <g pointerEvents="none" textAnchor="middle">
              <text x={(wb[0] + wb[2]) / 2} y={wb[1] - 0.3} fontSize={0.6} fill={selected ? BB_COLOURS.accent : "#d7dde8"} paintOrder="stroke" stroke="#05080f" strokeWidth={0.16} fontWeight={600}>
                {p.ref}
                {showValues && valueLabel(p) && (
                  <tspan fill={BB_COLOURS.gold} fontWeight={400} fontSize={0.5}>
                    {`  ${valueLabel(p)}`}
                  </tspan>
                )}
              </text>
              {flow && flowWorld && showValues && (
                <text x={at.x + flowWorld[0]} y={at.y + flowWorld[1] + (flow.y < 0 && at.rot === 0 ? -0.35 : 0.75)} fontSize={0.42} fill={BB_COLOURS.accent} paintOrder="stroke" stroke="#05080f" strokeWidth={0.14} style={{ fontVariantNumeric: "tabular-nums" }}>
                  {flow.text}
                </text>
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
});
