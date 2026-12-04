"use client";

// Embedded workspace panels: status badges, file explorer, example list, serial monitor, diagnostics, CPU state and
// the example notes. Every number shown comes from the emulator, the HEX parser or the assembler.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { UNO_CLOCK_HZ } from "@/lib/nexus/embedded/avr-runtime";
import type { EmbeddedExample } from "@/lib/nexus/embedded/examples";
import { BOARD_INFO, MONITOR_BAUDS, type FirmwareFile } from "@/lib/nexus/embedded/model";
import { IFile, ITrash, SevChip, fieldCls, panelBtn } from "@/components/originkit/ui/build/editor/ui";
import type { Embedded } from "./use-embedded";

const mono = "font-[family-name:var(--font-mono)]";
const hex4 = (n: number) => `0x${n.toString(16).toUpperCase().padStart(4, "0")}`;

// ---------- Badges ----------

export type Status = { label: string; tone: "cyan" | "gold" | "indigo" | "red" | "muted"; title: string };

const TONE: Record<Status["tone"], string> = {
  cyan: "border-[var(--accent)]/40 text-[var(--accent)] bg-[rgba(34,211,238,0.06)]",
  gold: "border-[var(--gold)]/40 text-[var(--gold)] bg-[rgba(212,166,74,0.06)]",
  indigo: "border-[#6366f1]/50 text-[#a5a8ff] bg-[rgba(99,102,241,0.08)]",
  red: "border-[#ff7a85]/45 text-[#ff9aa2] bg-[rgba(255,122,133,0.06)]",
  muted: "border-[var(--border)] text-[var(--muted)]",
};

export function Badge({ status, className = "" }: { status: Status; className?: string }) {
  return (
    <span title={status.title} className={`inline-flex h-[20px] shrink-0 items-center whitespace-nowrap rounded-[4px] border px-1.5 ${mono} text-[10px] uppercase leading-none tracking-[0.06em] ${TONE[status.tone]} ${className}`}>
      {status.label}
    </span>
  );
}

export function exampleStatus(ex: EmbeddedExample): Status {
  return ex.status === "executable"
    ? { label: "Executable", tone: "cyan", title: `Firmware runs on the ATmega328P emulator. Verified by automated tests: ${ex.verifiedBy ?? ""}` }
    : { label: "Source only", tone: "gold", title: "No emulator for this board: the source is for building and flashing with the vendor toolchain." };
}

/** What the workspace can do with its current firmware, in one badge. */
export function firmwareStatus(e: Embedded): Status {
  if (!e.boardInfo.runtime) return { label: "Source only · no emulator", tone: "gold", title: e.boardInfo.note };
  if (!e.hexFile) return { label: "No firmware", tone: "muted", title: "Import a .hex file or assemble an .asm file to run." };
  if (!e.parsed?.ok) return { label: "Invalid HEX", tone: "red", title: "The firmware file failed validation; see Diagnostics." };
  if (e.origin === "bundled" && e.example?.status === "executable") return { label: "Executable · verified", tone: "cyan", title: `Bundled example firmware, checked by automated tests: ${e.example.verifiedBy ?? ""}` };
  return { label: "Executable · your firmware", tone: "indigo", title: "Runs on the emulator. Not one of the verified examples, so its behaviour is not checked by NEXUS." };
}

// ---------- Panel chrome ----------

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-3">
      <h2 className={`m-0 ${mono} text-[10.5px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]`}>{children}</h2>
      {aside}
    </div>
  );
}

// ---------- Explorer ----------

const KIND_TAG: Record<FirmwareFile["kind"], string> = { source: "src", hex: "hex", note: "doc" };

export function Explorer({ e, onPicked }: { e: Embedded; onPicked?: () => void }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const valid = /^[\w][\w.\- ]{0,63}$/.test(name) && !e.bundle.files.some((f) => f.path === name);
  return (
    <div className="flex flex-col">
      <PanelTitle
        aside={
          <button type="button" className="h-6 cursor-pointer rounded-[4px] px-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--fg)]" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            + New
          </button>
        }
      >
        Files
      </PanelTitle>
      {adding && (
        <form
          className="flex gap-1.5 border-b border-[var(--border)] p-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!valid) return;
            e.addFile(name.trim());
            setName("");
            setAdding(false);
            onPicked?.();
          }}
        >
          <label className="sr-only" htmlFor="nx-new-file">New file name</label>
          <input id="nx-new-file" autoFocus value={name} onChange={(ev) => setName(ev.target.value)} placeholder="notes.md, blink2.asm" className={fieldCls} aria-invalid={name !== "" && !valid} />
          <button type="submit" className={panelBtn} disabled={!valid}>Add</button>
        </form>
      )}
      <ul className="m-0 list-none p-1" aria-label="Files">
        {e.bundle.files.map((f) => {
          const active = f.path === e.activeFile?.path;
          return (
            <li key={f.path} className="group flex items-center">
              <button
                type="button"
                onClick={() => {
                  e.setActive(f.path);
                  onPicked?.();
                }}
                aria-current={active ? "true" : undefined}
                className={`flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2 text-left text-[13px] ${active ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"}`}
              >
                <IFile width={14} height={14} className={f.kind === "hex" ? "text-[var(--gold)]" : f.kind === "note" ? "text-[var(--muted)]" : "text-[var(--accent)]"} />
                <span className={`min-w-0 flex-1 truncate ${mono} text-[12.5px]`}>{f.path}</span>
                <span className={`${mono} text-[9.5px] uppercase text-[var(--muted)]/70`}>{KIND_TAG[f.kind]}</span>
              </button>
              <button
                type="button"
                aria-label={`Delete ${f.path}`}
                title={`Delete ${f.path}`}
                onClick={() => e.deleteFile(f.path)}
                className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-[4px] text-[var(--muted)] opacity-0 hover:text-[#ff9aa2] focus-visible:opacity-100 group-hover:opacity-100 max-lg:opacity-60"
              >
                <ITrash width={13} height={13} />
              </button>
            </li>
          );
        })}
        {e.bundle.files.length === 0 && <li className="px-2 py-3 text-[12.5px] text-[var(--muted)]">No files. Load an example or add one.</li>}
      </ul>
    </div>
  );
}

// ---------- Examples ----------

export function ExampleList({ e, onLoad }: { e: Embedded; onLoad: (id: string) => void }) {
  return (
    <div className="flex flex-col">
      <PanelTitle>Examples</PanelTitle>
      <ul className="m-0 list-none p-1" aria-label="Examples">
        {e.examples.map((ex) => {
          const active = ex.id === e.example?.id;
          return (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => onLoad(ex.id)}
                aria-current={active ? "true" : undefined}
                className={`flex w-full cursor-pointer flex-col gap-1 rounded-[var(--radius-sm)] px-2 py-2 text-left ${active ? "bg-[rgba(34,211,238,0.08)]" : "hover:bg-[rgba(242,245,250,0.04)]"}`}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className={`min-w-0 truncate text-[13px] ${active ? "text-[var(--fg)]" : "text-[var(--fg)]/90"}`}>{ex.title}</span>
                  <Badge status={exampleStatus(ex)} />
                </span>
                <span className={`${mono} text-[10.5px] text-[var(--muted)]`}>{BOARD_INFO[ex.board].name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------- Serial monitor ----------

function printable(s: string): string {
  return s.replace(/\r\n/g, "\n").replace(/\r/g, "").replace(/[\x00-\x08\x0b-\x1f\x7f-\xff]/g, (c) => `⟨${c.charCodeAt(0).toString(16).padStart(2, "0")}⟩`);
}

const ENDINGS = [
  { id: "none", label: "No line ending", v: "" },
  { id: "lf", label: "Newline (LF)", v: "\n" },
  { id: "cr", label: "Carriage return", v: "\r" },
  { id: "crlf", label: "Both CR & LF", v: "\r\n" },
] as const;

export function SerialMonitor({ e }: { e: Embedded }) {
  const [input, setInput] = useState("");
  const [ending, setEnding] = useState<(typeof ENDINGS)[number]["id"]>("none");
  const [follow, setFollow] = useState(true);
  const out = useRef<HTMLPreElement>(null);
  const cfg = e.snap?.serial ?? null;
  const live = e.snap !== null;
  const mismatch = cfg !== null && Math.abs(cfg.baud - e.ws.monitorBaud) / e.ws.monitorBaud > 0.05;
  const text = useMemo(() => printable(e.log), [e.log]);
  useEffect(() => {
    if (follow && out.current) out.current.scrollTop = out.current.scrollHeight;
  }, [text, follow]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-1">
        <span className={`${mono} text-[11px] ${cfg ? "text-[var(--accent)]" : "text-[var(--muted)]"}`} title="As configured by the running firmware">
          {cfg ? `UART ${cfg.baud} baud · ${cfg.frame} · UBRR0 ${cfg.ubrr}${cfg.doubleSpeed ? " · U2X" : ""}` : live ? "USART0 off (firmware has not enabled it)" : "No firmware running"}
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <label className="sr-only" htmlFor="nx-baud">Monitor baud rate</label>
          <select id="nx-baud" value={e.ws.monitorBaud} onChange={(ev) => e.setMonitorBaud(Number(ev.target.value))} className={`${fieldCls} h-7 w-auto pr-1`}>
            {MONITOR_BAUDS.map((b) => (
              <option key={b} value={b}>{b} baud</option>
            ))}
          </select>
          <button type="button" className={`${panelBtn} h-7`} aria-pressed={follow} onClick={() => setFollow((v) => !v)} title="Keep the newest output in view">
            Autoscroll {follow ? "on" : "off"}
          </button>
          <button type="button" className={`${panelBtn} h-7`} onClick={e.clearSerial}>Clear</button>
        </span>
      </div>
      {mismatch && (
        <p role="alert" className="m-0 border-b border-[var(--gold)]/30 bg-[rgba(212,166,74,0.07)] px-3 py-1.5 text-[12px] leading-[1.45] text-[var(--gold)]">
          The monitor is set to {e.ws.monitorBaud} baud but the firmware sends at {cfg!.baud}. A real terminal would show garbled characters; NEXUS still shows the bytes the firmware wrote.
        </p>
      )}
      <pre
        ref={out}
        role="log"
        aria-live="off"
        aria-label="Serial output"
        tabIndex={0}
        className={`m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all bg-[#03060c] px-3 py-2 ${mono} text-[12.5px] leading-[1.55] ${mismatch ? "text-[var(--fg)]/55" : "text-[var(--fg)]"}`}
      >
        {text || <span className="text-[var(--muted)]">{live ? "Waiting for serial output…" : "Run firmware that uses Serial to see its output here."}</span>}
      </pre>
      <form
        className="flex shrink-0 flex-wrap gap-1.5 border-t border-[var(--border)] p-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!input && ending === "none") return;
          e.sendSerial(input + ENDINGS.find((x) => x.id === ending)!.v);
          setInput("");
        }}
      >
        <label className="sr-only" htmlFor="nx-serial-in">Send to the board</label>
        <input id="nx-serial-in" value={input} onChange={(ev) => setInput(ev.target.value)} disabled={!live} placeholder={live ? "Send to USART0 RX…" : "Load firmware to send"} className={`${fieldCls} min-w-[140px] flex-1`} />
        <label className="sr-only" htmlFor="nx-ending">Line ending</label>
        <select id="nx-ending" value={ending} onChange={(ev) => setEnding(ev.target.value as typeof ending)} className={`${fieldCls} w-auto`} disabled={!live}>
          {ENDINGS.map((x) => (
            <option key={x.id} value={x.id}>{x.label}</option>
          ))}
        </select>
        <button type="submit" className={panelBtn} disabled={!live}>Send</button>
        {(e.snap?.pending ?? 0) > 0 && <span className={`${mono} self-center text-[11px] text-[var(--muted)]`}>{e.snap!.pending} byte{e.snap!.pending === 1 ? "" : "s"} queued{e.runState !== "running" ? " (run to deliver)" : ""}</span>}
      </form>
    </div>
  );
}

// ---------- Diagnostics ----------

export type Diag = { severity: "error" | "warning" | "info"; source: string; message: string };

export function collectDiagnostics(e: Embedded): Diag[] {
  const out: Diag[] = [];
  if (!e.boardInfo.runtime) out.push({ severity: "info", source: "Board", message: e.boardInfo.note });
  if (e.parsed && !e.parsed.ok) for (const m of e.parsed.errors) out.push({ severity: "error", source: e.hexFile?.path ?? "HEX", message: m });
  if (e.parsed?.ok) for (const m of e.parsed.warnings) out.push({ severity: "warning", source: e.hexFile?.path ?? "HEX", message: m });
  if (e.asmErrors) for (const x of e.asmErrors.errors) out.push({ severity: "error", source: `${e.asmErrors.path}:${x.line}`, message: x.message });
  for (const d of e.snap?.diagnostics ?? []) out.push({ severity: d.severity, source: "Emulator", message: d.message });
  if (e.boardInfo.runtime && !e.hexFile) out.push({ severity: "info", source: "Firmware", message: "No firmware.hex in this workspace. Import a .hex built with the Arduino IDE, or assemble an .asm file." });
  return out;
}

export function Diagnostics({ e }: { e: Embedded }) {
  const list = collectDiagnostics(e);
  return (
    <div className="h-full overflow-y-auto">
      {list.length === 0 ? (
        <p className="m-0 px-3 py-3 text-[13px] text-[var(--muted)]">No problems found. The firmware parsed cleanly{e.snap ? " and the emulator reports no wiring or execution issues" : ""}.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {list.map((d, i) => (
            <li key={i} className="flex gap-2.5 border-b border-[var(--border)] px-3 py-2 text-[12.5px] leading-[1.5] last:border-b-0">
              <SevChip severity={d.severity} />
              <span className="min-w-0">
                <span className={`${mono} mr-1.5 text-[11px] text-[var(--muted)]`}>{d.source}</span>
                <span className="text-[var(--fg)]">{d.message}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- CPU ----------

const FLAGS = ["C", "Z", "N", "V", "S", "H", "T", "I"];

export function CpuPanel({ e }: { e: Embedded }) {
  const c = e.snap?.cpu;
  if (!c) return <p className="m-0 px-3 py-3 text-[13px] text-[var(--muted)]">{e.boardInfo.runtime ? "Load valid firmware to inspect the CPU." : "No emulator for this board."}</p>;
  const row = (k: string, v: ReactNode) => (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border)]/60 py-1 text-[12.5px] last:border-b-0">
      <span className="text-[var(--muted)]">{k}</span>
      <span className={`${mono} tabular-nums text-[var(--fg)]`}>{v}</span>
    </div>
  );
  return (
    <div className="grid h-full content-start gap-x-6 overflow-y-auto px-3 py-2 sm:grid-cols-2">
      <div>
        {row("PC (word / byte)", `${hex4(c.pc)} / ${hex4(c.pc * 2)}`)}
        {row("Next opcode", hex4(c.opcode))}
        {row("SP", hex4(c.sp))}
        {row(
          "SREG",
          <span aria-label={`SREG flags set: ${FLAGS.filter((_, i) => c.sreg & (1 << i)).join(" ") || "none"}`}>
            {[...FLAGS].reverse().map((f, k) => {
              const on = (c.sreg >> (7 - k)) & 1;
              return (
                <span key={f} className={on ? "text-[var(--accent)]" : "text-[var(--muted)]/40"}>
                  {f}
                </span>
              );
            })}
          </span>,
        )}
      </div>
      <div>
        {row("Cycles", c.cycles.toLocaleString("en-US"))}
        {row("Emulated time", `${(c.seconds * 1000).toFixed(3)} ms`)}
        {row("Instructions", c.instructions.toLocaleString("en-US"))}
        {row("Speed vs real time", e.runState === "running" && e.ratio !== null ? `${(e.ratio * 100).toFixed(0)} %` : "—")}
      </div>
      <div className="sm:col-span-2">
        <div className="pt-2 text-[12px] text-[var(--muted)]">Next instruction source</div>
        <div className={`${mono} mt-1 truncate rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2 py-1.5 text-[12.5px] ${c.source ? "text-[var(--gold)]" : "text-[var(--muted)]"}`}>
          {c.source ? `line ${c.source.line}: ${c.source.text}` : "No source map (imported HEX). Step shows the PC and opcode only."}
        </div>
        <p className="m-0 mt-2 text-[11.5px] leading-[1.5] text-[var(--muted)]">Clock {UNO_CLOCK_HZ / 1e6} MHz. Emulated time is exact in CPU cycles; wall-clock pacing depends on this device.</p>
      </div>
    </div>
  );
}

// ---------- Example notes ----------

export function ExampleInfo({ e }: { e: Embedded }) {
  const ex = e.example;
  if (!ex)
    return (
      <div className="flex flex-col gap-2 px-3 py-3 text-[13px] leading-[1.55] text-[var(--muted)]">
        <p className="m-0">Your own workspace. Its firmware is not one of the verified examples.</p>
        <p className="m-0">{e.boardInfo.note}</p>
      </div>
    );
  const st = exampleStatus(ex);
  return (
    <div className="flex flex-col gap-3 px-3 py-3 text-[13px] leading-[1.55]">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 text-[15px] font-medium tracking-[-0.01em]">{ex.title}</h3>
        <Badge status={st} />
      </div>
      <p className="m-0 text-[var(--muted)]">{ex.summary}</p>
      {ex.verifiedBy && (
        <p className="m-0 rounded-[var(--radius-sm)] border border-[var(--accent)]/25 bg-[rgba(34,211,238,0.04)] px-2.5 py-2 text-[12.5px] text-[var(--fg)]/90">
          <span className={`${mono} mr-1 text-[10.5px] uppercase tracking-[0.08em] text-[var(--accent)]`}>Test evidence</span>
          {ex.verifiedBy}
        </p>
      )}
      <Block title="Expected behaviour">
        <p className="m-0 text-[var(--fg)]/90">{ex.expected}</p>
      </Block>
      <Block title="Components">
        <ul className="m-0 list-disc pl-4 text-[var(--fg)]/90">
          {ex.components.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Block>
      <Block title="Wiring">
        <table className="w-full border-collapse text-[12.5px]">
          <tbody>
            {ex.wiring.map((w, i) => (
              <tr key={i} className="border-b border-[var(--border)]/60 last:border-b-0">
                <th scope="row" className={`${mono} w-[76px] py-1 pr-2 text-left align-top font-normal text-[var(--accent)]`}>{w.pin}</th>
                <td className="py-1 text-[var(--fg)]/90">{w.to}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>
      <Block title="How it works">
        <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-[var(--fg)]/90">
          {ex.explanation.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </Block>
      <Block title="About the files">
        <p className="m-0 text-[var(--muted)]">
          {ex.asm
            ? "The .ino sketch is reference source; NEXUS cannot compile C++. The bundled firmware is the hand-assembled equivalent, built from the .asm file by NEXUS's AVR assembler. That is what the emulator runs."
            : "Source only. NEXUS has no emulator for this board; build and flash it with the vendor toolchain."}
        </p>
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className={`m-0 ${mono} text-[10.5px] font-normal uppercase tracking-[0.12em] text-[var(--muted)]`}>{title}</h4>
      {children}
    </section>
  );
}

