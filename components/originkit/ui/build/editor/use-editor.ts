"use client";

// State for the Build editor: one project, one canonical CircuitDoc with undo history, selection and tools, the
// derived netlist and rule check, the DC solver result with strict invalidation, autosave/recovery and the project
// library. Views and panels read from here and write through `commit` (one undo step per edit).

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { holeById } from "@/lib/nexus/circuit/board";
import { deleteItems, duplicate, moveBb, moveSch, rotate, schEndPos, setParam } from "@/lib/nexus/circuit/edit";
import { erc as runErc, type ErcItem } from "@/lib/nexus/circuit/erc";
import { canRedo, canUndo, historyOf, push, redo as redoH, undo as undoH, type History } from "@/lib/nexus/circuit/history";
import { emptyDoc, type CircuitDoc, type End } from "@/lib/nexus/circuit/model";
import { bbPinPos, buildNetlist, ratsnest } from "@/lib/nexus/circuit/nets";
import { specOf } from "@/lib/nexus/circuit/parts";
import {
  WIRE_COLOURS,
  newProjectV2,
  AUTOSAVE,
  readAutosave,
  saveToLibrary,
  writeAutosave,
  type ProjectV2,
} from "@/lib/nexus/circuit/project";
import { TEMPLATES, type Template } from "@/lib/nexus/circuit/templates";
import { AC_TEMPLATES } from "@/lib/nexus/circuit/templates-ac";
import { TRAN_TEMPLATES } from "@/lib/nexus/circuit/templates-tran";
import { toV2 } from "@/lib/nexus/projects/format";
import { getEntry, markOpened } from "@/lib/nexus/projects/library";
import { electricalKey, solveDc, type DcResult } from "@/lib/nexus/sim/dc";
import { unreadable, type StoreSpec } from "@/lib/nexus/storage";
import { useStore } from "@/components/originkit/ui/shell/store";
import { EMPTY_SEL, type Overlays, type Selection, type SolvedResult, type Tool, type ViewHandle, type WorkspaceTab } from "./types";

// ---------- Persisted editor preferences ----------

export type EditorPrefs = { readonly mode: "beginner" | "pro"; readonly auto: boolean; readonly overlays: Overlays; readonly wireColour: string };
const DEFAULT_EDITOR_PREFS: EditorPrefs = { mode: "beginner", auto: true, overlays: { voltages: true, currents: true }, wireColour: WIRE_COLOURS[4].v };

export const EDITOR_PREFS: StoreSpec<EditorPrefs> = {
  key: "nexus.build.prefs",
  version: 1,
  fallback: DEFAULT_EDITOR_PREFS,
  validate: (d) => {
    if (typeof d !== "object" || d === null) return undefined;
    const o = d as Record<string, unknown>;
    const ov = (o.overlays ?? {}) as Record<string, unknown>;
    return {
      mode: o.mode === "pro" ? "pro" : "beginner",
      auto: typeof o.auto === "boolean" ? o.auto : true,
      overlays: { voltages: ov.voltages !== false, currents: ov.currents !== false },
      wireColour: typeof o.wireColour === "string" && WIRE_COLOURS.some((c) => c.v === o.wireColour) ? o.wireColour : DEFAULT_EDITOR_PREFS.wireColour,
    };
  },
};

export type Toast = { readonly id: number; readonly message: string; readonly tone: "info" | "warn" | "error"; readonly action?: { readonly label: string; readonly run: () => void } };

type Meta = Omit<ProjectV2, "circuit">;

const storage = () => (typeof window === "undefined" ? undefined : window.localStorage);

// ---------- Examples (DC, AC and transient) ----------

export type TemplateLab = "dc" | "ac" | "tran";
export const TEMPLATE_GROUPS: ReadonlyArray<{ readonly lab: TemplateLab; readonly label: string; readonly note: string; readonly list: ReadonlyArray<Template> }> = [
  { lab: "dc", label: "DC", note: "Solved here, live", list: TEMPLATES },
  { lab: "ac", label: "AC", note: "Frequency response in Simulate", list: AC_TEMPLATES },
  { lab: "tran", label: "Transient", note: "Waveforms over time in Simulate", list: TRAN_TEMPLATES },
];
const ALL_TEMPLATES = TEMPLATE_GROUPS.flatMap((g) => g.list.map((t) => ({ t, lab: g.lab })));
/** An example from any of the three lists. */
export const anyTemplateById = (id: string): Template | undefined => ALL_TEMPLATES.find((x) => x.t.id === id)?.t;
export const templateByName = (name: string): Template | null => ALL_TEMPLATES.find((x) => x.t.name === name)?.t ?? null;
/** "ac" or "tran" for examples whose analysis lives in Simulate; null for DC (and for no example). */
export const labOfTemplate = (t: Template | null): "ac" | "tran" | null => {
  const lab = t ? ALL_TEMPLATES.find((x) => x.t.id === t.id)?.lab : undefined;
  return lab === "ac" || lab === "tran" ? lab : null;
};
/** Simulate's analysis labs. Without an example, Simulate offers the editor's autosave as "My Build circuit". */
export const simulateHref = (lab: "ac" | "tran", example?: string) => `/simulate?lab=${lab}${example ? `&example=${encodeURIComponent(example)}` : ""}`;

export function posOfBb(doc: CircuitDoc) {
  return (e: End): [number, number] | null => {
    if (e.t === "hole") {
      const h = holeById(e.hole);
      return h ? [h.x, h.y] : null;
    }
    if (e.t === "pin") {
      const p = doc.parts.find((x) => x.id === e.part);
      return p ? bbPinPos(p, e.pin) : null;
    }
    return null;
  };
}

export function useEditor() {
  const initial = useMemo(() => newProjectV2("Untitled circuit"), []);
  const [meta, setMeta] = useState<Meta>(() => {
    const { circuit: _c, ...m } = initial;
    return m;
  });
  const [hist, setHist] = useState<History<CircuitDoc>>(() => historyOf(initial.circuit));
  const doc = hist.present;
  const [savedDoc, setSavedDoc] = useState<CircuitDoc | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(EMPTY_SEL);
  const [tool, setTool] = useState<Tool>({ kind: "select" });
  const [tab, setTab] = useState<WorkspaceTab>("bb");
  const [prefs, setPrefs] = useStore(EDITOR_PREFS);
  const [result, setResult] = useState<DcResult | null>(null);
  const [solving, setSolving] = useState(false);
  const [hoverNet, setHoverNet] = useState<string | null>(null);
  const [highlightNet, setHighlightNet] = useState<string | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [probe, setProbe] = useState<{ a: string | null; b: string | null }>({ a: null, b: null });
  const bbRef = useRef<ViewHandle | null>(null);
  const schRef = useRef<ViewHandle | null>(null);
  const toastId = useRef(0);

  // ---------- Notifications ----------
  const notify = useCallback((message: string, tone: Toast["tone"] = "info", action?: Toast["action"]) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, message, tone, action }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 9000 : tone === "error" ? 6500 : 4200);
  }, []);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // ---------- Derived ----------
  const netlist = useMemo(() => buildNetlist(doc), [doc]);
  const key = useMemo(() => electricalKey(doc, netlist), [doc, netlist]);
  const [ercItems, setErcItems] = useState<ErcItem[]>([]);
  useEffect(() => {
    const t = window.setTimeout(() => setErcItems(runErc(doc)), 150);
    return () => window.clearTimeout(t);
  }, [doc]);
  const ratsSch = useMemo(() => ratsnest(doc, "sch", (e) => schEndPos(doc, e)).length, [doc]);
  const ratsBb = useMemo(() => ratsnest(doc, "bb", posOfBb(doc)).length, [doc]);

  const stale = result !== null && result.key !== key;
  const fresh: SolvedResult | null = result && result.ok && !stale ? result : null;
  const failed = result !== null && !result.ok && !stale ? result : null;

  // ---------- Document edits ----------
  const commit = useCallback(
    (next: CircuitDoc, message?: string) => {
      setHist((h) => push(h, next));
      if (message) notify(message, /not inserted|already used|not over/.test(message) ? "warn" : "info");
    },
    [notify],
  );
  const undo = useCallback(() => setHist((h) => undoH(h)), []);
  const redo = useCallback(() => setHist((h) => redoH(h)), []);

  // Drop selection entries that no longer exist (after undo/delete).
  useEffect(() => {
    setSelection((s) => {
      const parts = s.parts.filter((id) => doc.parts.some((p) => p.id === id));
      const links = s.links.filter((id) => doc.links.some((l) => l.id === id));
      const nodes = s.nodes.filter((id) => doc.nodes.some((n) => n.id === id));
      return parts.length === s.parts.length && links.length === s.links.length && nodes.length === s.nodes.length ? s : { parts, links, nodes };
    });
  }, [doc]);

  // ---------- Simulation ----------
  const run = useCallback(() => {
    setSolving(true);
    startTransition(() => {
      const r = solveDc(doc);
      setResult(r);
      setSolving(false);
    });
  }, [doc]);
  /** Solves a specific document (e.g. the one just committed, before React re-renders with it). */
  const runOn = useCallback((d: CircuitDoc) => {
    setSolving(true);
    startTransition(() => {
      setResult(solveDc(d));
      setSolving(false);
    });
  }, []);
  const clearResults = useCallback(() => setResult(null), []);
  useEffect(() => {
    if (!prefs.auto || !hydrated) return;
    if (doc.parts.length === 0) return;
    const t = window.setTimeout(() => setResult(solveDc(doc)), 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, prefs.auto, hydrated]);

  // ---------- Project ----------
  const project: ProjectV2 = useMemo(() => ({ ...meta, circuit: doc }), [meta, doc]);
  const dirty = savedDoc !== doc || savedName !== meta.name;
  const empty = doc.parts.length === 0 && doc.links.length === 0;

  const load = useCallback((p: ProjectV2, opts: { saved?: boolean } = {}) => {
    const { circuit, ...m } = p;
    setMeta(m);
    setHist(historyOf(circuit));
    setSavedDoc(opts.saved ? circuit : null);
    setSavedName(opts.saved ? p.name : null);
    setSelection(EMPTY_SEL);
    setResult(null);
    setTool({ kind: "select" });
    setProbe({ a: null, b: null });
  }, []);

  const rename = useCallback((name: string) => setMeta((m) => ({ ...m, name: name.trim() || "Untitled circuit" })), []);

  const save = useCallback(() => {
    // Never before the autosave is restored: it would overwrite the recovery copy with the placeholder project.
    if (!hydrated) return;
    const saved = saveToLibrary(storage(), project);
    // Write the recovery copy now, marked clean: the debounced autosave could otherwise lose a reload race.
    writeAutosave(storage(), { project: { ...project, updatedAt: saved.updatedAt }, savedAt: new Date().toISOString(), clean: true });
    setMeta((m) => ({ ...m, updatedAt: saved.updatedAt }));
    setSavedDoc(doc);
    setSavedName(meta.name);
    notify(`Saved “${meta.name}” in this browser.`);
  }, [project, doc, meta.name, notify, hydrated]);

  const newProject = useCallback(() => {
    load(newProjectV2("Untitled circuit", emptyDoc()));
    setTemplate(null);
  }, [load]);

  const openTemplate = useCallback(
    (id: string, asNew = true) => {
      const t = anyTemplateById(id);
      if (!t) return;
      const circuit = t.build();
      if (asNew || empty) load(newProjectV2(t.name, circuit));
      else commit(circuit);
      setTemplate(t);
      window.setTimeout(() => {
        (tab === "sch" ? schRef : bbRef).current?.fit();
      }, 60);
    },
    [load, commit, empty, tab],
  );

  // ---------- Autosave and recovery ----------
  // Runs once per editor: React's development double-run would otherwise notify twice and keep two recovered copies.
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const store = storage();
    const auto = readAutosave(store);
    const params = new URLSearchParams(window.location.search);
    const example = params.get("example");
    const projectId = params.get("project");
    const tabParam = params.get("tab");
    if (tabParam === "bb" || tabParam === "sch" || tabParam === "netlist" || tabParam === "results" || tabParam === "assist" || tabParam === "pcb") setTab(tabParam);
    const autoEmpty = !auto || (auto.project.circuit.parts.length === 0 && auto.project.circuit.links.length === 0);
    const exampleT = example ? anyTemplateById(example) : undefined;
    // Unsaved work in the recovery copy is kept in Open… (under a new id, so it never overwrites a saved project).
    const keepUnsaved = (except?: string) => {
      if (!auto || auto.clean || autoEmpty || auto.project.id === except) return;
      saveToLibrary(store, newProjectV2(`${auto.project.name} (recovered)`, auto.project.circuit));
      notify(`Your unsaved “${auto.project.name}” was kept in Open… as a recovered copy.`);
    };
    const recover = () => {
      if (!auto || autoEmpty) return;
      load(auto.project, { saved: auto.clean });
      setTemplate(templateByName(auto.project.name));
      if (!auto.clean) {
        const when = new Date(auto.savedAt);
        notify(`Recovered your unsaved work from ${when.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.`, "info", {
          label: "Start new instead",
          run: () => {
            saveToLibrary(store, newProjectV2(`${auto.project.name} (recovered)`, auto.project.circuit));
            load(newProjectV2("Untitled circuit", emptyDoc()));
            setTemplate(null);
          },
        });
      }
    };

    // /build?project=<id>: a Project Hub project (v3), opened under the same id so Save updates that one project.
    let handled = false;
    if (projectId) {
      const entry = store ? getEntry(store, projectId) : null;
      if (!entry || entry.deletedAt) {
        notify(
          entry ? `“${entry.project.name}” is in Trash. Restore it in Projects to open it here.` : "That project isn't in this browser's library (it may have been deleted). Showing your last circuit instead.",
          "warn",
        );
      } else {
        const hub = toV2(entry.project);
        // The Hub hands a project over by writing it as Build's recovery copy (marked saved). The recovery copy of the same
        // project wins when it holds unsaved edits or a later save; otherwise the Hub's copy (renamed or edited there) does.
        const own = auto && auto.project.id === hub.id && !autoEmpty ? auto : null;
        const useOwn = own !== null && (!own.clean || Date.parse(own.project.updatedAt) >= Date.parse(hub.updatedAt));
        if (useOwn) {
          load(own.project, { saved: own.clean });
          if (!own.clean) notify(`Restored your unsaved changes to “${own.project.name}”.`);
        } else {
          keepUnsaved(hub.id);
          load(hub, { saved: true });
          notify(`Opened “${hub.name}” from Projects. Save (⌘S) updates the same project.`);
        }
        setTemplate(templateByName(useOwn ? own.project.name : hub.name));
        markOpened(store, hub.id);
        handled = true;
      }
      // Drop ?project= so a later reload restores whatever is open by then (not this project again).
      params.delete("project");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    }
    if (example && !handled && !exampleT) notify(`There is no example called “${example}”. Showing your last circuit instead; File → Examples lists them.`, "warn");
    if (!handled && exampleT) {
      keepUnsaved();
      load(newProjectV2(exampleT.name, exampleT.build()));
      setTemplate(exampleT);
    } else if (!handled) recover();
    // Drop ?example= too, so a reload restores what is open by then (a saved edit) instead of a fresh example.
    if (example) {
      params.delete("example");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    }
    if (store && unreadable(AUTOSAVE, store.getItem(AUTOSAVE.key)))
      notify("Build's recovery copy was unreadable, so it could not be restored. It is kept in this browser (nexus.build.autosave.damaged) when the next one is written.", "warn");
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const t = window.setTimeout(() => {
      writeAutosave(storage(), { project: { ...project, updatedAt: new Date().toISOString() }, savedAt: new Date().toISOString(), clean: !dirty });
    }, 800);
    return () => window.clearTimeout(t);
  }, [project, dirty, hydrated]);

  /** Writes the recovery copy now (before leaving for Simulate, which reads it as "My Build circuit"). */
  const flushAutosave = useCallback(() => {
    if (!hydrated) return;
    writeAutosave(storage(), { project: { ...project, updatedAt: new Date().toISOString() }, savedAt: new Date().toISOString(), clean: !dirty });
  }, [project, dirty, hydrated]);

  // ---------- Selection commands ----------
  const activeView: "bb" | "sch" = tab === "sch" ? "sch" : "bb";

  const rotateSel = useCallback(() => {
    let d = doc;
    let msg: string | undefined;
    for (const id of selection.parts) {
      const r = rotate(d, id, activeView);
      if (r.ok) d = r.doc;
      msg = r.message ?? msg;
    }
    if (d !== doc) commit(d, msg);
    else if (msg) notify(msg, "warn");
  }, [doc, selection.parts, activeView, commit, notify]);

  const deleteSel = useCallback(() => {
    if (!selection.parts.length && !selection.links.length && !selection.nodes.length) return;
    commit(deleteItems(doc, selection));
    setSelection(EMPTY_SEL);
  }, [doc, selection, commit]);

  const duplicateSel = useCallback(() => {
    if (!selection.parts.length) return;
    const r = duplicate(doc, selection.parts);
    commit(r.doc);
    setSelection({ parts: r.ids, links: [], nodes: [] });
  }, [doc, selection.parts, commit]);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (!selection.parts.length && !selection.nodes.length) return;
      if (activeView === "sch") {
        commit(moveSch(doc, selection.parts, dx, dy, selection.nodes));
        return;
      }
      let d = doc;
      let msg: string | undefined;
      for (const id of selection.parts) {
        const p = d.parts.find((x) => x.id === id);
        if (!p?.bb) continue;
        const r = moveBb(d, id, { ...p.bb, x: p.bb.x + dx, y: p.bb.y + dy });
        if (r.ok) d = r.doc;
        msg = r.message ?? msg;
      }
      if (d !== doc) commit(d, msg);
    },
    [doc, selection, activeView, commit],
  );

  const toggleSwitch = useCallback(() => {
    const sw = selection.parts.map((id) => doc.parts.find((p) => p.id === id)).filter((p) => p?.kind === "switch");
    if (!sw.length) return false;
    let d = doc;
    for (const p of sw) d = setParam(d, p!.id, "closed", p!.params.closed !== true).doc;
    commit(d);
    return true;
  }, [doc, selection.parts, commit]);

  const handle = () => (activeView === "sch" ? schRef.current : bbRef.current);

  const probeNet = useCallback(
    (netKey: string) => {
      if (tool.kind !== "probe") return;
      setProbe((p) => ({ ...p, [tool.slot]: netKey }));
      if (tool.slot === "a") setTool({ kind: "probe", slot: "b" });
      else setTool({ kind: "select" });
    },
    [tool],
  );

  return {
    // document
    doc,
    meta,
    project,
    dirty,
    empty,
    commit,
    undo,
    redo,
    canUndo: canUndo(hist),
    canRedo: canRedo(hist),
    load,
    rename,
    save,
    newProject,
    openTemplate,
    flushAutosave,
    template,
    templateLab: labOfTemplate(template),
    setTemplate,
    // derived
    netlist,
    key,
    erc: ercItems,
    ratsSch,
    ratsBb,
    // ui state
    selection,
    setSelection,
    tool,
    setTool,
    tab,
    setTab,
    activeView,
    prefs,
    setPrefs,
    hoverNet,
    setHoverNet,
    highlightNet,
    setHighlightNet,
    hydrated,
    // simulation
    result,
    fresh,
    stale,
    failed,
    solving,
    run,
    runOn,
    clearResults,
    probe,
    setProbe,
    probeNet,
    // selection commands
    rotateSel,
    deleteSel,
    duplicateSel,
    nudge,
    toggleSwitch,
    // views
    bbRef,
    schRef,
    handle,
    // toasts
    toasts,
    notify,
    dismiss,
  };
}

export type EditorState = ReturnType<typeof useEditor>;

/** True when a part kind can sit on the breadboard canvas. */
export const bbCapable = (kind: string) => specOf(kind)?.bb !== "none";
