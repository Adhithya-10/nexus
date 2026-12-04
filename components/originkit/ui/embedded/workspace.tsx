"use client";

// The NEXUS embedded workspace: files and examples | code editor over a dock (serial monitor, diagnostics, CPU,
// pinout) | virtual board. On phones and tablets one view shows at a time, picked from a tab bar.
// Arduino Uno firmware (Intel HEX) runs on an ATmega328P emulator (avr8js); ESP32 and Pico are design/source only.

import { useCallback, useEffect, useRef, useState, type ReactNode, type SVGProps } from "react";

import { exampleBundle } from "@/lib/nexus/embedded/examples";
import { BOARD_IDS, BOARD_INFO, type EmbeddedBoardId } from "@/lib/nexus/embedded/model";
import AppShell from "@/components/originkit/ui/shell/app-shell";
import { Dialog, IPlay, IMore, Menu, TB, download, fileSafe, panelBtn, primaryBtn, tbBtn } from "@/components/originkit/ui/build/editor/ui";
import { BoardPanel, PinoutPanel } from "./board-panel";
import CodeEditor from "./code-editor";
import { Badge, CpuPanel, Diagnostics, ExampleInfo, ExampleList, Explorer, SerialMonitor, collectDiagnostics, exampleStatus, firmwareStatus } from "./panels";
import { useEmbedded, type Embedded } from "./use-embedded";

// ---------- Icons ----------

type P = SVGProps<SVGSVGElement>;
const ic = (p: P, d: ReactNode) => (
  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {d}
  </svg>
);
const IPause = (p: P) => ic(p, <path d="M7 4.5v11M13 4.5v11" />);
const IStep = (p: P) => ic(p, <path d="M5 4.5v11l7-5.5zM15 4.5v11" />);
const IReset = (p: P) => ic(p, <path d="M4.5 10a5.5 5.5 0 1 0 1.8-4.1M4 3v4h4" />);
const IUpload = (p: P) => ic(p, <path d="M10 13V3.5M6.5 7 10 3.5 13.5 7M4 13.5v3h12v-3" />);
const ILock = (p: P) => ic(p, <><rect x="4.5" y="9" width="11" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></>);
const IAsm = (p: P) => ic(p, <path d="M3.5 6.5 7 10l-3.5 3.5M9.5 14.5h7" />);

type Dock = "serial" | "diagnostics" | "cpu" | "pinout";
type MobileView = "code" | "board" | "serial" | "files" | "info";

type DialogState =
  | { kind: "compile" }
  | { kind: "hex-errors"; name: string; errors: ReadonlyArray<string> }
  | { kind: "confirm-example"; id: string }
  | null;

// ---------- Toolbar ----------

function Toolbar({ e, onCompile, onImport, onExample, onAssemble }: { e: Embedded; onCompile: () => void; onImport: () => void; onExample: (id: string) => void; onAssemble: () => void }) {
  const running = e.runState === "running";
  const can = e.executable && e.snap !== null;
  const isAsm = !!e.activeFile && /\.(asm|s)$/i.test(e.activeFile.path);
  const base = fileSafe(e.example?.id ?? "firmware");
  const hex = e.hexFile;
  return (
    <div role="toolbar" aria-label="Embedded workspace" className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border)] bg-[rgba(8,12,22,0.92)] px-2 [scrollbar-width:none]">
      <div role="group" aria-label="Execution" className="flex items-center gap-0.5">
        <button
          type="button"
          className={`${primaryBtn} min-w-[76px]`}
          onClick={running ? e.pause : e.run}
          disabled={!can}
          aria-label={running ? "Pause" : "Run"}
          title={can ? (running ? "Pause  ⌘↵" : "Run firmware  ⌘↵") : e.boardInfo.runtime ? "Load valid firmware to run" : "No emulator for this board"}
        >
          {running ? <IPause /> : <IPlay />}
          <span>{running ? "Pause" : "Run"}</span>
        </button>
        <TB label="Step one instruction" kbd="F10" onClick={e.step} disabled={!can}>
          <IStep />
          <span className="hidden xl:inline">Step</span>
        </TB>
        <TB label="Reset the chip" onClick={e.reset} disabled={!can}>
          <IReset />
          <span className="hidden xl:inline">Reset</span>
        </TB>
      </div>
      <div role="group" aria-label="Emulation speed" className="ml-1 flex items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] p-0.5">
        {(["realtime", "max"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={e.ws.speed === s}
            onClick={() => e.setSpeed(s)}
            title={s === "realtime" ? "16 million cycles per second of wall time (when this device keeps up)" : "As fast as this device allows"}
            className={`h-7 cursor-pointer rounded-[6px] px-2 text-[12px] ${e.ws.speed === s ? "bg-[rgba(242,245,250,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
          >
            {s === "realtime" ? "1×" : "Max"}
            <span className="sr-only">{s === "realtime" ? " real time" : " speed"}</span>
          </button>
        ))}
      </div>
      <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-[var(--border)]" />
      <label className="sr-only" htmlFor="nx-board">Board</label>
      <select
        id="nx-board"
        value={e.board}
        onChange={(ev) => e.setBoard(ev.target.value as EmbeddedBoardId)}
        className="h-8 shrink-0 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 text-[12.5px] text-[var(--fg)] outline-none hover:border-[#2a3550] focus-visible:border-[var(--accent)]"
      >
        {BOARD_IDS.map((b) => (
          <option key={b} value={b}>
            {BOARD_INFO[b].name}{BOARD_INFO[b].runtime ? "" : " (source only)"}
          </option>
        ))}
      </select>
      <Menu
        label="Examples"
        trigger={<span className="flex items-center gap-1">Examples</span>}
        items={e.examples.map((x) => ({ label: x.title, hint: x.status === "executable" ? "Executable" : "Source only", onSelect: () => onExample(x.id) }))}
      />
      <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-[var(--border)]" />
      <button type="button" className={`${tbBtn} opacity-60`} aria-disabled="true" onClick={onCompile} title="Compile is unavailable: there is no C++ compiler in the browser. Click for the workaround.">
        <ILock />
        <span className="hidden md:inline">Compile</span>
        <span className="sr-only md:hidden">Compile (unavailable, explains why)</span>
      </button>
      <TB label={isAsm ? `Assemble ${e.activeFile!.path} into firmware.hex` : "Assemble (open an .asm file)"} onClick={onAssemble} disabled={!isAsm || e.board !== "arduino-uno-r3"}>
        <IAsm />
        <span className="hidden md:inline">Assemble</span>
      </TB>
      <TB label="Import a .hex firmware file" onClick={onImport}>
        <IUpload />
        <span className="hidden md:inline">Import .hex</span>
      </TB>
      <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">
        <Badge status={firmwareStatus(e)} className="hidden sm:inline-flex" />
        <Menu
          label="More actions"
          align="right"
          trigger={<IMore />}
          items={[
            { label: "Download firmware.hex", disabled: !hex, onSelect: () => hex && download(`${base}.hex`, hex.content, "text/plain") },
            { label: "Export workspace (.json)", onSelect: () => download(`${base}.nexus-firmware.json`, JSON.stringify({ schema: "nexus.firmware", version: 1, bundle: e.bundle }, null, 2), "application/json") },
            { label: "Download active file", disabled: !e.activeFile, onSelect: () => e.activeFile && download(e.activeFile.path, e.activeFile.content) },
          ]}
        />
      </div>
    </div>
  );
}

// ---------- Editor area ----------

function EditorArea({ e }: { e: Embedded }) {
  const f = e.activeFile;
  const isHex = f?.kind === "hex";
  const isSketch = !!f && /\.(ino|c|cpp)$/i.test(f.path) && !!e.example?.asm;
  // Highlight the program counter's source line when stepping the firmware assembled from this file.
  const src = e.snap?.cpu.source;
  const mark = f && src && /\.(asm|s)$/i.test(f.path) && e.runState !== "running" && e.snap!.cpu.cycles > 0 && f.content.split("\n")[src.line - 1]?.trim() === src.text ? src.line : null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[rgba(12,18,32,0.55)] px-3">
        <span className="font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)]">{f?.path ?? "No file"}</span>
        {isHex && <span className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--gold)]/90">read-only firmware</span>}
        {isSketch && <span className="truncate text-[11.5px] text-[var(--muted)]">Reference source; the bundled firmware is the hand-assembled equivalent.</span>}
        {e.parsed?.ok && isHex && <span className="ml-auto font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{e.parsed.bytesUsed} bytes · {e.parsed.records} records · checksums OK</span>}
      </div>
      <div className="min-h-0 flex-1">
        {f ? (
          <CodeEditor path={f.path} value={f.content} readOnly={isHex} onChange={(v) => e.editFile(f.path, v)} markLine={mark} />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-[13px] text-[var(--muted)]">Select a file, or load an example.</div>
        )}
      </div>
    </div>
  );
}

function DockTabs({ value, onChange, diagCount }: { value: Dock; onChange: (d: Dock) => void; diagCount: number }) {
  const tabs: { id: Dock; label: string }[] = [
    { id: "serial", label: "Serial monitor" },
    { id: "diagnostics", label: diagCount ? `Diagnostics (${diagCount})` : "Diagnostics" },
    { id: "cpu", label: "CPU" },
    { id: "pinout", label: "Pinout" },
  ];
  return (
    <div role="tablist" aria-label="Panels" className="flex h-9 shrink-0 items-end gap-1 overflow-x-auto border-b border-[var(--border)] bg-[rgba(12,18,32,0.55)] px-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          id={`nx-dock-${t.id}`}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          aria-controls="nx-dock-panel"
          onClick={() => onChange(t.id)}
          className={`h-8 shrink-0 cursor-pointer border-b-2 px-2.5 text-[12.5px] ${value === t.id ? "border-[var(--accent)] text-[var(--fg)]" : "border-transparent text-[var(--muted)] hover:text-[var(--fg)]"}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Status bar ----------

function StatusBar({ e }: { e: Embedded }) {
  const c = e.snap?.cpu;
  const st = firmwareStatus(e);
  return (
    <div className="flex h-8 shrink-0 items-center gap-3 overflow-hidden border-t border-[var(--border)] bg-[rgba(8,12,22,0.92)] px-3 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
      <span role="status" className={e.runState === "running" && !e.hidden ? "text-[var(--accent)]" : ""}>
        {e.runState === "running" ? (e.hidden ? "Paused while the tab is hidden" : "Running") : e.runState === "paused" ? "Paused" : c ? "Ready" : e.boardInfo.runtime ? "No firmware" : "Source only"}
      </span>
      {c && <span className="tabular-nums">t = {(c.seconds * 1000).toFixed(1)} ms</span>}
      {c && <span className="hidden tabular-nums sm:inline">{c.cycles.toLocaleString("en-US")} cycles</span>}
      {e.runState === "running" && e.ratio !== null && (
        <span className="hidden tabular-nums md:inline" title="Emulated time ÷ wall time over the last second">{(e.ratio * 100).toFixed(0)} % of real time</span>
      )}
      <span className="ml-auto truncate sm:hidden">{st.label}</span>
      <span className="ml-auto hidden truncate sm:inline">{e.boardInfo.name} · {e.boardInfo.mcu}</span>
    </div>
  );
}

// ---------- Workspace ----------

export default function EmbeddedWorkspace() {
  const e = useEmbedded();
  const [dock, setDock] = useState<Dock>("serial");
  const [view, setView] = useState<MobileView>("code");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [activePin, setActivePin] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Wide (lg) layout shows the dock; narrow shows one view at a time. Components with form ids render in one place only.
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setWide(mq.matches);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const onExample = useCallback(
    (id: string) => {
      const cur = e.example ? exampleBundle(e.example.id) : null;
      const modified = !cur || JSON.stringify(cur.files) !== JSON.stringify(e.bundle.files);
      if (modified && e.bundle.files.length > 0) setDialog({ kind: "confirm-example", id });
      else {
        e.loadExample(id);
        setView("code");
      }
    },
    [e],
  );

  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 512 * 1024) {
      setDialog({ kind: "hex-errors", name: file.name, errors: ["The file is larger than 512 KB: not an ATmega328P firmware image."] });
      return;
    }
    const r = e.importHex(await file.text());
    if (!r.ok) setDialog({ kind: "hex-errors", name: file.name, errors: r.errors });
    else setToast(`Imported ${file.name}: ${r.bytesUsed} bytes, every checksum valid. Saved as firmware.hex.`);
  };

  const onAssemble = () => {
    if (!e.activeFile) return;
    const ok = e.assembleFile(e.activeFile.path);
    if (ok) setToast(`Assembled ${e.activeFile.path} into firmware.hex. It runs on the emulator; NEXUS has not verified its behaviour.`);
    else {
      setDock("diagnostics");
      setView("info");
      setToast(`${e.activeFile.path} did not assemble; see Diagnostics.`);
    }
  };

  // Keyboard: ⌘/Ctrl+Enter run/pause, F10 step. Capture phase, so the code editor doesn't also act on ⌘Enter.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (dialog || !e.executable) return;
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        if (e.runState === "running") e.pause();
        else e.run();
      } else if (ev.key === "F10") {
        ev.preventDefault();
        ev.stopPropagation();
        e.step();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [e, dialog]);

  const diagCount = collectDiagnostics(e).filter((d) => d.severity !== "info").length;
  const crumbs = [{ label: "Workspace", href: "/workspace" }, { label: "Embedded", href: "/embedded" }, { label: e.link.hubName ?? e.example?.title ?? (e.projectId === "scratch" ? "Scratch" : e.projectId) }];

  const dockPanel = (d: Dock) =>
    d === "serial" ? <SerialMonitor e={e} /> : d === "diagnostics" ? <Diagnostics e={e} /> : d === "cpu" ? <CpuPanel e={e} /> : (
      <div className="h-full overflow-y-auto"><PinoutPanel e={e} activePin={activePin} setActivePin={setActivePin} /></div>
    );

  const mobileTabs: { id: MobileView; label: string }[] = [
    { id: "code", label: "Code" },
    { id: "board", label: "Board" },
    { id: "serial", label: "Serial" },
    { id: "files", label: "Files" },
    { id: "info", label: diagCount ? `Info (${diagCount})` : "Info" },
  ];

  return (
    <AppShell section="embedded" noInspector collapseNav crumbs={crumbs}>
      <div className="nx-embedded flex h-full min-h-0 flex-col">
        <h1 className="sr-only">Embedded: firmware workspace</h1>
        <Toolbar e={e} onCompile={() => setDialog({ kind: "compile" })} onImport={() => fileInput.current?.click()} onExample={onExample} onAssemble={onAssemble} />
        <LinkNotices e={e} />

        {/* Phones and tablets: one view at a time. */}
        <div role="tablist" aria-label="Views" className="flex h-10 shrink-0 items-stretch border-b border-[var(--border)] lg:hidden">
          {mobileTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              aria-controls="nx-embedded-view"
              onClick={() => setView(t.id)}
              className={`flex-1 cursor-pointer border-b-2 text-[12.5px] ${view === t.id ? "border-[var(--accent)] text-[var(--fg)]" : "border-transparent text-[var(--muted)]"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div id="nx-embedded-view" className="relative flex min-h-0 flex-1">
          {/* Left: files and examples */}
          <aside aria-label="Files and examples" className={`${view === "files" ? "flex" : "hidden"} w-full shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[rgba(12,18,32,0.55)] lg:flex lg:w-[236px]`}>
            <Explorer e={e} onPicked={() => setView("code")} />
            <ExampleList e={e} onLoad={onExample} />
          </aside>

          {/* Centre: editor over the dock */}
          <section aria-label="Editor" className={`${view === "code" || view === "serial" ? "flex" : "hidden"} min-w-0 flex-1 flex-col bg-[#03060c] lg:flex`}>
            <div className={`${view === "serial" ? "hidden" : "flex"} min-h-0 flex-1 flex-col lg:flex`}>
              <EditorArea e={e} />
            </div>
            {wide === false && view === "serial" && (
              <div className="flex min-h-0 flex-1 flex-col">
                <SerialMonitor e={e} />
              </div>
            )}
            {wide !== false && (
              <div className="hidden h-[38%] min-h-[220px] shrink-0 flex-col border-t border-[var(--border)] bg-[var(--bg)] lg:flex">
                <DockTabs value={dock} onChange={setDock} diagCount={diagCount} />
                <div id="nx-dock-panel" role="tabpanel" aria-labelledby={`nx-dock-${dock}`} className="min-h-0 flex-1">
                  {dockPanel(dock)}
                </div>
              </div>
            )}
          </section>

          {/* Right: virtual board (desktop) / Board view (phones) */}
          <aside aria-label="Virtual board" className={`${view === "board" ? "flex" : "hidden"} w-full shrink-0 flex-col overflow-y-auto border-l border-[var(--border)] bg-[rgba(12,18,32,0.55)] lg:flex lg:w-[340px]`}>
            <BoardPanel e={e} activePin={activePin} setActivePin={setActivePin} />
            <div className="border-t border-[var(--border)]">{wide === false ? <CpuPanel e={e} /> : <ExampleInfo e={e} />}</div>
          </aside>

          {/* Phones: info view (example notes, diagnostics, pinout) */}
          {wide === false && view === "info" && (
            <div className="flex w-full flex-col overflow-y-auto lg:hidden">
              <ExampleInfo e={e} />
              <div className="border-t border-[var(--border)]">
                <h2 className="m-0 px-3 pt-3 font-[family-name:var(--font-mono)] text-[10.5px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">Diagnostics</h2>
                <Diagnostics e={e} />
              </div>
              <div className="border-t border-[var(--border)]">
                <h2 className="m-0 px-3 pt-3 font-[family-name:var(--font-mono)] text-[10.5px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">Pinout</h2>
                <PinoutPanel e={e} activePin={activePin} setActivePin={setActivePin} />
              </div>
            </div>
          )}

          {toast && (
            <div role="status" className="pointer-events-auto absolute bottom-3 right-3 z-30 flex w-[min(400px,calc(100%-24px))] items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[#0a1020]/95 px-3 py-2 text-[12.5px] leading-[1.45] text-[var(--fg)] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)]">
              <span className="mt-[6px] size-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
              <span className="min-w-0 flex-1">{toast}</span>
              <button type="button" className="shrink-0 cursor-pointer bg-transparent text-[var(--muted)] hover:text-[var(--fg)]" aria-label="Dismiss" onClick={() => setToast(null)}>×</button>
            </div>
          )}
        </div>

        <StatusBar e={e} />

        <input
          ref={fileInput}
          type="file"
          aria-label="Firmware .hex file to import"
          accept=".hex,.ihex,text/plain"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(ev) => {
            void onImportFile(ev.target.files?.[0]);
            ev.target.value = "";
          }}
        />

        {dialog?.kind === "compile" && (
          <Dialog title="Compile is not available" onClose={() => setDialog(null)}>
            <div className="flex flex-col gap-3 text-[13.5px] leading-[1.6]">
              <p className="m-0 text-[var(--fg)]">There is no C++ compiler (avr-gcc) in the browser, so NEXUS cannot turn a sketch into firmware. The emulator runs compiled firmware instead.</p>
              <ol className="m-0 flex flex-col gap-1 pl-5 text-[var(--fg)]/90">
                <li>Open the sketch in the Arduino IDE with <b>Tools → Board → Arduino Uno</b>.</li>
                <li>Choose <b>Sketch → Export Compiled Binary</b>.</li>
                <li>In NEXUS, click <b>Import .hex</b> and pick the <code>.ino.hex</code> file (not the <code>with_bootloader</code> one).</li>
              </ol>
              <p className="m-0 text-[var(--muted)]">The bundled examples run because their firmware was written in assembly (the <code>.asm</code> files) and built by NEXUS&apos;s own AVR assembler; you can edit those and press Assemble. Their <code>.ino</code> files are reference source only.</p>
              <div className="flex justify-end">
                <button type="button" className={panelBtn} onClick={() => setDialog(null)}>Close</button>
              </div>
            </div>
          </Dialog>
        )}
        {dialog?.kind === "hex-errors" && (
          <Dialog title="Firmware rejected" onClose={() => setDialog(null)}>
            <div className="flex flex-col gap-3 text-[13.5px] leading-[1.55]">
              <p className="m-0 text-[var(--fg)]">{dialog.name} was not loaded. Nothing in the workspace changed.</p>
              <ul className="m-0 flex list-disc flex-col gap-1 pl-5 font-[family-name:var(--font-mono)] text-[12.5px] text-[#ff9aa2]">
                {dialog.errors.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
              <div className="flex justify-end">
                <button type="button" className={panelBtn} onClick={() => setDialog(null)}>Close</button>
              </div>
            </div>
          </Dialog>
        )}
        {dialog?.kind === "confirm-example" && (
          <Dialog title="Load example" onClose={() => setDialog(null)}>
            <div className="flex flex-col gap-3 text-[13.5px] leading-[1.55]">
              <p className="m-0 text-[var(--fg)]">Loading “{e.examples.find((x) => x.id === dialog.id)?.title}” replaces the files in this workspace, including edits you have made. Download anything you want to keep first (More → Export workspace).</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge status={exampleStatus(e.examples.find((x) => x.id === dialog.id)!)} />
                <span className="flex gap-2">
                  <button type="button" className={panelBtn} onClick={() => setDialog(null)}>Cancel</button>
                  <button
                    type="button"
                    className={primaryBtn}
                    onClick={() => {
                      e.loadExample(dialog.id);
                      setDialog(null);
                      setView("code");
                    }}
                  >
                    Replace files
                  </button>
                </span>
              </div>
            </div>
          </Dialog>
        )}
      </div>
    </AppShell>
  );
}

/** Messages about the link the page was opened with (unknown example, hub project) and hub save failures. */
function LinkNotices({ e }: { e: ReturnType<typeof useEmbedded> }) {
  const items = [...e.link.notices, ...(e.hubError ? [{ tone: "warn" as const, text: `The firmware could not be saved to the project: ${e.hubError}` }] : [])];
  if (!items.length) return null;
  return (
    <ul className="m-0 flex shrink-0 list-none flex-col gap-1 border-b border-[var(--border)] bg-[rgba(12,18,32,0.7)] px-3 py-2 text-[12.5px] leading-[1.45]">
      {items.map((n) => (
        <li key={n.text} role={n.tone === "warn" ? "alert" : "status"} className="flex items-start gap-2">
          <span aria-hidden="true" className={`mt-[6px] size-1.5 shrink-0 rounded-full ${n.tone === "warn" ? "bg-[var(--gold)]" : "bg-[var(--accent)]"}`} />
          <span className={`min-w-0 flex-1 ${n.tone === "warn" ? "text-[var(--gold)]" : "text-[var(--fg)]"}`}>{n.text}</span>
          {e.link.notices.some((x) => x.text === n.text) && (
            <button type="button" className="min-h-6 min-w-6 shrink-0 cursor-pointer rounded bg-transparent text-[var(--muted)] hover:text-[var(--fg)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]" aria-label="Dismiss this message" onClick={() => e.dismissNotice(n.text)}>
              ×
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
