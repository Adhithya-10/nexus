"use client";

// Searchable component palette. Drag a part onto a canvas, or click it to arm click-to-place (touch friendly).

import { useMemo, useState } from "react";

import { PART_SPECS, type PartGroup } from "@/lib/nexus/circuit/parts";
import { PART_DRAG_MIME, type Tool } from "./types";
import { PartGlyph, SimTag } from "./ui";

const GROUPS: PartGroup[] = ["Sources", "Passives", "Semiconductors", "Switches", "Schematic", "Integrated circuits", "Boards"];

export default function Palette({ tool, setTool, beginner, onPicked }: { tool: Tool; setTool: (t: Tool) => void; beginner: boolean; onPicked?: () => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return PART_SPECS.filter((s) => {
      const hay = `${s.name} ${s.kind} ${s.prefix} ${s.keywords ?? ""} ${s.summary} ${s.group}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [q]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-[var(--border)] p-2">
        <label className="sr-only" htmlFor="nx-palette-search">
          Search parts
        </label>
        <input
          id="nx-palette-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search parts…"
          autoComplete="off"
          className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 text-[12.5px] text-[var(--fg)] outline-none placeholder:text-[var(--muted)]/70 focus-visible:border-[var(--accent)]"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 py-2">
        {GROUPS.map((g) => {
          const items = list.filter((s) => s.group === g);
          if (!items.length) return null;
          return (
            <div key={g} className="mb-2.5">
              <div className="px-1.5 pb-1 font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.16em] text-[var(--muted)]/75">{g}</div>
              <ul className="m-0 flex list-none flex-col gap-px p-0">
                {items.map((s) => {
                  const armed = tool.kind === "place" && tool.part === s.kind;
                  return (
                    <li key={s.kind}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(PART_DRAG_MIME, s.kind);
                          e.dataTransfer.setData("text/plain", s.name);
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() => {
                          setTool(armed ? { kind: "select" } : { kind: "place", part: s.kind });
                          onPicked?.();
                        }}
                        aria-pressed={armed}
                        title={`${s.summary}\nClick, then click the canvas to place, or drag it onto the canvas.`}
                        className={`group flex w-full cursor-grab items-center gap-2 rounded-[var(--radius-sm)] border px-1.5 py-1 text-left transition-colors active:cursor-grabbing ${
                          armed ? "border-[var(--accent)]/50 bg-[rgba(34,211,238,0.08)]" : "border-transparent hover:bg-[rgba(242,245,250,0.04)]"
                        }`}
                      >
                        <span className={`inline-flex w-8 shrink-0 justify-center ${armed ? "text-[var(--accent)]" : "text-[#c9d2e0] group-hover:text-[var(--fg)]"}`}>
                          <PartGlyph kind={s.kind} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-[12.5px] leading-[1.3] text-[var(--fg)]">{s.name}</span>
                          {beginner && <span className="truncate text-[11px] leading-[1.35] text-[var(--muted)]">{s.summary}</span>}
                        </span>
                        {s.sim !== "supported" && <SimTag sim={s.sim} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {list.length === 0 && <p className="px-2 py-4 text-[12.5px] text-[var(--muted)]">No part matches “{q}”.</p>}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-[var(--border)] px-3 py-2.5">
        <span className="font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.16em] text-[var(--muted)]/75">Simulation support</span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <SimTag sim="supported" /> solved
          </span>
          <span className="inline-flex items-center gap-1.5">
            <SimTag sim="design-only" /> no model yet
          </span>
        </div>
        <p className="m-0 text-[11px] leading-[1.45] text-[var(--muted)]/85">Untagged parts have a DC model. Drag onto the canvas, or click then click to place.</p>
      </div>
    </div>
  );
}
