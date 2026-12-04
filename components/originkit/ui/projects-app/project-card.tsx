"use client";

// One project in the library: a card (grid) or a row (list), with its real schematic thumbnail, badges, favourite
// star, inline rename, Open in Build and a menu for the rest.

import { useEffect, useRef, useState } from "react";

import { projectSummary } from "@/lib/nexus/projects/format";
import type { LibraryEntry } from "@/lib/nexus/projects/library";
import { IMore, Menu, primaryBtn } from "@/components/originkit/ui/build/editor/ui";
import { CategoryBadge, DifficultyBadge, Star, Tag, inputCls, when } from "./primitives";
import { thumbnailUri } from "./thumbnail";

export type CardActions = {
  details: (id: string) => void;
  openInBuild: (id: string) => void;
  favorite: (id: string, on: boolean) => void;
  rename: (id: string, name: string) => void;
  duplicate: (id: string) => void;
  exportFile: (id: string) => void;
  trash: (id: string) => void;
};

export function Thumbnail({ entry, className = "" }: { entry: LibraryEntry; className?: string }) {
  const p = entry.project;
  const uri = thumbnailUri(p.id, p.updatedAt, p.circuit);
  return (
    <div className={`pj-thumb relative overflow-hidden ${className}`}>
      {uri ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={uri} alt={`Schematic of ${p.name}`} className="absolute inset-0 size-full object-contain p-2" draggable={false} />
      ) : (
        <span className="absolute inset-0 grid place-items-center font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]/80">Empty circuit</span>
      )}
    </div>
  );
}

function RenameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      ref={ref}
      defaultValue={name}
      aria-label="Project name"
      maxLength={200}
      className={`${inputCls} h-8 text-[14px] font-medium`}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
        else if (e.key === "Escape") {
          e.stopPropagation();
          finish(null);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

function menuItems(id: string, a: CardActions, startRename: () => void) {
  return [
    { label: "Details, notes and versions", onSelect: () => a.details(id) },
    { label: "Rename", onSelect: startRename },
    { label: "Duplicate", onSelect: () => a.duplicate(id) },
    { label: "Export project file", hint: ".nexus.json", onSelect: () => a.exportFile(id) },
    { separator: true as const },
    { label: "Move to Trash…", onSelect: () => a.trash(id) },
  ];
}

export function ProjectCard({ entry, actions, layout }: { entry: LibraryEntry; actions: CardActions; layout: "grid" | "list" }) {
  const p = entry.project;
  const [renaming, setRenaming] = useState(false);
  const sum = projectSummary(p);
  const facts = [`${sum.parts} part${sum.parts === 1 ? "" : "s"}`, sum.firmwareFiles ? `${sum.firmwareFiles} firmware file${sum.firmwareFiles === 1 ? "" : "s"}` : null, sum.hasLogic ? "logic" : null].filter(Boolean).join(" · ");
  const onRenamed = (name: string | null) => {
    setRenaming(false);
    if (name !== null && name.trim() && name.trim() !== p.name) actions.rename(p.id, name);
  };
  const title = renaming ? (
    <RenameField name={p.name} onDone={onRenamed} />
  ) : (
    <h3 className="m-0 min-w-0 truncate text-[15px] font-semibold leading-[1.3] tracking-[-0.01em]" title={p.name}>
      <button type="button" className="max-w-full cursor-pointer truncate bg-transparent p-0 text-left text-inherit hover:text-[var(--accent)]" onClick={() => actions.details(p.id)}>
        {p.name}
      </button>
    </h3>
  );
  const open = (
    <button type="button" className={`${primaryBtn} h-8`} onClick={() => actions.openInBuild(p.id)} aria-label={`Open ${p.name} in Build`}>
      Open in Build
    </button>
  );
  const menu = <Menu label={`More actions for ${p.name}`} trigger={<IMore />} items={menuItems(p.id, actions, () => setRenaming(true))} align="right" />;

  if (layout === "list")
    return (
      <li className="pj-card flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2 pr-2.5">
        <button type="button" onClick={() => actions.details(p.id)} className="shrink-0 cursor-pointer overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent p-0" aria-label={`Details for ${p.name}`}>
          <Thumbnail entry={entry} className="h-[52px] w-[84px]" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {title}
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <CategoryBadge category={p.category} />
            <span className="max-sm:hidden">
              <DifficultyBadge difficulty={p.difficulty} />
            </span>
            <span className="truncate text-[12px] text-[var(--muted)]">
              {facts} · Updated {when(p.updatedAt)}
            </span>
          </div>
        </div>
        <Star on={p.favorite} name={p.name} onToggle={() => actions.favorite(p.id, !p.favorite)} />
        <span className="max-sm:hidden">{open}</span>
        {menu}
      </li>
    );

  return (
    <li className="pj-card flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
      <button type="button" onClick={() => actions.details(p.id)} className="block cursor-pointer border-0 border-b border-[var(--border)] bg-transparent p-0" aria-label={`Details for ${p.name}`}>
        <Thumbnail entry={entry} className="aspect-[16/10] w-full" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-3.5">
        <div className="flex min-w-0 items-start gap-1">
          <div className="min-w-0 flex-1 pt-1">{title}</div>
          <Star on={p.favorite} name={p.name} onToggle={() => actions.favorite(p.id, !p.favorite)} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <CategoryBadge category={p.category} />
          <DifficultyBadge difficulty={p.difficulty} />
          {p.tags.slice(0, 3).map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
          {p.tags.length > 3 && <span className="text-[11px] text-[var(--muted)]">+{p.tags.length - 3}</span>}
        </div>
        <p className="text-[12.5px] leading-[1.45] text-[var(--muted)]">
          {facts}
          <br />
          Updated {when(p.updatedAt)}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {open}
          {menu}
        </div>
      </div>
    </li>
  );
}
