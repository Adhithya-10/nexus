"use client";

// Project toolbar: name, File menu, undo/redo, tools, view tabs, overlays, Run/Auto and Beginner/Pro.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { WIRE_COLOURS } from "@/lib/nexus/circuit/project";
import type { WorkspaceTab } from "./types";
import { TEMPLATE_GROUPS, simulateHref, type EditorState } from "./use-editor";
import { IFile, IKeyboard, IMore, IPlay, IProbe, IRedo, ISelect, IUndo, IWire, Menu, TB, primaryBtn, type MenuItem } from "./ui";

export type FileActions = {
  newProject: () => void;
  open: () => void;
  save: () => void;
  importFile: () => void;
  exportJson: () => void;
  exportBom: () => void;
  exportSpice: () => void;
  exportSvg: () => void;
  exportPng: () => void;
  shortcuts: () => void;
  openExample: (id: string) => void;
};

const TABS: { v: WorkspaceTab; label: string; short: string }[] = [
  { v: "bb", label: "Breadboard", short: "Board" },
  { v: "sch", label: "Schematic", short: "Sch" },
  { v: "netlist", label: "Netlist", short: "Net" },
  { v: "results", label: "Results", short: "Res" },
  { v: "assist", label: "Assistant", short: "Assist" },
  { v: "pcb", label: "PCB", short: "PCB" },
];

function NameField({ ed }: { ed: EditorState }) {
  const [text, setText] = useState(ed.meta.name);
  useEffect(() => setText(ed.meta.name), [ed.meta.name]);
  // Until the autosave is restored the name is unknown: a same-size neutral placeholder, not "Untitled circuit".
  if (!ed.hydrated)
    return (
      <div className="flex min-w-0 items-center gap-1.5" aria-hidden="true">
        <span className="block h-8 w-[clamp(72px,14vw,220px)] min-w-0 rounded-[var(--radius-sm)] bg-[rgba(242,245,250,0.05)]" />
        <span className="size-1.5 shrink-0" />
      </div>
    );
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <input
        aria-label="Circuit name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => ed.rename(text)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(ed.meta.name);
            (e.target as HTMLInputElement).blur();
          }
        }}
        spellCheck={false}
        className="h-8 w-[clamp(72px,14vw,220px)] min-w-0 truncate rounded-[var(--radius-sm)] border border-transparent bg-transparent px-1.5 text-[13.5px] font-medium text-[var(--fg)] outline-none hover:border-[var(--border)] focus-visible:border-[var(--accent)] focus-visible:bg-[#03060c]"
      />
      <span
        title={ed.dirty ? "Unsaved changes (autosaved for recovery)" : "Saved in this browser"}
        className={`size-1.5 shrink-0 rounded-full ${ed.dirty ? "bg-[var(--gold)]" : "bg-[var(--accent)]/70"}`}
        aria-label={ed.dirty ? "Unsaved changes" : "Saved"}
        role="img"
      />
    </div>
  );
}

/** Analyse entries: Simulate's AC and transient labs read the editor's autosave as "My Build circuit". */
export function analyseItems(go: (href: string) => void): MenuItem[] {
  return [
    { label: "AC sweep in Simulate", hint: "Bode", onSelect: () => go(simulateHref("ac", "my-build")) },
    { label: "Transient in Simulate", hint: "scope", onSelect: () => go(simulateHref("tran", "my-build")) },
  ];
}

export default function Toolbar({ ed, file }: { ed: EditorState; file: FileActions }) {
  const router = useRouter();
  const go = (href: string) => {
    ed.flushAutosave();
    router.push(href);
  };
  const canvas = ed.tab === "bb" || ed.tab === "sch";
  const fileItems: MenuItem[] = [
    { label: "New circuit", onSelect: file.newProject },
    { label: "Open…", hint: "library", onSelect: file.open },
    { label: "Save", hint: "⌘S", onSelect: file.save },
    { label: "Import project…", hint: ".json", onSelect: file.importFile },
    { separator: true, label: "Export" },
    { label: "Project (NEXUS JSON)", hint: ".nexus.json", onSelect: file.exportJson },
    { label: "Bill of materials", hint: ".csv", onSelect: file.exportBom },
    { label: "SPICE netlist", hint: ".cir", onSelect: file.exportSpice, disabled: ed.empty },
    { label: "Schematic SVG", hint: ".svg", onSelect: file.exportSvg, disabled: ed.empty },
    { label: "Schematic PNG", hint: ".png", onSelect: file.exportPng, disabled: ed.empty },
    { separator: true, label: "Analyse" },
    ...analyseItems(go),
    ...TEMPLATE_GROUPS.flatMap((g): MenuItem[] => [
      { separator: true, label: `Examples · ${g.label}` },
      ...g.list.map((t) => ({ label: t.name, hint: t.level, onSelect: () => file.openExample(t.id) })),
    ]),
    { separator: true },
    { label: "Keyboard shortcuts", hint: "?", onSelect: file.shortcuts },
  ];
  const tools = (
    <div className="flex items-center gap-0.5" role="group" aria-label="Tools">
      <TB label="Select" kbd="V" pressed={ed.tool.kind === "select" || ed.tool.kind === "place"} onClick={() => ed.setTool({ kind: "select" })}>
        <ISelect />
      </TB>
      <TB label="Wire" kbd="W" pressed={ed.tool.kind === "wire"} onClick={() => ed.setTool({ kind: "wire" })}>
        <IWire />
      </TB>
      <TB label="Multimeter probe" pressed={ed.tool.kind === "probe"} onClick={() => ed.setTool(ed.tool.kind === "probe" ? { kind: "select" } : { kind: "probe", slot: "a" })}>
        <IProbe />
      </TB>
    </div>
  );
  const swatches = ed.tool.kind === "wire" && ed.tab === "bb" && (
    <div className="flex items-center gap-1 pl-1" role="radiogroup" aria-label="New wire colour">
      {WIRE_COLOURS.map((c) => (
        <button
          key={c.v}
          type="button"
          role="radio"
          aria-checked={ed.prefs.wireColour === c.v}
          aria-label={`${c.name} wire`}
          title={c.name}
          onClick={() => ed.setPrefs((p) => ({ ...p, wireColour: c.v }))}
          className={`size-[18px] cursor-pointer rounded-full border-2 ${ed.prefs.wireColour === c.v ? "border-[var(--accent)]" : "border-[#2a3550]"}`}
          style={{ background: c.v }}
        />
      ))}
    </div>
  );
  const overlays = (
    <div className="flex items-center gap-0.5" role="group" aria-label="Result overlays">
      <TB label="Show node voltages" pressed={ed.prefs.overlays.voltages} onClick={() => ed.setPrefs((p) => ({ ...p, overlays: { ...p.overlays, voltages: !p.overlays.voltages } }))}>
        <span className="font-[family-name:var(--font-mono)] text-[11.5px]">V</span>
      </TB>
      <TB label="Show branch currents" pressed={ed.prefs.overlays.currents} onClick={() => ed.setPrefs((p) => ({ ...p, overlays: { ...p.overlays, currents: !p.overlays.currents } }))}>
        <span className="font-[family-name:var(--font-mono)] text-[11.5px]">I</span>
      </TB>
    </div>
  );
  const mode = (
    <div className="nx-seg p-[2px]!" role="group" aria-label="Experience">
      {(["beginner", "pro"] as const).map((m) => (
        <button key={m} type="button" aria-pressed={ed.prefs.mode === m} onClick={() => ed.setPrefs((p) => ({ ...p, mode: m }))} className="h-7! px-2.5! text-[10.5px]!">
          {m === "beginner" ? "Beginner" : "Pro"}
        </button>
      ))}
    </div>
  );
  const sep = <span aria-hidden="true" className="mx-1 hidden h-5 w-px shrink-0 bg-[var(--border)] sm:block" />;

  return (
    <div className="@container relative z-20 flex h-11 shrink-0 items-center gap-1 border-b border-[var(--border)] bg-[rgba(8,12,22,0.92)] px-1.5 backdrop-blur-md">
      <Menu label="File" trigger={<><IFile /><span className="hidden sm:inline">File</span></>} items={fileItems} />
      <NameField ed={ed} />
      {sep}
      <TB label="Undo" kbd="⌘Z" onClick={ed.undo} disabled={!ed.canUndo} className="max-sm:hidden">
        <IUndo />
      </TB>
      <TB label="Redo" kbd="⇧⌘Z" onClick={ed.redo} disabled={!ed.canRedo} className="max-sm:hidden">
        <IRedo />
      </TB>
      <div className="hidden items-center gap-1 @min-[720px]:flex">
        {sep}
        {tools}
        {swatches}
      </div>

      <div className="mx-auto flex min-w-0 items-center overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label="Workspace view">
        <div className="nx-seg shrink-0 p-[2px]!">
          {TABS.map((t) => (
            <button
              key={t.v}
              type="button"
              role="tab"
              id={`tab-${t.v}`}
              aria-selected={ed.tab === t.v}
              aria-controls="nx-build-view"
              onClick={() => ed.setTab(t.v)}
              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
              title={`${t.label}  ${TABS.indexOf(t) + 1}`}
              className="h-7! px-2! text-[10.5px]! sm:px-3!"
            >
              <span className="hidden @min-[1100px]:inline">{t.label}</span>
              <span className="@min-[1100px]:hidden">{t.short}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="hidden items-center gap-1 @min-[1220px]:flex">
        {overlays}
        {sep}
        {mode}
        {sep}
      </div>
      <div className="@min-[1220px]:hidden">
        <Menu
          label="More tools"
          align="right"
          trigger={<IMore />}
          items={[
            { label: "Undo", hint: "⌘Z", onSelect: ed.undo, disabled: !ed.canUndo },
            { label: "Redo", hint: "⇧⌘Z", onSelect: ed.redo, disabled: !ed.canRedo },
            { label: `${ed.prefs.auto ? "✓ " : ""}Auto re-run`, onSelect: () => ed.setPrefs((p) => ({ ...p, auto: !p.auto })) },
            { separator: true, label: "Tools" },
            { label: "Select", hint: "V", onSelect: () => ed.setTool({ kind: "select" }) },
            { label: "Wire", hint: "W", onSelect: () => ed.setTool({ kind: "wire" }) },
            { label: "Multimeter probe", onSelect: () => ed.setTool({ kind: "probe", slot: "a" }) },
            { separator: true, label: "View" },
            { label: "Zoom in", hint: "+", onSelect: () => ed.handle()?.zoom(1.25), disabled: !canvas },
            { label: "Zoom out", hint: "−", onSelect: () => ed.handle()?.zoom(1 / 1.25), disabled: !canvas },
            { label: "Fit to view", hint: "F", onSelect: () => ed.handle()?.fit(), disabled: !canvas },
            { label: `${ed.prefs.overlays.voltages ? "Hide" : "Show"} node voltages`, onSelect: () => ed.setPrefs((p) => ({ ...p, overlays: { ...p.overlays, voltages: !p.overlays.voltages } })) },
            { label: `${ed.prefs.overlays.currents ? "Hide" : "Show"} branch currents`, onSelect: () => ed.setPrefs((p) => ({ ...p, overlays: { ...p.overlays, currents: !p.overlays.currents } })) },
            { separator: true, label: "Analyse" },
            ...analyseItems(go),
            { separator: true, label: "Experience" },
            { label: `${ed.prefs.mode === "beginner" ? "✓ " : ""}Beginner`, onSelect: () => ed.setPrefs((p) => ({ ...p, mode: "beginner" })) },
            { label: `${ed.prefs.mode === "pro" ? "✓ " : ""}Pro`, onSelect: () => ed.setPrefs((p) => ({ ...p, mode: "pro" })) },
          ]}
        />
      </div>
      <TB label="Keyboard shortcuts" kbd="?" onClick={file.shortcuts} className="@max-[1220px]:hidden">
        <IKeyboard />
      </TB>
      <label className="hidden shrink-0 cursor-pointer items-center gap-1.5 px-1 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)] @min-[900px]:flex" title="Re-run the DC analysis after every change">
        <input type="checkbox" className="accent-[var(--accent)]" checked={ed.prefs.auto} onChange={(e) => ed.setPrefs((p) => ({ ...p, auto: e.target.checked }))} />
        Auto
      </label>
      <button type="button" className={`${primaryBtn} shrink-0`} onClick={ed.run} disabled={ed.solving || ed.empty} title="Run DC analysis  ⌘↵">
        <IPlay />
        <span className="hidden sm:inline">{ed.solving ? "Solving…" : "Run"}</span>
      </button>
    </div>
  );
}
