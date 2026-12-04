"use client";

// The Build workspace: palette | canvas (breadboard or schematic) or netlist/results | properties, with a project
// toolbar on top and a status bar below. Everything edits one CircuitDoc through use-editor.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { bomCsv, exportProjectJson, importProjectJson } from "@/lib/nexus/circuit/project";
import { exportSpice } from "@/lib/nexus/sim/spice";
import AppShell from "@/components/originkit/ui/shell/app-shell";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";
import BreadboardView from "./breadboard-view";
import { ConfirmDialog, ImportReport, OpenDialog, ShortcutsDialog } from "./dialogs";
import Inspector from "./inspector";
import NetlistPanel, { ErcList } from "./netlist-panel";
import Palette from "./palette";
import ResultsPanel from "./results-panel";
import AssistPanel from "@/components/originkit/ui/assist/assist-panel";
import PcbStudio from "@/components/originkit/ui/pcb/pcb-studio";
import SchematicView from "./schematic-view";
import { schematicToSvg, svgToPng } from "./schematic-svg";
import Toolbar, { type FileActions } from "./toolbar";
import { EMPTY_SEL, type ViewProps, type WorkspaceTab } from "./types";
import { IClose, IFit, IPalette, IProps, IZoomIn, IZoomOut, SEV, TB, download, fileSafe } from "./ui";
import { TEMPLATE_GROUPS, labOfTemplate, simulateHref, templateByName, useEditor, type EditorState } from "./use-editor";

type DialogState =
  | { kind: "open" }
  | { kind: "shortcuts" }
  | { kind: "import"; errors: ReadonlyArray<string>; notes: ReadonlyArray<string> }
  | { kind: "confirm"; title: string; message: string; confirm: string; run: () => void; secondary?: { label: string; run: () => void } }
  | null;

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

// ---------- Empty state: examples ----------

function Gallery({ ed, onBlank }: { ed: EditorState; onBlank: () => void }) {
  const total = TEMPLATE_GROUPS.reduce((n, g) => n + g.list.length, 0);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center overflow-y-auto p-4">
      <div className="instrument pointer-events-auto my-auto flex max-h-full w-full max-w-[680px] flex-col overflow-hidden">
        <div className="flex shrink-0 flex-col gap-1.5 border-b border-[var(--border)] px-5 pb-4 pt-5">
          <span className="label">Start from an example</span>
          <h2 className="m-0 text-[22px] tracking-[-0.02em]">{total} circuits, wired on the breadboard and in the schematic.</h2>
          <p className="m-0 text-[13.5px] leading-[1.55] text-[var(--muted)]">DC examples solve here as you edit, with steps to check the answer by hand. AC and transient examples open here too; analyse them in Simulate. Or drag parts from the palette onto the board.</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {TEMPLATE_GROUPS.map((g) => (
            <section key={g.lab} aria-labelledby={`gallery-${g.lab}`}>
              <div className="sticky top-0 z-[1] flex items-baseline justify-between gap-3 border-b border-[var(--border)] bg-[#0a1020] px-5 py-2">
                <h3 id={`gallery-${g.lab}`} className="m-0 font-[family-name:var(--font-mono)] text-[10.5px] font-normal uppercase tracking-[0.14em] text-[var(--accent)]">
                  {g.label} · {g.list.length}
                </h3>
                <span className="flex items-baseline gap-3 text-[11.5px] text-[var(--muted)]">
                  {g.note}
                  {g.lab !== "dc" && (
                    <Link href={simulateHref(g.lab)} className="text-[var(--accent)] hover:underline">
                      Open {g.label === "AC" ? "AC" : "transient"} lab →
                    </Link>
                  )}
                </span>
              </div>
              <ol className="m-0 list-none p-0">
                {g.list.map((t, i) => (
                  <li key={t.id} className="border-b border-[var(--border)] last:border-b-0">
                    <button type="button" onClick={() => ed.openTemplate(t.id)} className="group grid w-full cursor-pointer grid-cols-[28px_1fr_auto] items-center gap-3 bg-transparent px-5 py-2.5 text-left transition-colors hover:bg-[rgba(34,211,238,0.04)] focus-visible:bg-[rgba(34,211,238,0.06)] focus-visible:outline-none">
                      <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{String(i + 1).padStart(2, "0")}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-[14px] text-[var(--fg)] group-hover:text-[var(--accent)]">{t.name}</span>
                        <span className="truncate text-[12.5px] text-[var(--muted)]">{t.blurb}</span>
                      </span>
                      <span className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.1em] text-[var(--gold)]/85">{t.level}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[rgba(3,6,12,0.6)] px-5 py-3">
          <span className="text-[12px] text-[var(--muted)]">Everything stays in this browser. Nothing is uploaded.</span>
          <button type="button" onClick={onBlank} className="inline-flex h-8 cursor-pointer items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-3 text-[12.5px] text-[var(--fg)] hover:border-[var(--accent)]/50">
            Start blank
          </button>
        </div>
      </div>
    </div>
  );
}

/** For an AC or transient example: where its analysis lives. */
function AnalyseBanner({ ed }: { ed: EditorState }) {
  const lab = labOfTemplate(ed.template);
  if (!lab || !ed.template) return null;
  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-24px)] items-center gap-2.5 rounded-full border border-[var(--accent)]/35 bg-[#03060c]/90 py-1 pl-3 pr-1 text-[12px] text-[var(--muted)] backdrop-blur">
      <span className="truncate">{lab === "ac" ? "AC example: DC bias solves here; the frequency response is in Simulate." : "Transient example: DC solves here; the waveforms are in Simulate."}</span>
      <Link href={simulateHref(lab, ed.template.id)} className="inline-flex h-7 shrink-0 items-center rounded-full bg-[var(--accent)]/12 px-3 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/20">
        Analyse in Simulate →
      </Link>
    </div>
  );
}

// ---------- Before hydration ----------

// The server and the first client render know nothing of the autosaved project (it lives in localStorage and is read
// in use-editor's mount effect), so until then the editor shows a neutral loading state instead of an empty
// "Untitled circuit": no board, no example gallery, and the toolbar shows a neutral placeholder for the circuit name.
// The output is the same on the server and on the client's first render, so hydration matches.

function LoadingCanvas() {
  return (
    <div className="absolute inset-0 grid place-items-center" style={{ backgroundImage: "radial-gradient(rgba(159,179,200,0.16) 1px, transparent 1px)", backgroundSize: "14px 14px" }}>
      <div role="status" className="flex flex-col items-center gap-3">
        <span aria-hidden="true" className="block h-[3px] w-28 overflow-hidden rounded-full bg-[rgba(242,245,250,0.06)]">
          <span className="block h-full w-1/3 animate-pulse rounded-full bg-[var(--accent)]/60" />
        </span>
        <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Loading circuit…</span>
      </div>
    </div>
  );
}

// ---------- Status bar ----------

function StatusBar({ ed, onPalette, onProps }: { ed: EditorState; onPalette: () => void; onProps: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", h);
    return () => window.removeEventListener("pointerdown", h);
  }, [open]);
  const n = (s: "error" | "warning" | "info") => ed.erc.filter((x) => x.severity === s).length;
  const hovered = ed.hoverNet ? ed.netlist.nets.find((x) => x.key === ed.hoverNet) : null;
  const rats = ed.tab === "sch" ? ed.ratsSch : ed.tab === "bb" ? ed.ratsBb : 0;
  let solver: { text: string; tone: string };
  if (!ed.hydrated) solver = { text: "Loading…", tone: "text-[var(--muted)]" };
  else if (ed.solving) solver = { text: "Solving…", tone: "text-[var(--muted)]" };
  else if (ed.stale) solver = { text: "Results out of date", tone: "text-[var(--gold)]" };
  else if (ed.failed) solver = { text: `No solution · ${ed.failed.diagnostics[0]?.code ?? "error"}`, tone: "text-[#ff9aa2]" };
  else if (ed.fresh) solver = { text: `Solved · ${ed.fresh.stats.unknowns} unknowns · ${ed.fresh.stats.method} · ${ed.fresh.stats.iterations} it`, tone: "text-[var(--accent)]" };
  else solver = { text: ed.prefs.auto ? "Auto · waiting for a circuit" : "Not run", tone: "text-[var(--muted)]" };
  return (
    <div className="relative z-20 flex h-8 shrink-0 items-center gap-3 border-t border-[var(--border)] bg-[rgba(8,12,22,0.92)] px-2 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
      <button type="button" onClick={onPalette} className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] px-1.5 hover:text-[var(--fg)] lg:hidden" aria-label="Show parts palette">
        <IPalette width={14} height={14} /> Parts
      </button>
      <div ref={ref} className="relative">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex h-6 cursor-pointer items-center gap-2 rounded-[4px] px-1.5 hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]" title="Electrical rule check">
          ERC
          {(["error", "warning", "info"] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1">
              <span className={`size-1.5 rounded-full ${SEV[s].dot}`} aria-hidden="true" />
              <span className={n(s) ? SEV[s].text : ""}>{n(s)}</span>
              <span className="sr-only">{SEV[s].label}s</span>
            </span>
          ))}
        </button>
        {open && (
          <div className="absolute bottom-[calc(100%+6px)] left-0 z-50 max-h-[50dvh] w-[min(520px,92vw)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[#0a1020] font-[family-name:var(--font-body)] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)]">
            <ErcList ed={ed} />
          </div>
        )}
      </div>
      <span className={`truncate ${solver.tone}`} role="status">
        {solver.text}
      </span>
      {rats > 0 && (
        <span className="hidden truncate text-[var(--gold)]/90 md:inline" title="Both views share one netlist; dashed lines are connections not yet drawn in this view">
          {rats} connection{rats === 1 ? "" : "s"} not drawn in this view
        </span>
      )}
      <span className="ml-auto hidden truncate sm:inline">{hovered ? <>net <span className="text-[var(--accent)]">{hovered.ground ? "0 · GND" : hovered.name}</span> · {hovered.pins.length} terminals</> : ed.prefs.mode === "pro" ? `${ed.doc.parts.length} parts · ${ed.netlist.nets.length} nets` : ""}</span>
      <button type="button" onClick={onProps} className="ml-auto inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] px-1.5 hover:text-[var(--fg)] sm:ml-0 min-[1180px]:hidden" aria-label="Show properties">
        <IProps width={14} height={14} /> Properties
      </button>
    </div>
  );
}

// ---------- Editor ----------

export default function BuildEditor() {
  const ed = useEditor();
  const reducedMotion = useReducedMotion();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  // Phone/tablet panels: Escape closes the open one first (capture phase, so it doesn't also clear the selection).
  useEffect(() => {
    if (!paletteOpen && !propsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setPaletteOpen(false);
      setPropsOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [paletteOpen, propsOpen]);
  const [blank, setBlank] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // ---------- File actions ----------
  const guardUnsaved = useCallback(
    (title: string, run: () => void) => {
      if (!ed.dirty || ed.empty) return run();
      setDialog({
        kind: "confirm",
        title,
        message: `“${ed.meta.name}” has unsaved changes. Save it to this browser first, or discard them?`,
        confirm: "Discard and continue",
        run,
        secondary: {
          label: "Save, then continue",
          run: () => {
            ed.save();
            run();
          },
        },
      });
    },
    [ed],
  );

  const base = fileSafe(ed.meta.name);
  const file: FileActions = {
    newProject: () =>
      guardUnsaved("New circuit", () => {
        ed.newProject();
        setBlank(false);
      }),
    open: () => setDialog({ kind: "open" }),
    save: ed.save,
    importFile: () => fileInput.current?.click(),
    exportJson: () => download(`${base}.nexus.json`, exportProjectJson({ ...ed.project, updatedAt: new Date().toISOString() }), "application/json"),
    exportBom: () => download(`${base}-bom.csv`, bomCsv(ed.doc), "text/csv"),
    exportSpice: () => {
      const s = exportSpice(ed.doc, ed.meta.name);
      download(`${base}.cir`, s.text, "text/plain");
      if (s.skipped.length) ed.notify(`Design-only parts were left out of the SPICE netlist: ${s.skipped.join(", ")}.`, "warn");
    },
    exportSvg: () => download(`${base}-schematic.svg`, schematicToSvg(ed.doc, { result: ed.fresh, title: ed.meta.name }), "image/svg+xml"),
    exportPng: async () => {
      try {
        const png = await svgToPng(schematicToSvg(ed.doc, { result: ed.fresh, title: ed.meta.name }), 2);
        download(`${base}-schematic.png`, png);
      } catch (e) {
        ed.notify(`PNG export failed: ${(e as Error).message}. The SVG export works and can be converted elsewhere.`, "error");
      }
    },
    shortcuts: () => setDialog({ kind: "shortcuts" }),
    openExample: (id) => guardUnsaved("Open example", () => ed.openTemplate(id)),
  };

  const onImport = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 8_000_000) {
      setDialog({ kind: "import", errors: [`“${f.name}” is ${(f.size / 1e6).toFixed(1)} MB; a NEXUS project file is at most 8 MB.`], notes: [] });
      return;
    }
    let text: string;
    try {
      text = await f.text();
    } catch (e) {
      setDialog({ kind: "import", errors: [`The file could not be read (${(e as Error).message}).`], notes: [] });
      return;
    }
    const r = importProjectJson(text);
    if (!r.ok) {
      setDialog({ kind: "import", errors: r.errors, notes: [] });
      return;
    }
    guardUnsaved("Import project", () => {
      ed.load(r.project);
      ed.setTemplate(null);
      ed.notify(`Imported “${r.project.name}”.`);
      if (r.notes.length) setDialog({ kind: "import", errors: [], notes: r.notes });
    });
  };

  // ---------- Keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key;
      if (mod && k.toLowerCase() === "s") {
        e.preventDefault();
        ed.save();
        return;
      }
      if (mod && k === "Enter") {
        e.preventDefault();
        ed.run();
        return;
      }
      if (typing(e.target)) return;
      // The PCB tab has its own document, undo history and keys (pcb-studio.tsx); tab switching 1–6 still works.
      if (ed.tab === "pcb" && !(!mod && !e.altKey && /^[1-6]$/.test(k))) return;
      if (mod && k.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) ed.redo();
        else ed.undo();
        return;
      }
      if (mod && k.toLowerCase() === "y") {
        e.preventDefault();
        ed.redo();
        return;
      }
      if (mod && k.toLowerCase() === "d") {
        e.preventDefault();
        ed.duplicateSel();
        return;
      }
      if (mod || e.altKey) return;
      const canvas = ed.tab === "bb" || ed.tab === "sch";
      switch (k) {
        case "Escape":
          if (ed.tool.kind !== "select") ed.setTool({ kind: "select" });
          else ed.setSelection(EMPTY_SEL);
          break;
        case "v":
        case "V":
          ed.setTool({ kind: "select" });
          break;
        case "w":
        case "W":
          ed.setTool({ kind: "wire" });
          if (!canvas) ed.setTab("bb");
          break;
        case "r":
        case "R":
          if (canvas) ed.rotateSel();
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          ed.deleteSel();
          break;
        case " ":
          if (ed.toggleSwitch()) e.preventDefault();
          break;
        case "f":
        case "F":
          ed.handle()?.fit();
          break;
        case "+":
        case "=":
          ed.handle()?.zoom(1.25);
          break;
        case "-":
        case "_":
          ed.handle()?.zoom(1 / 1.25);
          break;
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown":
          if (canvas && (ed.selection.parts.length || ed.selection.nodes.length)) {
            e.preventDefault();
            ed.nudge(k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : 0, k === "ArrowUp" ? -1 : k === "ArrowDown" ? 1 : 0);
          }
          break;
        case "1":
        case "2":
        case "3":
        case "4":
        case "5":
        case "6":
          ed.setTab((["bb", "sch", "netlist", "results", "assist", "pcb"] as WorkspaceTab[])[Number(k) - 1]);
          break;
        case "?":
          setDialog({ kind: "shortcuts" });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ed, dialog]);

  const viewProps: ViewProps = {
    doc: ed.doc,
    netlist: ed.netlist,
    result: ed.fresh,
    selection: ed.selection,
    tool: ed.tool,
    wireColour: ed.prefs.wireColour,
    overlays: ed.prefs.overlays,
    reducedMotion,
    beginner: ed.prefs.mode === "beginner",
    highlightNet: ed.highlightNet,
    commit: ed.commit,
    select: ed.setSelection,
    setTool: ed.setTool,
    notify: ed.notify,
    hoverNet: ed.setHoverNet,
    probe: ed.probeNet,
  };

  const showGallery = ed.hydrated && ed.empty && !blank && (ed.tab === "bb" || ed.tab === "sch");

  return (
    <AppShell section="build" noInspector collapseNav crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Build", href: "/build" }, ...(ed.hydrated ? [{ label: ed.meta.name }] : [])]}>
      <div className="nx-build flex h-full min-h-0 flex-col" data-mode={ed.prefs.mode}>
        <h1 className="sr-only">Build: circuit editor{ed.hydrated ? `, ${ed.meta.name}` : ""}</h1>
        <Toolbar ed={ed} file={file} />
        <div className="relative flex min-h-0 flex-1">
          {/* Palette */}
          <aside aria-label="Parts palette" className="hidden w-[216px] shrink-0 border-r border-[var(--border)] bg-[rgba(12,18,32,0.55)] lg:block">
            <Palette tool={ed.tool} setTool={ed.setTool} beginner={ed.prefs.mode === "beginner"} />
          </aside>

          {/* Centre */}
          <section id="nx-build-view" role="tabpanel" aria-labelledby={`tab-${ed.tab}`} aria-busy={ed.hydrated ? undefined : true} className="relative min-w-0 flex-1 overflow-hidden bg-[#03060c]">
            {!ed.hydrated && <LoadingCanvas />}
            {ed.hydrated && ed.tab === "bb" && <BreadboardView key="bb" {...viewProps} handleRef={ed.bbRef} />}
            {ed.hydrated && ed.tab === "sch" && <SchematicView key="sch" {...viewProps} handleRef={ed.schRef} />}
            {ed.hydrated && ed.tab === "netlist" && (
              <div className="h-full overflow-y-auto">
                <NetlistPanel ed={ed} />
              </div>
            )}
            {ed.hydrated && ed.tab === "results" && (
              <div className="h-full overflow-y-auto">
                <ResultsPanel ed={ed} />
              </div>
            )}
            {ed.hydrated && ed.tab === "assist" && (
              <div className="h-full overflow-y-auto">
                <AssistPanel
                  doc={ed.doc}
                  circuitName={ed.meta.name}
                  dc={ed.fresh}
                  selectedPart={ed.selection.parts.length === 1 ? ed.selection.parts[0] : null}
                  onApply={(next, message) => {
                    ed.commit(next, message);
                    ed.runOn(next);
                  }}
                  onHighlight={(parts, nets) => {
                    ed.setSelection({ ...EMPTY_SEL, parts: [...parts] });
                    const key = nets.length ? ed.netlist.nets.find((n) => n.name === nets[0])?.key ?? null : null;
                    ed.setHighlightNet(key);
                    ed.notify(`Highlighted ${[...parts.map((p) => ed.doc.parts.find((x) => x.id === p)?.ref ?? p), ...nets.map((n) => `net ${n}`)].join(", ")} — switch to Breadboard or Schematic to see it.`);
                  }}
                />
              </div>
            )}
            {ed.hydrated && ed.tab === "pcb" && <PcbStudio key="pcb" circuit={ed.doc} projectId={ed.meta.id} projectName={ed.meta.name} reducedMotion={reducedMotion} />}
            {ed.hydrated && (ed.tab === "bb" || ed.tab === "sch") && !showGallery && (
              <div role="group" aria-label="Zoom" className="absolute right-3 top-3 z-10 flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c]/85 p-0.5 backdrop-blur">
                <TB label="Zoom out" kbd="−" onClick={() => ed.handle()?.zoom(1 / 1.25)}>
                  <IZoomOut />
                </TB>
                <TB label="Fit to view" kbd="F" onClick={() => ed.handle()?.fit()}>
                  <IFit />
                </TB>
                <TB label="Zoom in" kbd="+" onClick={() => ed.handle()?.zoom(1.25)}>
                  <IZoomIn />
                </TB>
              </div>
            )}
            {showGallery && <Gallery ed={ed} onBlank={() => setBlank(true)} />}
            {ed.hydrated && !showGallery && (ed.tab === "bb" || ed.tab === "sch") && <AnalyseBanner ed={ed} />}
            {ed.hydrated && ed.tool.kind === "place" && (ed.tab === "bb" || ed.tab === "sch") && (
              <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-[var(--accent)]/40 bg-[#03060c]/90 px-3 py-1 text-[12px] text-[var(--fg)]">
                Click the canvas to place · Esc to cancel
              </div>
            )}
            {/* Toasts */}
            <div className="pointer-events-none absolute bottom-3 right-3 z-30 flex w-[min(380px,calc(100%-24px))] flex-col gap-2" aria-live="polite">
              {ed.toasts.map((t) => (
                <div
                  key={t.id}
                  className={`pointer-events-auto flex items-start gap-2 rounded-[var(--radius-md)] border bg-[#0a1020]/95 px-3 py-2 text-[12.5px] leading-[1.45] text-[var(--fg)] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)] backdrop-blur ${
                    t.tone === "error" ? "border-[#ff7a85]/40" : t.tone === "warn" ? "border-[var(--gold)]/40" : "border-[var(--border)]"
                  }`}
                >
                  <span className={`mt-[6px] size-1.5 shrink-0 rounded-full ${t.tone === "error" ? "bg-[#ff7a85]" : t.tone === "warn" ? "bg-[var(--gold)]" : "bg-[var(--accent)]"}`} />
                  <span className="min-w-0 flex-1">{t.message}</span>
                  {t.action && (
                    <button
                      type="button"
                      className="shrink-0 cursor-pointer bg-transparent text-[12px] text-[var(--accent)] hover:underline"
                      onClick={() => {
                        t.action!.run();
                        ed.dismiss(t.id);
                      }}
                    >
                      {t.action.label}
                    </button>
                  )}
                  <button type="button" aria-label="Dismiss notice" className="-m-1.5 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded bg-transparent text-[var(--muted)] hover:text-[var(--fg)]" onClick={() => ed.dismiss(t.id)}>
                    <IClose width={13} height={13} />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Properties */}
          <aside aria-label="Properties" className="hidden w-[288px] shrink-0 overflow-y-auto overscroll-contain border-l border-[var(--border)] bg-[rgba(12,18,32,0.55)] min-[1180px]:block">
            {ed.hydrated && <Inspector ed={ed} />}
          </aside>

          {/* Phone/tablet: palette drawer */}
          {paletteOpen && (
            <div className="absolute inset-0 z-40 lg:hidden">
              <div className="absolute inset-0 bg-black/50" onClick={() => setPaletteOpen(false)} />
              <div role="dialog" aria-modal="true" aria-label="Parts palette" className="absolute inset-y-0 left-0 flex w-[min(300px,86vw)] flex-col border-r border-[var(--border)] bg-[var(--surface)]">
                <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--border)] pl-3 pr-1">
                  <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Parts</span>
                  <button type="button" aria-label="Close parts" className="grid size-8 cursor-pointer place-items-center text-[var(--muted)]" onClick={() => setPaletteOpen(false)}>
                    <IClose />
                  </button>
                </div>
                <div className="min-h-0 flex-1">
                  <Palette
                    tool={ed.tool}
                    setTool={ed.setTool}
                    beginner={ed.prefs.mode === "beginner"}
                    onPicked={() => {
                      setPaletteOpen(false);
                      if (ed.tab !== "bb" && ed.tab !== "sch") ed.setTab("bb");
                    }}
                  />
                </div>
              </div>
            </div>
          )}
          {/* Phone/tablet: properties sheet */}
          {propsOpen && (
            <div className="absolute inset-0 z-40 min-[1180px]:hidden">
              <div className="absolute inset-0 bg-black/40" onClick={() => setPropsOpen(false)} />
              <div role="dialog" aria-modal="true" aria-label="Properties" className="absolute inset-x-0 bottom-0 flex max-h-[70%] flex-col rounded-t-[var(--radius-lg)] border-t border-[var(--border)] bg-[var(--surface)] md:inset-x-auto md:inset-y-0 md:right-0 md:max-h-none md:w-[320px] md:rounded-none md:border-l md:border-t-0">
                <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--border)] pl-3 pr-1">
                  <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Properties</span>
                  <button type="button" aria-label="Close properties" className="grid size-8 cursor-pointer place-items-center text-[var(--muted)]" onClick={() => setPropsOpen(false)}>
                    <IClose />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
                  <Inspector ed={ed} />
                </div>
              </div>
            </div>
          )}
        </div>
        <StatusBar
          ed={ed}
          onPalette={() => {
            setPropsOpen(false);
            setPaletteOpen(true);
          }}
          onProps={() => {
            setPaletteOpen(false);
            setPropsOpen(true);
          }}
        />

        <input
          ref={fileInput}
          type="file"
          aria-label="Project file to import"
          accept=".json,.nexus.json,application/json"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            void onImport(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {dialog?.kind === "open" && (
          <OpenDialog
            currentId={ed.meta.id}
            onClose={() => setDialog(null)}
            onOpen={(p) => {
              setDialog(null);
              guardUnsaved("Open circuit", () => {
                ed.load(p, { saved: true });
                ed.setTemplate(templateByName(p.name));
              });
            }}
          />
        )}
        {dialog?.kind === "import" && <ImportReport errors={dialog.errors} notes={dialog.notes} onClose={() => setDialog(null)} />}
        {dialog?.kind === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
        {dialog?.kind === "confirm" && <ConfirmDialog title={dialog.title} message={dialog.message} confirm={dialog.confirm} onConfirm={dialog.run} secondary={dialog.secondary} onClose={() => setDialog(null)} />}
      </div>
    </AppShell>
  );
}

