"use client";

// ⌘K search across pages, lessons, components, calculators and labs (lib/nexus/registry). Arrow keys move, Enter opens.

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { search, searchIndex, type SearchHit } from "@/lib/nexus/registry";
import { IconArrow, IconSearch } from "./icons";
import { useRecent } from "./store";

const KIND_LABEL: Record<SearchHit["kind"], string> = {
  page: "Page",
  lesson: "Lesson",
  component: "Component",
  calculator: "Calculator",
  lab: "Lab",
};

export default function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [recent] = useRecent();
  const listId = useId();
  const index = useMemo(() => searchIndex(), []);

  const hits = useMemo<SearchHit[]>(() => {
    if (q.trim() === "" && recent.length > 0) {
      const fromRecent = recent.slice(0, 5).map((r) => ({ kind: (r.kind === "instrument" ? "lab" : r.kind) as SearchHit["kind"], id: r.id, title: r.title, href: r.href, detail: "Recent" }));
      return [...fromRecent, ...search(index, "", 7).filter((h) => !fromRecent.some((r) => r.href === h.href))];
    }
    return search(index, q, 14);
  }, [q, index, recent]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setQ("");
      setActive(0);
      requestAnimationFrame(() => input.current?.focus());
    } else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => setActive(0), [q]);

  const go = (hit: SearchHit | undefined) => {
    if (!hit) return;
    onClose();
    router.push(hit.href);
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label="Search NEXUS"
      className="nx-dialog m-auto mt-[12vh] w-[min(640px,calc(100vw-24px))] rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--fg)] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)] backdrop:bg-black/60 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)]">
        <IconSearch className="text-[var(--muted)]" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(hits.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(hits[active]);
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
          aria-label="Search NEXUS"
          placeholder="Search lessons, components, calculators, labs…"
          className="h-14 flex-1 border-0 bg-transparent text-[16px] text-[var(--fg)] outline-none placeholder:text-[var(--muted)]"
        />
        <kbd className="rounded border border-[var(--border)] px-1.5 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">esc</kbd>
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="m-0 max-h-[56vh] list-none overflow-y-auto p-[var(--space-2)]">
        {hits.length === 0 && <li className="px-[var(--space-3)] py-[var(--space-5)] text-[14px] text-[var(--muted)]">Nothing matches “{q}”.</li>}
        {hits.map((hit, i) => (
          <li
            key={`${hit.kind}-${hit.id}-${i}`}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onClick={() => go(hit)}
            className={`flex cursor-pointer items-center gap-[var(--space-3)] rounded-[var(--radius-sm)] px-[var(--space-3)] py-2.5 ${i === active ? "bg-[rgba(34,211,238,0.08)]" : ""}`}
          >
            <span className="w-[86px] shrink-0 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">{KIND_LABEL[hit.kind]}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] text-[var(--fg)]">{hit.title}</span>
              <span className="block truncate text-[12px] text-[var(--muted)]">{hit.detail}</span>
            </span>
            <IconArrow width={15} height={15} className={i === active ? "text-[var(--accent)]" : "text-transparent"} />
          </li>
        ))}
      </ul>
    </dialog>
  );
}
