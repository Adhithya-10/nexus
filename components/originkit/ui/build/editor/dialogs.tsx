"use client";

// Dialogs: open from the local library (with rename/delete), import errors and notes, keyboard shortcuts,
// confirmation before discarding unsaved work.

import { useState } from "react";

import { deleteFromLibrary, listLibrary, saveToLibrary, type ProjectV2 } from "@/lib/nexus/circuit/project";
import { BIG_STEP } from "./a11y";
import { Dialog, fieldCls, panelBtn, primaryBtn } from "./ui";

const storage = () => (typeof window === "undefined" ? undefined : window.localStorage);

export function OpenDialog({ onOpen, onClose, currentId }: { onOpen: (p: ProjectV2) => void; onClose: () => void; currentId: string }) {
  const [list, setList] = useState(() => listLibrary(storage()));
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  return (
    <Dialog title="Open a saved circuit" onClose={onClose} wide>
      {list.length === 0 ? (
        <p className="m-0 text-[13.5px] text-[var(--muted)]">Nothing saved in this browser yet. Use File ▸ Save, or import a .nexus.json file.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {list.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] py-2 last:border-b-0">
              <div className="min-w-0 flex-1">
                {editing === p.id ? (
                  <input
                    autoFocus
                    aria-label="New name"
                    className={fieldCls}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && name.trim()) {
                        saveToLibrary(storage(), { ...p, name: name.trim() }, new Date(p.updatedAt));
                        setList(listLibrary(storage()));
                        setEditing(null);
                      } else if (e.key === "Escape") {
                        e.stopPropagation();
                        setEditing(null);
                      }
                    }}
                  />
                ) : (
                  <>
                    <div className="truncate text-[14px] text-[var(--fg)]">
                      {p.name} {p.id === currentId && <span className="ml-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.1em] text-[var(--accent)]">open</span>}
                    </div>
                    <div className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
                      {p.circuit.parts.length} parts · saved {new Date(p.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                    </div>
                  </>
                )}
              </div>
              <button type="button" className={primaryBtn} onClick={() => onOpen(p)}>
                Open
              </button>
              <button
                type="button"
                className={panelBtn}
                onClick={() => {
                  setEditing(p.id);
                  setName(p.name);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className={`${panelBtn} hover:border-[#ff7a85]/50! hover:text-[#ff9aa2]!`}
                onClick={() => {
                  if (!window.confirm(`Delete “${p.name}” from this browser? This cannot be undone.`)) return;
                  deleteFromLibrary(storage(), p.id);
                  setList(listLibrary(storage()));
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="m-0 mt-3 text-[11.5px] leading-[1.5] text-[var(--muted)]">Projects are stored only in this browser (localStorage). Export a .nexus.json to keep a copy elsewhere.</p>
    </Dialog>
  );
}

export function ImportReport({ errors, notes, onClose }: { errors: ReadonlyArray<string>; notes: ReadonlyArray<string>; onClose: () => void }) {
  return (
    <Dialog title={errors.length ? "Import failed" : "Imported"} onClose={onClose} wide>
      {errors.length > 0 ? (
        <>
          <p className="m-0 text-[13.5px] text-[var(--fg)]">The file was not loaded. Nothing in your current circuit changed. {errors.length === 1 ? "Problem" : `${errors.length} problems`}:</p>
          <ul className="m-0 mt-3 flex max-h-[50dvh] list-disc flex-col gap-1 overflow-y-auto pl-5 font-[family-name:var(--font-mono)] text-[12px] leading-[1.55] text-[#ff9aa2]">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-[1.55] text-[var(--fg)]">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end">
        <button type="button" className={primaryBtn} onClick={onClose}>
          OK
        </button>
      </div>
    </Dialog>
  );
}

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ["V / Esc", "Select tool (Esc also cancels a wire or placement)"],
  ["W", "Wire tool"],
  ["R", "Rotate the selection (in the current view)"],
  ["Space", "Toggle a selected switch"],
  ["Delete / Backspace", "Delete the selection"],
  ["⌘D / Ctrl+D", "Duplicate"],
  ["Arrow keys", "Nudge selected parts"],
  ["⌘Z / Ctrl+Z", "Undo"],
  ["⇧⌘Z / Ctrl+Y", "Redo"],
  ["F", "Fit to view"],
  ["+ / −", "Zoom in / out"],
  ["⌘↵ / Ctrl+Enter", "Run DC analysis"],
  ["⌘S / Ctrl+S", "Save to this browser"],
  ["1 2 3 4 5 6", "Breadboard · Schematic · Netlist · Results · Assistant · PCB"],
  ["?", "This list"],
];

/** Keys on a focused part or wire (a11y.ts): they act on that item, or on the whole selection when it is part of it. */
const ITEM_KEYS: ReadonlyArray<[string, string]> = [
  ["Tab / ⇧Tab", "Move focus between parts and wires on the canvas"],
  ["Enter / Space", "Select the focused item (⇧ adds or removes it); Space on a selected switch toggles it"],
  ["Arrow keys", "Move one grid step (schematic) or one hole (breadboard)"],
  ["⇧ + Arrow keys", `Move ${BIG_STEP} steps`],
  ["R", "Rotate 90°"],
  ["Delete / Backspace", "Delete it"],
];

function KeyList({ items }: { items: ReadonlyArray<[string, string]> }) {
  return (
    <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt>
            <kbd className="rounded-[4px] border border-[var(--border)] bg-[#03060c] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[11px] text-[var(--fg)]">{k}</kbd>
          </dt>
          <dd className="m-0 text-[13px] text-[var(--muted)]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const groupLabel = "m-0 mb-2.5 font-[family-name:var(--font-mono)] text-[10.5px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]";

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <div className="flex flex-col gap-5">
        <section aria-labelledby="keys-editor">
          <h3 id="keys-editor" className={groupLabel}>Editor</h3>
          <KeyList items={SHORTCUTS} />
        </section>
        <section aria-labelledby="keys-item" className="border-t border-[var(--border)] pt-4">
          <h3 id="keys-item" className={groupLabel}>On a focused part or wire</h3>
          <KeyList items={ITEM_KEYS} />
        </section>
      </div>
    </Dialog>
  );
}

export function ConfirmDialog({ title, message, confirm, onConfirm, onClose, secondary }: { title: string; message: string; confirm: string; onConfirm: () => void; onClose: () => void; secondary?: { label: string; run: () => void } }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="m-0 text-[13.5px] leading-[1.55] text-[var(--fg)]">{message}</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={panelBtn} onClick={onClose}>
          Cancel
        </button>
        {secondary && (
          <button
            type="button"
            className={panelBtn}
            onClick={() => {
              secondary.run();
              onClose();
            }}
          >
            {secondary.label}
          </button>
        )}
        <button
          type="button"
          className={primaryBtn}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirm}
        </button>
      </div>
    </Dialog>
  );
}
