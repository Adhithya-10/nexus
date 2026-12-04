"use client";

// PCB studio (Build → PCB tab): a two-layer board for the open circuit.
//
// The board is its own document (lib/nexus/pcb, millimetres) synced from the circuit's netlist: footprints come from the
// verified library with explicit pin → pad maps, nets from the circuit. Every edit is a pure command with its own undo
// history. Connectivity, ratsnest and DRC are recomputed from the geometry after every edit, so a connection counts
// only when copper actually joins the pads. Views (routing, top, bottom, realistic) all draw the same document.

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useModalFocus } from "../shared/modal-focus";

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { specOf } from "@/lib/nexus/circuit/parts";
import {
  DRC_NOT_CHECKED,
  EXCELLON_FEATURES,
  GERBER_FEATURES,
  PCB_EXAMPLES,
  addTracePath,
  addVia,
  allPcbExports,
  deletePcbItems,
  emptyPcb,
  footprintById,
  footprintChoices,
  footprintCourtyard,
  moveFootprint,
  netAt,
  outlinePolygon,
  padCentre,
  pcbNeedsSync,
  pointSegment,
  rotateFootprint,
  route45,
  runDrc,
  setOutline,
  setRules,
  setTraceWidth,
  syncPcb,
  type CopperLayer,
  type DrcIssue,
  type PcbDoc,
  type SyncReport,
  type Vec,
} from "@/lib/nexus/pcb";
import { canRedo, canUndo, historyOf, push, redo as redoH, undo as undoH, type History } from "@/lib/nexus/circuit/history";
import { loadBoard, saveBoardToProject, storeBoard } from "./pcb-store";

type ViewMode = "routing" | "top" | "bottom" | "real";
type Tool = "select" | "route" | "via";
type Sel = { kind: "fp" | "trace" | "via"; id: string } | null;
type Side = "inspect" | "nets" | "drc" | "export";

const GRIDS = [0.25, 0.5, 0.635, 1.27, 2.54] as const;
const btn =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 text-[12px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-[var(--accent)]/60 aria-pressed:bg-[rgba(34,211,238,0.1)] aria-pressed:text-[var(--fg)]";
const primary =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-transparent bg-[var(--accent)] px-3 text-[12.5px] font-medium text-[var(--accent-fg)] hover:bg-[#67e8f9] disabled:opacity-50";
const field = "h-8 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 font-[family-name:var(--font-mono)] text-[12px] text-[var(--fg)] outline-none focus-visible:border-[var(--accent)]";
const mm = (v: number) => `${Number(v.toFixed(3))} mm`;

const COL = {
  routing: { bg: "#03060c", board: "#071018", fcu: "#d94a4a", bcu: "#3f7fd9", pad: "#d4a64a", silk: "#e8e6d9", edge: "#f2f5fa", hole: "#03060c" },
  real: { bg: "#03060c", board: "#0d5233", fcu: "#2f8a55", bcu: "#1f6b43", pad: "#d8d8d0", silk: "#f6f6ee", edge: "#c9b98a", hole: "#111" },
} as const;

function boardFor(circuit: CircuitDoc, name: string): { doc: PcbDoc; report: SyncReport } {
  const s = syncPcb(emptyPcb(name), circuit);
  // Size the outline around the auto-placed footprints with a 5 mm margin.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of s.doc.footprints) {
    const def = footprintById(f.footprint);
    if (!def) continue;
    const b = footprintCourtyard(f, def);
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  if (!Number.isFinite(x0)) return s;
  const g = 1.27;
  const o = { kind: "rect" as const, x: Math.floor((x0 - 5) / g) * g, y: Math.floor((y0 - 5) / g) * g, w: Math.ceil((x1 - x0 + 10) / g) * g, h: Math.ceil((y1 - y0 + 10) / g) * g };
  const r = setOutline(s.doc, o);
  return { doc: r.ok ? r.doc : s.doc, report: s.report };
}

export default function PcbStudio({ circuit, projectId, projectName, reducedMotion }: { circuit: CircuitDoc; projectId: string; projectName: string; reducedMotion: boolean }) {
  const [hist, setHist] = useState<History<PcbDoc> | null>(null);
  const [loadNote, setLoadNote] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [report, setReport] = useState<SyncReport | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const doc = hist?.present ?? null;

  useEffect(() => {
    const r = loadBoard(projectId);
    setHist(r.doc ? historyOf(r.doc) : null);
    setLoadNote(r.problem ?? (r.source === "project" ? "Board loaded from the Project Hub copy of this project." : null));
    setHydrated(true);
  }, [projectId]);

  // Autosave every change in this browser.
  useEffect(() => {
    if (!doc) return;
    const t = window.setTimeout(() => {
      const err = storeBoard(projectId, doc);
      if (err) setToast({ text: err, tone: "error" });
    }, 250);
    return () => window.clearTimeout(t);
  }, [doc, projectId]);

  const say = useCallback((text: string, tone: "info" | "error" = "info") => setToast({ text, tone }), []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const commit = useCallback(
    (r: { ok: boolean; doc: PcbDoc; message?: string }, okText?: string) => {
      if (!r.ok) {
        say(r.message ?? "That edit is not possible.", "error");
        return false;
      }
      setHist((h) => (h ? push(h, r.doc) : historyOf(r.doc)));
      if (okText || r.message) say(okText ?? r.message!);
      return true;
    },
    [say],
  );

  if (!hydrated) return <div className="grid h-full place-items-center text-[13px] text-[var(--muted)]">Loading board…</div>;

  if (!doc)
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-5 px-5 py-8">
          <div className="flex flex-col gap-1.5">
            <span className="label">PCB studio · two layers · millimetres</span>
            <h2 className="m-0 text-[24px] tracking-[-0.02em]">Lay out a board for “{projectName}”</h2>
            <p className="m-0 text-[13.5px] leading-[1.6] text-[var(--muted)]">
              The board is generated from this circuit&rsquo;s netlist: each part gets a footprint from the verified library with an explicit pin-to-pad map, and every net becomes a ratsnest line to route. Parts with no verified footprint stay off the board and are listed.
            </p>
            {loadNote && <p className="m-0 text-[12.5px] text-[var(--gold)]" role="status">{loadNote}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primary}
              disabled={!circuit.parts.length}
              onClick={() => {
                const b = boardFor(circuit, projectName);
                setHist(historyOf(b.doc));
                setReport(b.report);
              }}
            >
              Create board from this circuit
            </button>
            {!circuit.parts.length && <span className="self-center text-[12.5px] text-[var(--muted)]">Place parts first, or open an example board below.</span>}
          </div>
          <div className="flex flex-col gap-2">
            <span className="label">Verified example boards</span>
            <p className="m-0 text-[12.5px] text-[var(--muted)]">Each is built from a circuit example, fully routed and DRC-clean. Opening one loads its board here; the circuit in Build is not changed, so a mismatch is reported until you open the same example in Build.</p>
            <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
              {PCB_EXAMPLES.map((ex) => (
                <li key={ex.id}>
                  <button
                    type="button"
                    className="instrument flex w-full cursor-pointer flex-col gap-1 border-0 px-3.5 py-3 text-left hover:bg-[rgba(34,211,238,0.05)]"
                    onClick={() => {
                      const { pcb } = ex.build();
                      setHist(historyOf(pcb));
                      say(`Opened “${ex.name}”. Open the “${ex.template}” example in Build to edit its circuit.`);
                    }}
                  >
                    <span className="text-[13.5px] text-[var(--fg)]">{ex.name}</span>
                    <span className="text-[12px] leading-[1.5] text-[var(--muted)]">{ex.blurb}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {toast && <Toast t={toast} />}
      </div>
    );

  return (
    <Studio
      doc={doc}
      hist={hist!}
      circuit={circuit}
      projectId={projectId}
      reducedMotion={reducedMotion}
      commit={commit}
      say={say}
      undo={() => setHist((h) => (h ? undoH(h) : h))}
      redo={() => setHist((h) => (h ? redoH(h) : h))}
      replace={(d, r) => {
        setHist((h) => (h ? push(h, d) : historyOf(d)));
        setReport(r);
      }}
      closeBoard={() => {
        window.localStorage.removeItem(`nexus.pcb.${projectId}`);
        setHist(null);
      }}
      report={report}
      clearReport={() => setReport(null)}
      toast={toast}
    />
  );
}

function Toast({ t }: { t: { text: string; tone: "info" | "error" } }) {
  return (
    <div role="status" className={`pointer-events-none fixed bottom-16 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-[var(--radius-sm)] border px-3 py-2 text-[12.5px] shadow-lg backdrop-blur ${t.tone === "error" ? "border-[#ff7a85]/50 bg-[#1a0b10]/95 text-[#ffb3b9]" : "border-[var(--border)] bg-[#0c1220]/95 text-[var(--fg)]"}`}>
      {t.text}
    </div>
  );
}

type StudioProps = {
  doc: PcbDoc;
  hist: History<PcbDoc>;
  circuit: CircuitDoc;
  projectId: string;
  reducedMotion: boolean;
  commit: (r: { ok: boolean; doc: PcbDoc; message?: string }, okText?: string) => boolean;
  say: (t: string, tone?: "info" | "error") => void;
  undo: () => void;
  redo: () => void;
  replace: (d: PcbDoc, r: SyncReport | null) => void;
  closeBoard: () => void;
  report: SyncReport | null;
  clearReport: () => void;
  toast: { text: string; tone: "info" | "error" } | null;
};

function Studio(p: StudioProps) {
  const { doc, circuit, commit, say } = p;
  const [mode, setMode] = useState<ViewMode>("routing");
  const [tool, setTool] = useState<Tool>("select");
  const [layer, setLayer] = useState<CopperLayer>("F.Cu");
  const [width, setWidth] = useState(doc.rules.defaults.trackWidth);
  const [grid, setGrid] = useState<number>(1.27);
  const [snap, setSnap] = useState(true);
  const [vis, setVis] = useState({ fcu: true, bcu: true, silk: true, edge: true, rats: true });
  const [sel, setSel] = useState<Sel>(null);
  const [hlNet, setHlNet] = useState<string | null>(null);
  const [side, setSide] = useState<Side>("inspect");
  const [route, setRoute] = useState<{ net: string; pts: Vec[] } | null>(null);
  const [cursor, setCursor] = useState<Vec | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null);
  const [focusIssue, setFocusIssue] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const drc = useMemo(() => runDrc(doc), [doc]);
  const conn = drc.connectivity;
  const needsSync = useMemo(() => pcbNeedsSync(doc, circuit), [doc, circuit]);
  const outline = useMemo(() => outlinePolygon(doc.outline), [doc.outline]);
  const netOfPad = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of doc.nets) for (const x of n.members) m.set(`${x.fp}#${x.pad}`, n.name);
    return m;
  }, [doc.nets]);

  // ---------- View box ----------
  const fitBox = useCallback(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of outline) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (const f of doc.footprints) { const d = footprintById(f.footprint); if (!d) continue; const b = footprintCourtyard(f, d); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
    if (!Number.isFinite(x0)) return { x: -10, y: -10, w: 60 };
    const m = 4;
    return { x: x0 - m, y: y0 - m, w: Math.max(x1 - x0, (y1 - y0) * 1.5) + 2 * m };
  }, [outline, doc.footprints]);
  const [view, setView] = useState(fitBox);
  const [aspect, setAspect] = useState(0.62);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAspect(el.clientHeight / Math.max(1, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const vh = view.w * aspect;

  const toWorld = useCallback((e: { clientX: number; clientY: number }): Vec => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const w = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return [w.x, w.y];
  }, []);
  const snapPt = useCallback((v: Vec): Vec => (snap ? [Math.round(v[0] / grid) * grid, Math.round(v[1] / grid) * grid] : v), [snap, grid]);

  /** The pad under a point (any copper layer), for snapping trace ends to pad centres. */
  const padAt = useCallback(
    (v: Vec): { key: string; centre: Vec; net: string | null; through: boolean } | null => {
      for (const f of doc.footprints) {
        const def = footprintById(f.footprint);
        if (!def) continue;
        for (const pad of def.pads) {
          const c = padCentre(f, pad);
          if (Math.hypot(v[0] - c[0], v[1] - c[1]) <= Math.max(pad.w, pad.h) / 2) return { key: `${f.id}#${pad.number}`, centre: c, net: netOfPad.get(`${f.id}#${pad.number}`) ?? null, through: pad.layers === "through" };
        }
      }
      return null;
    },
    [doc.footprints, netOfPad],
  );

  const hit = useCallback(
    (v: Vec): Sel => {
      for (const vi of doc.vias) if (Math.hypot(v[0] - vi.x, v[1] - vi.y) <= vi.diameter / 2) return { kind: "via", id: vi.id };
      const tr = [...doc.traces].reverse().find((t) => (vis[t.layer === "F.Cu" ? "fcu" : "bcu"]) && pointSegment(v, t.a, t.b).d <= t.width / 2 + 0.15);
      if (tr) return { kind: "trace", id: tr.id };
      for (const f of [...doc.footprints].reverse()) {
        const def = footprintById(f.footprint);
        if (!def) continue;
        const b = footprintCourtyard(f, def);
        if (v[0] >= b.x0 && v[0] <= b.x1 && v[1] >= b.y0 && v[1] <= b.y1) return { kind: "fp", id: f.id };
      }
      return null;
    },
    [doc, vis],
  );

  // ---------- Routing ----------
  const finishRoute = useCallback(
    (end?: Vec) => {
      if (!route) return;
      let pts = route.pts;
      if (end) {
        const legs = route45(pts[pts.length - 1], end);
        pts = [...pts, ...legs.map(([, b]) => b)];
      }
      setRoute(null);
      if (pts.length < 2) return;
      commit(addTracePath(doc, { layer, points: pts, net: route.net, width }), `Routed ${route.net} on ${layer === "F.Cu" ? "top" : "bottom"} copper.`);
    },
    [route, doc, layer, width, commit],
  );

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      startPan(e);
      return;
    }
    if (e.button !== 0) return;
    const raw = toWorld(e);
    const v = snapPt(raw);
    if (tool === "route") {
      const pad = padAt(raw);
      const target = pad?.centre ?? v;
      const netHere = pad?.net ?? netAt(doc, layer, raw);
      if (!route) {
        if (!netHere) return say("Start a trace on a pad or on existing copper of this layer.", "error");
        if (pad && !pad.through && layer === "B.Cu") return say("That pad is surface-mount (top copper only): switch to the top layer to route from it.", "error");
        setRoute({ net: netHere, pts: [target] });
        setHlNet(netHere);
        return;
      }
      if (netHere && netHere !== route.net) return say(`That copper is on net ${netHere}; ending here would short it to ${route.net}.`, "error");
      if (netHere === route.net && (pad || e.detail === 1)) {
        if (pad || netAt(doc, layer, raw)) return finishRoute(target);
      }
      const last = route.pts[route.pts.length - 1];
      if (Math.hypot(target[0] - last[0], target[1] - last[1]) < 1e-9) return;
      setRoute({ ...route, pts: [...route.pts, ...route45(last, target).map(([, b]) => b)] });
      return;
    }
    if (tool === "via") {
      const net = netAt(doc, "F.Cu", raw) ?? netAt(doc, "B.Cu", raw) ?? hlNet;
      if (!net) return say("Place a via on a trace, or pick a net in the Nets list first.", "error");
      commit(addVia(doc, { x: v[0], y: v[1], net }), `Via added on ${net}.`);
      return;
    }
    const h = hit(raw);
    setSel(h);
    if (h?.kind === "trace") setHlNet(doc.traces.find((t) => t.id === h.id)?.net ?? null);
    else if (h?.kind === "via") setHlNet(doc.vias.find((t) => t.id === h.id)?.net ?? null);
    if (h?.kind === "fp") {
      const f = doc.footprints.find((x) => x.id === h.id)!;
      setDrag({ id: f.id, dx: raw[0] - f.x, dy: raw[1] - f.y, x: f.x, y: f.y, moved: false });
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } else if (!h) startPan(e);
    if (h) setSide("inspect");
  };

  const panRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const startPan = (e: RPointerEvent<SVGSVGElement>) => {
    panRef.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const raw = toWorld(e);
    setCursor(snapPt(raw));
    if (panRef.current) {
      const r = svgRef.current!.getBoundingClientRect();
      const k = view.w / r.width;
      setView((vw) => ({ ...vw, x: panRef.current!.vx - (e.clientX - panRef.current!.x) * k, y: panRef.current!.vy - (e.clientY - panRef.current!.y) * k }));
      return;
    }
    if (drag) {
      const n = snapPt([raw[0] - drag.dx, raw[1] - drag.dy]);
      if (n[0] !== drag.x || n[1] !== drag.y) setDrag({ ...drag, x: n[0], y: n[1], moved: true });
    }
  };
  const onPointerUp = () => {
    panRef.current = null;
    if (drag) {
      if (drag.moved) commit(moveFootprint(doc, drag.id, drag.x, drag.y));
      setDrag(null);
    }
  };
  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    const f = Math.exp(e.deltaY * 0.0015);
    const c = toWorld(e);
    setView((v) => {
      const w = Math.min(500, Math.max(4, v.w * f));
      const k = w / v.w;
      return { x: c[0] - (c[0] - v.x) * k, y: c[1] - (c[1] - v.y) * k, w };
    });
  };
  const zoom = (f: number) => setView((v) => { const w = Math.min(500, Math.max(4, v.w * f)); return { x: v.x + (v.w - w) / 2, y: v.y + (v.w - w) * aspect / 2, w }; });

  // ---------- Keys ----------
  const selRef = useRef(sel);
  selRef.current = sel;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) p.redo();
        else p.undo();
        return;
      }
      if (mod) return;
      const s = selRef.current;
      switch (e.key) {
        case "Escape":
          if (route) setRoute(null);
          else if (tool !== "select") setTool("select");
          else { setSel(null); setHlNet(null); }
          break;
        case "Enter":
          if (route) finishRoute();
          break;
        case "x": case "X": // routing: switch layer (adds a via at the last point when routing)
          if (route) {
            // Commit the path so far and drop a through via at its end, as one undo step; continue on the other layer.
            const last = route.pts[route.pts.length - 1];
            const r1 = route.pts.length >= 2 ? addTracePath(doc, { layer, points: route.pts, net: route.net, width }) : { ok: true, doc };
            const r2 = r1.ok ? addVia(r1.doc, { x: last[0], y: last[1], net: route.net }) : r1;
            if (commit(r2, `Via on ${route.net}; routing continues on the ${layer === "F.Cu" ? "bottom" : "top"} layer.`)) {
              setLayer((l) => (l === "F.Cu" ? "B.Cu" : "F.Cu"));
              setRoute({ net: route.net, pts: [last] });
            }
          } else setLayer((l) => (l === "F.Cu" ? "B.Cu" : "F.Cu"));
          break;
        case "r": case "R":
          if (s?.kind === "fp") commit(rotateFootprint(doc, s.id));
          break;
        case "Delete": case "Backspace":
          if (s && s.kind !== "fp") { commit(deletePcbItems(doc, [s.id])); setSel(null); }
          break;
        case "s": case "S": setTool("select"); break;
        case "t": case "T": setTool("route"); break;
        case "v": case "V": setTool("via"); break;
        case "f": case "F": setView(fitBox()); break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [route, tool, doc, layer, width, commit, finishRoute, fitBox, p]);

  // ---------- Drawing ----------
  const C = mode === "real" ? COL.real : COL.routing;
  const dim = (l: CopperLayer) => (mode === "top" && l === "B.Cu") || (mode === "bottom" && l === "F.Cu");
  const showLayer = (l: CopperLayer) => (l === "F.Cu" ? vis.fcu : vis.bcu);
  const netDim = (net: string | null | undefined) => (hlNet && net !== hlNet ? 0.28 : 1);
  const issueObjs = useMemo(() => new Set(drc.issues.filter((i) => i.severity === "error").flatMap((i) => i.objects)), [drc]);
  const tracesBy = (l: CopperLayer) => doc.traces.filter((t) => t.layer === l);
  const layerOrder: CopperLayer[] = mode === "bottom" ? ["F.Cu", "B.Cu"] : ["B.Cu", "F.Cu"];
  const px = view.w / 900; // ~1 screen px in mm at a typical width
  const fpPos = (id: string, x: number, y: number) => (drag && drag.id === id ? [drag.x, drag.y] : [x, y]);

  const selFp = sel?.kind === "fp" ? doc.footprints.find((f) => f.id === sel.id) : undefined;
  const selTrace = sel?.kind === "trace" ? doc.traces.find((t) => t.id === sel.id) : undefined;
  const selVia = sel?.kind === "via" ? doc.vias.find((t) => t.id === sel.id) : undefined;
  const routePreview = route && cursor ? [...route.pts, ...route45(route.pts[route.pts.length - 1], cursor).map(([, b]) => b)] : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] bg-[rgba(12,18,32,0.6)] px-2.5 py-1.5">
        <div role="group" aria-label="Tool" className="flex gap-1">
          {(["select", "route", "via"] as const).map((t) => (
            <button key={t} type="button" className={btn} aria-pressed={tool === t} onClick={() => { setTool(t); setRoute(null); }} title={`${t === "select" ? "Select / move (S)" : t === "route" ? "Route trace (T)" : "Place via (V)"}`}>
              {t === "select" ? "Select" : t === "route" ? "Route" : "Via"}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Routing layer" className="flex gap-1">
          {(["F.Cu", "B.Cu"] as const).map((l) => (
            <button key={l} type="button" className={btn} aria-pressed={layer === l} onClick={() => setLayer(l)} title="Routing layer (X toggles)">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: l === "F.Cu" ? COL.routing.fcu : COL.routing.bcu }} />
              {l === "F.Cu" ? "Top" : "Bottom"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1 text-[11.5px] text-[var(--muted)]">
          Width
          <select className={`${field} w-[86px]`} value={width} onChange={(e) => setWidth(Number(e.target.value))}>
            {[0.2, 0.25, 0.3, 0.4, 0.5, 0.8, 1.0, 1.5].map((w) => (
              <option key={w} value={w}>{w} mm</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-[11.5px] text-[var(--muted)]">
          Grid
          <select className={`${field} w-[86px]`} value={grid} onChange={(e) => setGrid(Number(e.target.value))}>
            {GRIDS.map((g) => (
              <option key={g} value={g}>{g} mm</option>
            ))}
          </select>
        </label>
        <button type="button" className={btn} aria-pressed={snap} onClick={() => setSnap((s) => !s)}>Snap</button>
        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden="true" />
        <button type="button" className={btn} onClick={p.undo} disabled={!canUndo(p.hist)} aria-label="Undo board edit">Undo</button>
        <button type="button" className={btn} onClick={p.redo} disabled={!canRedo(p.hist)} aria-label="Redo board edit">Redo</button>
        <button type="button" className={btn} onClick={() => selFp && commit(rotateFootprint(doc, selFp.id))} disabled={!selFp}>Rotate</button>
        <button type="button" className={btn} onClick={() => { if (sel && sel.kind !== "fp") { commit(deletePcbItems(doc, [sel.id])); setSel(null); } }} disabled={!sel || sel.kind === "fp"}>Delete</button>
        <span className="mx-1 h-5 w-px bg-[var(--border)]" aria-hidden="true" />
        <div role="group" aria-label="View" className="flex gap-1">
          {([["routing", "Routing"], ["top", "Top"], ["bottom", "Bottom"], ["real", "Board"]] as const).map(([m, l]) => (
            <button key={m} type="button" className={btn} aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>
          ))}
        </div>
        <details className="relative">
          <summary className={`${btn} list-none`}>Layers</summary>
          <div className="instrument absolute left-0 top-9 z-20 flex w-[180px] flex-col gap-1.5 p-2.5">
            {([["fcu", "Top copper"], ["bcu", "Bottom copper"], ["silk", "Silkscreen"], ["edge", "Board outline"], ["rats", "Ratsnest"]] as const).map(([k, l]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[var(--fg)]">
                <input type="checkbox" checked={vis[k]} onChange={(e) => setVis((v) => ({ ...v, [k]: e.target.checked }))} />
                {l}
              </label>
            ))}
          </div>
        </details>
        <div className="ml-auto flex gap-1">
          <button type="button" className={btn} onClick={() => zoom(1 / 1.25)} aria-label="Zoom in">+</button>
          <button type="button" className={btn} onClick={() => zoom(1.25)} aria-label="Zoom out">−</button>
          <button type="button" className={btn} onClick={() => setView(fitBox())}>Fit</button>
        </div>
      </div>

      {needsSync && (
        <div role="status" className="flex flex-wrap items-center gap-2 border-b border-[var(--gold)]/40 bg-[rgba(212,166,74,0.08)] px-3 py-1.5 text-[12.5px] text-[var(--gold)]">
          The circuit has changed since this board was synced (parts, values or connections differ).
          <button
            type="button"
            className={btn}
            onClick={() => {
              const s = syncPcb(doc, circuit);
              p.replace(s.doc, s.report);
            }}
          >
            Review and sync
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Canvas */}
        <div ref={wrapRef} className="relative min-h-[320px] min-w-0 flex-1" style={{ background: C.bg }}>
          <svg
            ref={svgRef}
            role="application"
            aria-label={`PCB layout of ${doc.meta.name}: ${doc.footprints.length} footprints, ${doc.traces.length} trace segments, ${doc.vias.length} vias. ${conn.routing.completeNets} of ${conn.routing.nets} nets routed.`}
            className={`absolute inset-0 h-full w-full touch-none select-none ${tool === "select" ? "cursor-default" : "cursor-crosshair"}`}
            viewBox={`${view.x} ${view.y} ${view.w} ${vh}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={() => setCursor(null)}
            onWheel={onWheel}
            onDoubleClick={() => route && finishRoute()}
          >
            <defs>
              <pattern id="pcb-grid" width={grid} height={grid} patternUnits="userSpaceOnUse">
                <circle cx={0} cy={0} r={px * 0.9} fill="#1a2335" />
              </pattern>
            </defs>
            {mode !== "real" && view.w / grid < 260 && <rect x={view.x} y={view.y} width={view.w} height={vh} fill="url(#pcb-grid)" />}
            {/* Board */}
            <polygon points={outline.map((q) => q.join(",")).join(" ")} fill={C.board} stroke={vis.edge ? C.edge : "none"} strokeWidth={mode === "real" ? 0.2 : 0.15} />
            {/* Copper */}
            {layerOrder.map((l) =>
              showLayer(l) ? (
                <g key={l} opacity={dim(l) ? 0.18 : mode === "real" ? 1 : 0.88}>
                  {tracesBy(l).map((t) => (
                    <line
                      key={t.id}
                      x1={t.a[0]} y1={t.a[1]} x2={t.b[0]} y2={t.b[1]}
                      stroke={issueObjs.has(t.id) ? "#ff5a66" : l === "F.Cu" ? C.fcu : C.bcu}
                      strokeWidth={t.width}
                      strokeLinecap="round"
                      opacity={netDim(t.net) * (t.invalid ? 0.5 : 1)}
                      strokeDasharray={t.invalid ? `${t.width * 2} ${t.width}` : undefined}
                    />
                  ))}
                </g>
              ) : null,
            )}
            {/* Footprints */}
            {doc.footprints.map((f) => {
              const def = footprintById(f.footprint);
              if (!def) return null;
              const [x, y] = fpPos(f.id, f.x, f.y);
              const selected = selFp?.id === f.id;
              return (
                <g key={f.id} transform={`translate(${x} ${y}) rotate(${f.rot})`}>
                  {selected && <rect x={def.courtyard.x0} y={def.courtyard.y0} width={def.courtyard.x1 - def.courtyard.x0} height={def.courtyard.y1 - def.courtyard.y0} fill="rgba(34,211,238,0.06)" stroke="var(--accent)" strokeWidth={px * 1.5} strokeDasharray={`${px * 4} ${px * 3}`} />}
                  {vis.silk && mode !== "bottom" &&
                    def.silk.map((s, i) => (s.kind === "line" ? <line key={i} x1={s.a[0]} y1={s.a[1]} x2={s.b[0]} y2={s.b[1]} stroke={C.silk} strokeWidth={0.12} opacity={0.85} /> : <circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.r} fill="none" stroke={C.silk} strokeWidth={0.12} opacity={0.85} />))}
                  {def.pads.map((pad) => {
                    const k = `${f.id}#${pad.number}`;
                    const net = netOfPad.get(k);
                    const smdHidden = pad.layers === "F.Cu" && (!vis.fcu || mode === "bottom");
                    if (smdHidden) return null;
                    const fill = issueObjs.has(k) ? "#ff5a66" : C.pad;
                    const r = pad.shape === "rect" ? 0 : pad.shape === "roundrect" ? (pad.rratio ?? 0.25) * Math.min(pad.w, pad.h) : Math.min(pad.w, pad.h) / 2;
                    return (
                      <g key={pad.number} opacity={netDim(net)}>
                        <rect x={pad.x - pad.w / 2} y={pad.y - pad.h / 2} width={pad.w} height={pad.h} rx={r} fill={fill} />
                        {pad.drill && <circle cx={pad.x} cy={pad.y} r={pad.drill / 2} fill={C.hole} />}
                      </g>
                    );
                  })}
                  {vis.silk && mode !== "bottom" && (
                    <text x={(def.body.x0 + def.body.x1) / 2} y={def.courtyard.y0 - 0.5} fontSize={1.1} textAnchor="middle" fill={C.silk} transform={`rotate(${-f.rot} ${(def.body.x0 + def.body.x1) / 2} ${def.courtyard.y0 - 0.5})`} style={{ fontFamily: "var(--font-mono)" }}>
                      {f.ref}
                    </text>
                  )}
                </g>
              );
            })}
            {/* Vias */}
            {doc.vias.map((v) => (
              <g key={v.id} opacity={netDim(v.net)}>
                <circle cx={v.x} cy={v.y} r={v.diameter / 2} fill={issueObjs.has(v.id) ? "#ff5a66" : mode === "real" ? C.fcu : "#b8c0cc"} stroke={selVia?.id === v.id ? "var(--accent)" : "none"} strokeWidth={px * 2} />
                <circle cx={v.x} cy={v.y} r={v.drill / 2} fill={C.hole} />
              </g>
            ))}
            {doc.holes.map((h) => <circle key={h.id} cx={h.x} cy={h.y} r={h.drill / 2} fill={C.hole} stroke={C.edge} strokeWidth={0.08} />)}
            {/* Ratsnest */}
            {vis.rats && conn.ratsnest.map((r, i) => <line key={i} x1={r.from[0]} y1={r.from[1]} x2={r.to[0]} y2={r.to[1]} stroke="#7dd3fc" strokeWidth={px * 1.2} strokeDasharray={`${px * 5} ${px * 4}`} opacity={netDim(r.net) * 0.9} />)}
            {/* Selection outline for a trace */}
            {selTrace && <line x1={selTrace.a[0]} y1={selTrace.a[1]} x2={selTrace.b[0]} y2={selTrace.b[1]} stroke="var(--accent)" strokeWidth={selTrace.width + px * 4} strokeOpacity={0.35} strokeLinecap="round" />}
            {/* Route preview */}
            {routePreview && <polyline points={routePreview.map((q) => q.join(",")).join(" ")} fill="none" stroke={layer === "F.Cu" ? COL.routing.fcu : COL.routing.bcu} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" opacity={0.65} />}
            {/* DRC markers */}
            {drc.issues.filter((i) => i.severity === "error" && i.code !== "unrouted").map((i) => (
              <g key={i.id} transform={`translate(${i.at[0]} ${i.at[1]})`}>
                <circle r={focusIssue === i.id ? 1.6 : 0.9} fill="none" stroke="#ff5a66" strokeWidth={px * 2} />
                <path d="M -0.5 -0.5 L 0.5 0.5 M 0.5 -0.5 L -0.5 0.5" stroke="#ff5a66" strokeWidth={px * 2} />
              </g>
            ))}
            {cursor && tool !== "select" && <circle cx={cursor[0]} cy={cursor[1]} r={px * 3} fill="none" stroke="var(--accent)" strokeWidth={px} />}
          </svg>
          <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-x-3 gap-y-1 rounded-[var(--radius-sm)] bg-[#03060c]/80 px-2 py-1 font-[family-name:var(--font-mono)] text-[11px] tabular-nums text-[var(--muted)]">
            <span>{cursor ? `X ${cursor[0].toFixed(2)}  Y ${cursor[1].toFixed(2)} mm` : "mm"}</span>
            <span className={conn.routing.complete ? "text-[var(--accent)]" : "text-[var(--gold)]"}>
              {conn.routing.completeNets}/{conn.routing.nets} nets routed · {conn.routing.unroutedConnections} unrouted
            </span>
            <span className={drc.errors ? "text-[#ff9aa2]" : "text-[var(--accent)]"}>DRC {drc.errors} errors · {drc.warnings} warnings</span>
            {route && <span className="text-[var(--fg)]">Routing {route.net}: click to add corners, click a pad of the same net to finish, Enter/double-click to end, Esc to cancel</span>}
          </div>
          {mode === "real" && <span className="pointer-events-none absolute right-2 top-2 rounded bg-[#03060c]/80 px-2 py-0.5 text-[11px] text-[var(--muted)]">Board preview drawn from this layout (2D)</span>}
          {mode === "bottom" && <span className="pointer-events-none absolute right-2 top-2 rounded bg-[#03060c]/80 px-2 py-0.5 text-[11px] text-[var(--muted)]">Bottom layer, seen through the board from the top</span>}
        </div>

        {/* Side panel */}
        <aside className="flex max-h-[46vh] w-full shrink-0 flex-col border-t border-[var(--border)] bg-[rgba(12,18,32,0.55)] lg:max-h-none lg:w-[320px] lg:border-l lg:border-t-0">
          <div role="tablist" aria-label="Board panels" className="flex shrink-0 border-b border-[var(--border)]">
            {([["inspect", "Inspect"], ["nets", `Nets`], ["drc", `DRC${drc.errors ? ` (${drc.errors})` : ""}`], ["export", "Export"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={side === k} onClick={() => setSide(k)} className="h-9 flex-1 cursor-pointer border-0 border-b-2 border-transparent bg-transparent text-[12px] text-[var(--muted)] hover:text-[var(--fg)] aria-selected:border-[var(--accent)] aria-selected:text-[var(--fg)]">
                {l}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-[12.5px]">
            {side === "inspect" && (
              <Inspect
                doc={doc}
                circuit={circuit}
                fp={selFp}
                trace={selTrace}
                via={selVia}
                commit={commit}
                replace={p.replace}
                closeBoard={p.closeBoard}
                projectId={p.projectId}
                say={say}
              />
            )}
            {side === "nets" && (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {conn.nets.map((n) => (
                  <li key={n.name}>
                    <button type="button" onClick={() => setHlNet(hlNet === n.name ? null : n.name)} aria-pressed={hlNet === n.name} className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[4px] border border-transparent bg-transparent px-2 py-1.5 text-left hover:border-[var(--border)] aria-pressed:border-[var(--accent)]/50 aria-pressed:bg-[rgba(34,211,238,0.06)]">
                      <span className="font-[family-name:var(--font-mono)] text-[var(--fg)]">{n.name}</span>
                      <span className={`text-[11.5px] ${n.complete ? "text-[var(--accent)]" : "text-[var(--gold)]"}`}>{n.pads.length} pads · {n.complete ? "routed" : `${n.unrouted} unrouted`}</span>
                    </button>
                  </li>
                ))}
                {!conn.nets.length && <li className="text-[var(--muted)]">No nets with two or more pads.</li>}
              </ul>
            )}
            {side === "drc" && <DrcList drc={drc.issues} onFocus={(i) => { setFocusIssue(i.id); setView((v) => ({ ...v, x: i.at[0] - v.w / 2, y: i.at[1] - (v.w * aspect) / 2 })); const o = i.objects.find((x) => doc.traces.some((t) => t.id === x)); if (o) setSel({ kind: "trace", id: o }); }} />}
            {side === "export" && <Exports doc={doc} drcErrors={drc.errors} say={say} projectId={p.projectId} />}
          </div>
        </aside>
      </div>

      {p.report && <SyncDialog report={p.report} onClose={p.clearReport} />}
      {p.toast && <Toast t={p.toast} />}
      {p.reducedMotion ? null : null}
    </div>
  );
}

function Inspect({ doc, circuit, fp, trace, via, commit, replace, closeBoard, projectId, say }: { doc: PcbDoc; circuit: CircuitDoc; fp?: PcbDoc["footprints"][number]; trace?: PcbDoc["traces"][number]; via?: PcbDoc["vias"][number]; commit: StudioProps["commit"]; replace: StudioProps["replace"]; closeBoard: () => void; projectId: string; say: StudioProps["say"] }) {
  if (fp) {
    const part = circuit.parts.find((x) => x.id === fp.partId);
    const def = footprintById(fp.footprint)!;
    const choices = part ? footprintChoices(part.kind) : null;
    return (
      <div className="flex flex-col gap-2.5">
        <h3 className="m-0 text-[15px] text-[var(--fg)]">{fp.ref} <span className="text-[12px] text-[var(--muted)]">{fp.value}</span></h3>
        <label className="flex flex-col gap-1 text-[var(--muted)]">
          Footprint
          <select
            className={field}
            value={fp.footprint}
            onChange={(e) => {
              const s = syncPcb(doc, circuit, { [fp.partId]: e.target.value });
              replace(s.doc, s.report);
            }}
            disabled={!choices || choices.kind !== "mapped"}
          >
            {choices?.kind === "mapped" ? choices.options.map((o) => <option key={o.footprint} value={o.footprint}>{o.footprint}</option>) : <option>{fp.footprint}</option>}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-2">
          {(["x", "y"] as const).map((k) => (
            <label key={k} className="flex flex-col gap-1 text-[var(--muted)]">
              {k.toUpperCase()} (mm)
              <input
                className={field}
                defaultValue={fp[k]}
                key={`${fp.id}-${k}-${fp[k]}`}
                inputMode="decimal"
                onBlur={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return say("Enter a number in millimetres.", "error");
                  if (v !== fp[k]) commit(moveFootprint(doc, fp.id, k === "x" ? v : fp.x, k === "y" ? v : fp.y));
                }}
              />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-[var(--muted)]">
            Rotation
            <select className={field} value={fp.rot} onChange={(e) => commit(rotateFootprint(doc, fp.id, Number(e.target.value) as 0 | 90 | 180 | 270))}>
              {[0, 90, 180, 270].map((r) => <option key={r} value={r}>{r}°</option>)}
            </select>
          </label>
        </div>
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Pads</caption>
          <thead><tr className="text-[11px] text-[var(--muted)]"><th className="font-normal">Pad</th><th className="font-normal">Pin</th><th className="font-normal">Net</th><th className="font-normal">Size</th></tr></thead>
          <tbody>
            {def.pads.map((pad) => {
              const pin = Object.entries(fp.pinMap ?? {}).find(([, n]) => n === pad.number)?.[0];
              const pinName = pin ? specOf(part?.kind ?? "")?.pins.find((x) => x.id === pin)?.name ?? pin : "—";
              const net = doc.nets.find((n) => n.members.some((m) => m.fp === fp.id && m.pad === pad.number))?.name ?? "—";
              return (
                <tr key={pad.number} className="border-t border-[var(--border)] font-[family-name:var(--font-mono)] text-[11.5px]">
                  <td className="py-1 text-[var(--fg)]">{pad.number}</td>
                  <td className="py-1 text-[var(--muted)]">{pinName}</td>
                  <td className="py-1 text-[var(--accent)]">{net}</td>
                  <td className="py-1 text-[var(--muted)]">{pad.w}×{pad.h}{pad.drill ? ` ⌀${pad.drill}` : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">{def.orientation}</p>
        <p className="m-0 text-[11px] leading-[1.5] text-[#7c8698]">Source: {def.reference}</p>
      </div>
    );
  }
  if (trace) {
    const len = Math.hypot(trace.b[0] - trace.a[0], trace.b[1] - trace.a[1]);
    return (
      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[15px] text-[var(--fg)]">Trace on {trace.net}</h3>
        <dl className="m-0 grid grid-cols-2 gap-1 font-[family-name:var(--font-mono)] text-[12px]">
          <dt className="text-[var(--muted)]">Layer</dt><dd className="m-0">{trace.layer === "F.Cu" ? "Top copper" : "Bottom copper"}</dd>
          <dt className="text-[var(--muted)]">Length</dt><dd className="m-0">{mm(len)}</dd>
          <dt className="text-[var(--muted)]">From</dt><dd className="m-0">{trace.a.map((v) => v.toFixed(2)).join(", ")}</dd>
          <dt className="text-[var(--muted)]">To</dt><dd className="m-0">{trace.b.map((v) => v.toFixed(2)).join(", ")}</dd>
        </dl>
        {trace.invalid && <p className="m-0 text-[12px] text-[var(--gold)]">{trace.invalid}</p>}
        <label className="flex flex-col gap-1 text-[var(--muted)]">
          Width
          <select className={field} value={trace.width} onChange={(e) => commit(setTraceWidth(doc, [trace.id], Number(e.target.value)))}>
            {[...new Set([0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.8, 1.0, 1.5, trace.width])].sort((a, b) => a - b).map((w) => <option key={w} value={w}>{w} mm</option>)}
          </select>
        </label>
      </div>
    );
  }
  if (via)
    return (
      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[15px] text-[var(--fg)]">Via on {via.net}</h3>
        <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">⌀ {via.diameter} mm, drill {via.drill} mm, annular ring {mm((via.diameter - via.drill) / 2)}</p>
      </div>
    );
  // Board
  const o = doc.outline;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="m-0 text-[15px] text-[var(--fg)]">{doc.meta.name}</h3>
      <p className="m-0 text-[var(--muted)]">{doc.footprints.length} footprints · {doc.traces.length} trace segments · {doc.vias.length} vias · units mm. Select a footprint, trace or via to inspect it.</p>
      {o.kind === "rect" && (
        <div className="grid grid-cols-2 gap-2">
          {(["w", "h"] as const).map((k) => (
            <label key={k} className="flex flex-col gap-1 text-[var(--muted)]">
              Board {k === "w" ? "width" : "height"} (mm)
              <input className={field} key={`${k}-${o[k]}`} defaultValue={o[k]} inputMode="decimal" onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0 && v !== o[k]) commit(setOutline(doc, { ...o, [k]: v })); }} />
            </label>
          ))}
        </div>
      )}
      {doc.unassigned.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="label">Not on the board</span>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {doc.unassigned.map((u) => <li key={u.partId} className="text-[12px] text-[var(--gold)]">{u.ref}: {u.reason}</li>)}
          </ul>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-[var(--muted)] hover:text-[var(--fg)]">Design rules (mm)</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["clearance", "minTrackWidth", "minViaDiameter", "minDrill", "minAnnularRing", "edgeClearance"] as const).map((k) => (
            <label key={k} className="flex flex-col gap-1 text-[11.5px] text-[var(--muted)]">
              {k.replace(/([A-Z])/g, " $1").toLowerCase()}
              <input className={field} key={`${k}-${doc.rules[k]}`} defaultValue={doc.rules[k]} inputMode="decimal" onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0 && v !== doc.rules[k]) commit(setRules(doc, { [k]: v })); }} />
            </label>
          ))}
        </div>
        <p className="m-0 mt-2 text-[11px] text-[var(--muted)]">Defaults are typical low-cost two-layer values; set them to your manufacturer&rsquo;s published capabilities.</p>
      </details>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => { const s = syncPcb(doc, circuit); replace(s.doc, s.report); }}>Sync from circuit</button>
        <button type="button" className={btn} onClick={() => { const r = saveBoardToProject(projectId, doc); say(r.message, r.ok ? "info" : "error"); }}>Save board to project</button>
        <button type="button" className={btn} onClick={() => { if (window.confirm("Remove this board from this browser? The circuit is not affected; a copy saved into the project stays there.")) closeBoard(); }}>Close board</button>
      </div>
    </div>
  );
}

function DrcList({ drc, onFocus }: { drc: ReadonlyArray<DrcIssue>; onFocus: (i: DrcIssue) => void }) {
  const cats = ["connectivity", "clearance", "manufacturing", "board", "assignment"] as const;
  return (
    <div className="flex flex-col gap-3">
      {!drc.length && <p className="m-0 text-[var(--accent)]">No issues from the implemented checks.</p>}
      {cats.map((c) => {
        const list = drc.filter((i) => i.category === c);
        if (!list.length) return null;
        return (
          <section key={c} className="flex flex-col gap-1.5">
            <h4 className="label m-0">{c} ({list.length})</h4>
            {list.map((i) => (
              <button key={i.id} type="button" onClick={() => onFocus(i)} className="flex cursor-pointer flex-col gap-0.5 rounded-[4px] border border-[var(--border)] bg-transparent px-2.5 py-2 text-left hover:border-[var(--accent)]/50">
                <span className={`text-[12.5px] ${i.severity === "error" ? "text-[#ff9aa2]" : "text-[var(--gold)]"}`}>{i.message}</span>
                <span className="text-[11.5px] leading-[1.45] text-[var(--muted)]">{i.explanation}</span>
                {i.measured !== undefined && <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">measured {mm(i.measured)}{i.required !== undefined ? ` · required ${mm(i.required)}` : ""}</span>}
              </button>
            ))}
          </section>
        );
      })}
      <details className="text-[11.5px] text-[var(--muted)]">
        <summary className="cursor-pointer hover:text-[var(--fg)]">Not checked ({DRC_NOT_CHECKED.length})</summary>
        <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">{DRC_NOT_CHECKED.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="m-0 mt-1">Passing these checks does not mean a board can be manufactured or will work.</p>
      </details>
    </div>
  );
}

function Exports({ doc, drcErrors, say, projectId }: { doc: PcbDoc; drcErrors: number; say: StudioProps["say"]; projectId: string }) {
  const files = useMemo(() => allPcbExports(doc), [doc]);
  const dl = (name: string, content: string, mime: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="flex flex-col gap-3">
      {drcErrors > 0 && <p className="m-0 text-[12px] text-[#ff9aa2]">The board has {drcErrors} DRC error{drcErrors === 1 ? "" : "s"}; exports show the board as it is.</p>}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {files.map((f) => (
          <li key={f.filename} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--fg)]" title={f.filename}>{f.filename.replace(/^.*?-(?=[A-Z]_|PTH|NPTH|netlist|bom|placement)/, "")}</span>
            <span className="flex shrink-0 items-center gap-1.5">
              {f.experimental && <span className="rounded border border-[var(--gold)]/50 px-1 font-[family-name:var(--font-mono)] text-[9.5px] uppercase text-[var(--gold)]">experimental</span>}
              <button type="button" className={btn} onClick={() => dl(f.filename, f.content, f.mime)} aria-label={`Download ${f.filename}`}>Download</button>
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className={btn} onClick={() => { files.forEach((f, i) => setTimeout(() => dl(f.filename, f.content, f.mime), i * 120)); say(`Downloading ${files.length} files.`); }}>Download all</button>
      <details className="text-[11.5px] leading-[1.5] text-[var(--muted)]">
        <summary className="cursor-pointer hover:text-[var(--fg)]">About Gerber and drill files</summary>
        <p className="m-0 mt-1">{GERBER_FEATURES.format}. {EXCELLON_FEATURES.format}.</p>
        <p className="m-0 mt-1">Each export is read back by NEXUS&rsquo;s own reader, and the example boards were also checked with the independent tracespace Gerber and drill parser (147/147 geometry checks, see docs/VALIDATION.md). Not checked by a manufacturer&rsquo;s DFM review: experimental, not validated for manufacturing.</p>
        <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4">{GERBER_FEATURES.notSupported.map((x) => <li key={x}>Not supported: {x}</li>)}</ul>
      </details>
      <span className="hidden">{projectId}</span>
    </div>
  );
}

function SyncDialog({ report, onClose }: { report: SyncReport; onClose: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalFocus(modalRef, onClose);
  const rows: Array<[string, string[]]> = [
    ["Added", report.added.map((a) => `${a.ref} (${a.footprint})`)],
    ["Removed", report.removed.map((a) => a.ref)],
    ["Changed", report.changed.map((c) => `${c.ref} ${c.what}: ${c.from} → ${c.to}`)],
    ["Nets added", [...report.netsAdded]],
    ["Nets removed", [...report.netsRemoved]],
    ["Nets renamed", report.netsRenamed.map((r) => `${r.from} → ${r.to}`)],
    ["Copper kept but marked invalid", report.tracesInvalidated.map((t) => `${t.id} (${t.net}): ${t.reason}`)],
    ["Not placed", report.unassigned.map((u) => `${u.ref}: ${u.reason}`)],
  ];
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="sync-title" className="instrument flex max-h-[80dvh] w-full max-w-[520px] flex-col overflow-hidden">
        <div className="flex h-11 items-center justify-between border-b border-[var(--border)] pl-4 pr-2">
          <h2 id="sync-title" className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">Circuit → board sync</h2>
          <button type="button" className={btn} onClick={onClose} autoFocus>Close</button>
        </div>
        <div className="flex flex-col gap-2.5 overflow-y-auto p-4 text-[12.5px]">
          {report.unchanged && <p className="m-0 text-[var(--accent)]">Nothing changed: the board already matches the circuit.</p>}
          {rows.filter(([, v]) => v.length).map(([k, v]) => (
            <div key={k}>
              <span className="label">{k}</span>
              <ul className="m-0 mt-1 flex list-disc flex-col gap-0.5 pl-5 text-[var(--fg)]">{v.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
          <p className="m-0 text-[11.5px] text-[var(--muted)]">Placement and routing of unchanged parts are kept. Copper whose net changed is never deleted silently: it stays, dashed, for you to review (undo reverts the sync).</p>
        </div>
      </div>
    </div>
  );
}
