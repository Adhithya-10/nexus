"use client";

// The project detail drawer: overview (category, difficulty, tags, summary, what the project holds, saved results with
// their current/stale status), Markdown notes, saved versions (snapshots), bill of materials and exports.

import { embeddedHref, exampleMatching } from "@/lib/nexus/embedded/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

import { bomCsv, bomRows } from "@/lib/nexus/circuit/project";
import {
  BOARD_LABEL,
  CATEGORIES,
  CATEGORY_LABEL,
  DIFFICULTIES,
  DIFFICULTY_LABEL,
  LIMITS,
  exportProjectV3Json,
  fileSlug,
  firmwareBundle,
  firmwareExports,
  notesMarkdown,
  projectFileName,
  projectSummary,
  resultsWithStatus,
  simConfigExport,
  type AnalysisKind,
  type Category,
  type Difficulty,
} from "@/lib/nexus/projects/format";
import { projectReportHtml, reportHtmlFile, reportMarkdownFile } from "@/lib/nexus/projects/export";
import { updateProject, type LibraryEntry } from "@/lib/nexus/projects/library";
import { BEFORE_RESTORE, SNAPSHOT_LIMITS, clearSnapshots, createSnapshot, deleteSnapshot, duplicateFromSnapshot, listSnapshots, restoreSnapshot, type SnapshotInfo } from "@/lib/nexus/projects/snapshots";
import { schematicToSvg } from "@/components/originkit/ui/build/editor/schematic-svg";
import { IClose, download, panelBtn, primaryBtn, tbBtn } from "@/components/originkit/ui/build/editor/ui";
import { ConfirmDialog, Drawer, Select, Star, inputCls, when } from "./primitives";
import { Thumbnail } from "./project-card";
import { hubStorage, type Hub } from "./use-hub";

type Tab = "overview" | "notes" | "versions" | "bom" | "export";
const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "notes", label: "Notes" },
  { id: "versions", label: "Versions" },
  { id: "bom", label: "Parts list" },
  { id: "export", label: "Export" },
];

const ANALYSIS_LABEL: Readonly<Record<AnalysisKind, string>> = { dc: "DC operating point", ac: "AC sweep", tran: "Transient", digital: "Digital logic" };

export type DetailActions = {
  openInBuild: (id: string) => void;
  duplicate: (id: string) => void;
  trash: (id: string) => void;
  rename: (id: string, name: string) => void;
  favorite: (id: string, on: boolean) => void;
  details: (id: string) => void;
};

export default function ProjectDetail({ entry, hub, actions, onClose }: { entry: LibraryEntry; hub: Hub; actions: DetailActions; onClose: () => void }) {
  const p = entry.project;
  const [tab, setTab] = useState<Tab>("overview");
  const [notes, setNotes] = useState(p.notes);
  const savedNotes = useRef(p.notes);
  const [renaming, setRenaming] = useState(false);
  const tabsId = useId();
  const dirtyNotes = notes !== savedNotes.current;

  // Another tab or Build may change the project: follow it unless the user is mid-edit.
  useEffect(() => {
    if (!dirtyNotes) {
      setNotes(p.notes);
      savedNotes.current = p.notes;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.notes]);

  const saveNotes = useCallback(() => {
    if (notes === savedNotes.current) return true;
    const ok = hub.run((s) => updateProject(s, p.id, { notes }), () => null);
    if (ok) savedNotes.current = notes;
    return ok !== null;
  }, [hub, notes, p.id]);

  const close = useCallback(() => {
    saveNotes();
    onClose();
  }, [saveNotes, onClose]);

  const onTabKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const j = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    setTab(TABS[j].id);
    document.getElementById(`${tabsId}-${TABS[j].id}`)?.focus();
  };

  return (
    <Drawer label={`Project: ${p.name}`} onClose={close}>
      <div className="flex shrink-0 items-start gap-2 border-b border-[var(--border)] px-4 pt-3 pb-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="label-muted text-[11px]">Project</span>
          {renaming ? (
            <input
              autoFocus
              defaultValue={p.name}
              maxLength={LIMITS.name}
              aria-label="Project name"
              className={`${inputCls} text-[17px] font-semibold`}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setRenaming(false);
                }
              }}
              onBlur={(e) => {
                const v = e.currentTarget.value.trim();
                setRenaming(false);
                if (v && v !== p.name) actions.rename(p.id, v);
              }}
            />
          ) : (
            <h2 className="m-0 flex min-w-0 items-center gap-2 text-[19px] leading-[1.25] tracking-[-0.015em]">
              <span className="truncate">{p.name}</span>
              <button type="button" className={`${tbBtn} h-7 px-1.5 text-[12px]`} onClick={() => setRenaming(true)}>
                Rename
              </button>
            </h2>
          )}
        </div>
        <Star on={p.favorite} name={p.name} onToggle={() => actions.favorite(p.id, !p.favorite)} />
        <button type="button" onClick={close} className={`${tbBtn} size-9`} aria-label="Close details">
          <IClose />
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <button type="button" className={`${primaryBtn} h-8`} onClick={() => actions.openInBuild(p.id)}>
          Open in Build
        </button>
        {p.firmware && (
          <a className={`${panelBtn} inline-flex items-center no-underline`} href={embeddedHref(exampleMatching(p.firmware), p.id)}>
            Open in Embedded
          </a>
        )}
        <button type="button" className={panelBtn} onClick={() => actions.duplicate(p.id)}>
          Duplicate
        </button>
        <button type="button" className={panelBtn} onClick={() => download(projectFileName(p), exportProjectV3Json(p), "application/json")}>
          Export file
        </button>
        <button type="button" className={`${panelBtn} ml-auto`} onClick={() => actions.trash(p.id)}>
          Move to Trash…
        </button>
      </div>

      <div role="tablist" aria-label="Project sections" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border)] px-3" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`${tabsId}-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${tabsId}-panel`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`relative h-10 shrink-0 cursor-pointer bg-transparent px-2.5 text-[13px] transition-colors ${tab === t.id ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
          >
            {t.label}
            {t.id === "notes" && dirtyNotes && <span className="ml-1 text-[var(--gold)]" aria-label="(unsaved)">•</span>}
            {tab === t.id && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-px bg-[var(--accent)]" />}
          </button>
        ))}
      </div>

      <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${tab}`} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {tab === "overview" && <Overview entry={entry} hub={hub} />}
        {tab === "notes" && <Notes value={notes} onChange={setNotes} dirty={dirtyNotes} onSave={saveNotes} onExport={() => {
          const f = notesMarkdown({ ...p, notes });
          download(f.filename, f.content, f.mime);
        }} />}
        {tab === "versions" && <Versions entry={entry} hub={hub} beforeChange={saveNotes} onOpenProject={actions.details} />}
        {tab === "bom" && <Bom entry={entry} />}
        {tab === "export" && <Exports entry={entry} />}
      </div>
    </Drawer>
  );
}

// ---------- Overview ----------

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] py-1.5 text-[13px] last:border-b-0">
      <dt className="text-[var(--muted)]">{label}</dt>
      <dd className="m-0 min-w-0 truncate text-right font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)] tabular-nums">{children}</dd>
    </div>
  );
}

function Overview({ entry, hub }: { entry: LibraryEntry; hub: Hub }) {
  const p = entry.project;
  const sum = projectSummary(p);
  const results = useMemo(() => resultsWithStatus(p), [p]);
  const [tag, setTag] = useState("");
  const update = (patch: Parameters<typeof updateProject>[2]) => hub.run((s) => updateProject(s, p.id, patch), () => null);
  const addTag = () => {
    const parts = tag.split(",").map((t) => t.trim()).filter(Boolean);
    if (!parts.length) return;
    if (p.tags.length + parts.length > LIMITS.tags) return hub.notify(`A project can have up to ${LIMITS.tags} tags.`, "warn");
    if (update({ tags: [...p.tags, ...parts] })) setTag("");
  };
  return (
    <div className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
        <Thumbnail entry={entry} className="aspect-[16/9] w-full" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Select<Category> label="Category" value={p.category} options={CATEGORIES.map((c) => ({ v: c, label: CATEGORY_LABEL[c] }))} onChange={(category) => update({ category })} className="justify-between" />
        <Select<Difficulty> label="Difficulty" value={p.difficulty} options={DIFFICULTIES.map((d) => ({ v: d, label: DIFFICULTY_LABEL[d] }))} onChange={(difficulty) => update({ difficulty })} className="justify-between" />
      </div>

      <div className="flex flex-col gap-2">
        <span className="label-muted text-[11px]">Tags</span>
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Tags">
          {p.tags.map((t) => (
            <li key={t} className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border)] pl-2.5 pr-1 text-[12.5px] text-[var(--fg)]">
              #{t}
              <button type="button" className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full bg-transparent text-[var(--muted)] hover:text-[var(--fg)]" aria-label={`Remove tag ${t}`} onClick={() => update({ tags: p.tags.filter((x) => x !== t) })}>
                <IClose width={12} height={12} />
              </button>
            </li>
          ))}
          {!p.tags.length && <li className="text-[12.5px] text-[var(--muted)]">No tags yet.</li>}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addTag();
          }}
        >
          <label className="sr-only" htmlFor={`tag-${p.id}`}>
            Add tags, separated by commas
          </label>
          <input id={`tag-${p.id}`} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add tags, separated by commas" maxLength={200} className={`${inputCls} h-8 text-[13px]`} />
          <button type="submit" className={panelBtn} disabled={!tag.trim()}>
            Add
          </button>
        </form>
      </div>

      <label className="flex flex-col gap-2">
        <span className="label-muted text-[11px]">Summary</span>
        <textarea
          key={`${p.id}-${p.updatedAt}`}
          defaultValue={p.description ?? ""}
          maxLength={LIMITS.description}
          rows={2}
          placeholder="One or two lines on what this circuit does."
          className={`${inputCls} h-auto resize-y py-2 text-[13.5px] leading-[1.5]`}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v !== (p.description ?? "")) update({ description: v || undefined });
          }}
        />
      </label>

      <dl className="m-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[#03060c] px-3 py-1">
        <Fact label="Parts">{sum.parts}</Fact>
        <Fact label="Drawn wires">{sum.wires}</Fact>
        <Fact label="Firmware">{p.firmware ? `${sum.firmwareFiles} file${sum.firmwareFiles === 1 ? "" : "s"} · ${BOARD_LABEL[p.firmware.board]}` : "None"}</Fact>
        <Fact label="Digital logic">{p.logic ? "Included" : "None"}</Fact>
        <Fact label="Created">{when(p.createdAt)}</Fact>
        <Fact label="Last changed">{when(p.updatedAt)}</Fact>
        <Fact label="Last opened">{entry.openedAt ? when(entry.openedAt) : "Not opened from here yet"}</Fact>
      </dl>

      <div className="flex flex-col gap-2">
        <span className="label-muted text-[11px]">Saved analysis results</span>
        {results.length ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {results.map((r) => (
              <li key={r.kind} className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-[13px]">
                <span>
                  {ANALYSIS_LABEL[r.kind]} <span className="text-[var(--muted)]">· {when(r.savedAt)}</span>
                </span>
                {r.status === "current" ? (
                  <span className="rounded-[5px] border border-[var(--accent)]/40 px-1.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.08em] text-[var(--accent)]">Current</span>
                ) : (
                  <span title="The circuit changed electrically after this result was saved. Run the analysis again." className="rounded-[5px] border border-[var(--gold)]/45 px-1.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.08em] text-[var(--gold)]">Stale</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] leading-[1.5]">None saved with this project. Results are kept only together with the exact circuit they were computed for, and are marked stale once the circuit changes.</p>
        )}
      </div>
    </div>
  );
}

// ---------- Notes ----------

function Notes({ value, onChange, dirty, onSave, onExport }: { value: string; onChange: (v: string) => void; dirty: boolean; onSave: () => boolean; onExport: () => void }) {
  const id = useId();
  return (
    <div className="flex h-full min-h-[320px] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="label-muted text-[11px]">
          Notes · Markdown
        </label>
        <span className="text-[12px] text-[var(--muted)]" aria-live="polite">
          {dirty ? "Unsaved changes" : "Saved"} · {value.length.toLocaleString()} / {LIMITS.notes.toLocaleString()}
        </span>
      </div>
      <textarea
        id={id}
        value={value}
        maxLength={LIMITS.notes}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onSave()}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            onSave();
          }
        }}
        placeholder={"## Goal\nWhat this circuit should do.\n\n## Measurements\n- VOUT at 9 V in: …\n\n## To do\n- [ ] …"}
        className={`${inputCls} pj-notes h-auto min-h-[300px] flex-1 resize-y py-2.5`}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${primaryBtn} h-8`} onClick={() => onSave()} disabled={!dirty}>
          Save notes
        </button>
        <button type="button" className={panelBtn} onClick={onExport}>
          Export .md
        </button>
        <span className="self-center text-[12px] text-[var(--muted)]">Saved when you leave the field, press ⌘S / Ctrl+S, or close the panel.</span>
      </div>
    </div>
  );
}

// ---------- Versions (snapshots) ----------

type Pending = { kind: "restore" | "delete" | "clear"; snap?: SnapshotInfo } | null;

function Versions({ entry, hub, beforeChange, onOpenProject }: { entry: LibraryEntry; hub: Hub; beforeChange: () => boolean; onOpenProject: (id: string) => void }) {
  const p = entry.project;
  const [rev, setRev] = useState(0);
  const [name, setName] = useState("");
  const [pending, setPending] = useState<Pending>(null);
  const list = useMemo(() => listSnapshots(hubStorage(), p.id), [p.id, rev, p.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => setRev((r) => r + 1);
  const named = list.snapshots.filter((s) => !s.auto).length;

  const save = () => {
    if (!beforeChange()) return;
    const r = hub.run((s) => createSnapshot(s, p.id, name), (v) => `Saved version “${v.name}”.`);
    if (r) setName("");
    refresh();
  };
  const restore = (snap: SnapshotInfo) => {
    if (!beforeChange()) return;
    hub.run((s) => restoreSnapshot(s, p.id, snap.id), () => `Restored “${snap.name}”. The previous state was saved as “${BEFORE_RESTORE}”.`);
    refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[var(--radius-md)] border border-[var(--accent-2)]/35 bg-[rgba(99,102,241,0.07)] px-3.5 py-3 text-[13px] leading-[1.55] text-[var(--fg)]">
        <strong className="font-semibold">Saved versions</strong> are complete copies of this project (circuit, notes, firmware, settings) kept <strong className="font-semibold">in this browser only</strong>; there is no cloud copy. They are not the editor&apos;s undo history, which lasts only while the circuit is open in Build. Export the project file to keep a copy elsewhere.
      </div>

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor={`snap-${p.id}`} className="sr-only">
          Version name
        </label>
        <input id={`snap-${p.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={SNAPSHOT_LIMITS.name} placeholder="Name this version, e.g. “Before adding the filter”" className={`${inputCls} text-[13.5px]`} />
        <button type="submit" className={`${primaryBtn} h-9 shrink-0`} disabled={!!list.problem}>
          Save version
        </button>
      </form>

      {list.problem && (
        <div role="alert" className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[#ff7a85]/40 px-3.5 py-3 text-[13px] text-[var(--fg)]">
          {list.problem}
          <button type="button" className={`${panelBtn} self-start`} onClick={() => setPending({ kind: "clear" })}>
            Delete all saved versions…
          </button>
        </div>
      )}

      <div className="flex items-baseline justify-between">
        <span className="label-muted text-[11px]">History</span>
        <span className="text-[12px] text-[var(--muted)]">
          {list.snapshots.length} of {SNAPSHOT_LIMITS.count} · {named} named
        </span>
      </div>
      {list.snapshots.length === 0 && !list.problem ? (
        <p className="text-[13px]">No saved versions yet. Save one before a risky change; restoring always keeps the state you restore over.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {list.snapshots.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[#03060c] px-3 py-2.5 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-[var(--fg)]">
                  <span className="truncate">{s.name}</span>
                  {s.auto && <span className="shrink-0 rounded-[5px] border border-[var(--border)] px-1.5 font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.08em] text-[var(--muted)]">Automatic</span>}
                  {!s.valid && <span className="shrink-0 rounded-[5px] border border-[#ff7a85]/45 px-1.5 font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.08em] text-[#ffb3b9]">Damaged</span>}
                </span>
                <span className="text-[12px] text-[var(--muted)]">
                  {when(s.createdAt)}
                  {s.valid ? ` · ${s.parts} part${s.parts === 1 ? "" : "s"}${s.projectName && s.projectName !== p.name ? ` · “${s.projectName}”` : ""}` : ` · ${s.reasons[0] ?? "cannot be read"}`}
                </span>
              </div>
              <div className="flex shrink-0 flex-wrap gap-1.5">
                <button type="button" className={panelBtn} disabled={!s.valid} onClick={() => setPending({ kind: "restore", snap: s })} aria-label={`Restore ${s.name}`}>
                  Restore…
                </button>
                <button
                  type="button"
                  className={panelBtn}
                  disabled={!s.valid}
                  aria-label={`Duplicate ${s.name} as a new project`}
                  onClick={() => {
                    const d = hub.run((st) => duplicateFromSnapshot(st, p.id, s.id), (v) => `Created “${v.name}” from this version.`, (v) => ({ label: "Show", run: () => onOpenProject(v.id) }));
                    if (d) refresh();
                  }}
                >
                  As new project
                </button>
                <button type="button" className={panelBtn} onClick={() => setPending({ kind: "delete", snap: s })} aria-label={`Delete ${s.name}`}>
                  Delete…
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {pending?.kind === "restore" && pending.snap && (
        <ConfirmDialog
          title={`Restore “${pending.snap.name}”?`}
          body={
            <>
              <p>The project will be replaced by this saved version from {when(pending.snap.createdAt)}: circuit, name, notes, tags, firmware and settings.</p>
              <p>Its current state is saved first as an automatic “{BEFORE_RESTORE}” version, so you can go back. If anything fails, nothing changes.</p>
            </>
          }
          confirmLabel="Restore version"
          onConfirm={() => restore(pending.snap!)}
          onClose={() => setPending(null)}
        />
      )}
      {pending?.kind === "delete" && pending.snap && (
        <ConfirmDialog
          title={`Delete “${pending.snap.name}”?`}
          body={<p>This saved version is removed from this browser for good. The project itself does not change.</p>}
          confirmLabel="Delete version"
          danger
          onConfirm={() => {
            hub.run((s) => deleteSnapshot(s, p.id, pending.snap!.id), () => `Deleted “${pending.snap!.name}”.`);
            refresh();
          }}
          onClose={() => setPending(null)}
        />
      )}
      {pending?.kind === "clear" && (
        <ConfirmDialog
          title="Delete all saved versions?"
          body={<p>The saved versions of this project could not be read, so they cannot be restored. Deleting them lets you save new versions. The project itself does not change.</p>}
          confirmLabel="Delete all"
          danger
          onConfirm={() => {
            hub.run((s) => clearSnapshots(s, p.id), () => "Saved versions cleared.");
            refresh();
          }}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );
}

// ---------- Bill of materials ----------

function Bom({ entry }: { entry: LibraryEntry }) {
  const p = entry.project;
  const rows = useMemo(() => bomRows(p.circuit), [p.circuit]);
  if (!rows.length) return <p className="text-[13px]">The circuit has no parts yet. Open it in Build to add some.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
        <table className="w-full min-w-[460px] border-collapse text-left text-[12.5px]">
          <caption className="sr-only">Bill of materials for {p.name}</caption>
          <thead>
            <tr className="border-b border-[var(--border)] bg-[#03060c] font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.1em] text-[var(--muted)]">
              <th scope="col" className="px-3 py-2 font-normal">Qty</th>
              <th scope="col" className="px-3 py-2 font-normal">Part</th>
              <th scope="col" className="px-3 py-2 font-normal">Value</th>
              <th scope="col" className="px-3 py-2 font-normal">References</th>
              <th scope="col" className="px-3 py-2 font-normal">Simulation</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-[var(--border)] last:border-b-0">
                <td className="px-3 py-2 font-[family-name:var(--font-mono)] tabular-nums text-[var(--fg)]">{r.qty}</td>
                <td className="px-3 py-2 text-[var(--fg)]">{r.part}</td>
                <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-[var(--gold)]">{r.value}</td>
                <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-[var(--muted)]">{r.refs.join(" ") || "—"}</td>
                <td className="px-3 py-2 text-[var(--muted)]">{r.simulation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className={`${panelBtn} self-start`} onClick={() => download(`${fileSlug(p.name)}-bom.csv`, bomCsv(p.circuit), "text/csv")}>
        Download CSV
      </button>
    </div>
  );
}

// ---------- Exports ----------

function ExportRow({ title, detail, children }: { title: string; detail: ReactNode; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 border-b border-[var(--border)] py-3 last:border-b-0 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13.5px] text-[var(--fg)]">{title}</span>
        <span className="text-[12px] leading-[1.45] text-[var(--muted)]">{detail}</span>
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5">{children}</div>
    </li>
  );
}

function Exports({ entry }: { entry: LibraryEntry }) {
  const p = entry.project;
  const fw = firmwareExports(p);
  const bundle = firmwareBundle(p);
  const cfg = simConfigExport(p);
  const notes = notesMarkdown(p);
  const [reportMsg, setReportMsg] = useState("");
  const openReport = () => {
    // The report solves the circuit now, so it is generated only on request.
    const html = projectReportHtml(p);
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const w = window.open(url, "_blank");
    if (w) {
      w.opener = null;
      setReportMsg("The report opened in a new tab. Use its Print button to print or save it as PDF.");
    } else {
      const f = reportHtmlFile(p);
      download(f.filename, f.content, f.mime);
      setReportMsg("The browser blocked the new tab, so the report was downloaded as an HTML file instead.");
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  return (
    <ul className="m-0 list-none p-0">
      <li className="mb-2 flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--accent-2)]/35 bg-[rgba(99,102,241,0.07)] px-3.5 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13.5px] font-medium text-[var(--fg)]">Engineering report</span>
          <span className="text-[12.5px] leading-[1.5] text-[var(--muted)]">
            Metadata, parts with parameters, netlist, the DC operating point solved now (node voltages, part V/I/P, transistor regions, diagnostics), analysis settings, simulation assumptions and solver tolerances, saved results (stale ones flagged) and a firmware summary.
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={primaryBtn} onClick={openReport}>
            Open printable report
          </button>
          <button
            type="button"
            className={panelBtn}
            onClick={() => {
              const f = reportMarkdownFile(p);
              download(f.filename, f.content, f.mime);
            }}
          >
            Markdown
          </button>
          <button
            type="button"
            className={panelBtn}
            onClick={() => {
              const f = reportHtmlFile(p);
              download(f.filename, f.content, f.mime);
            }}
          >
            HTML file
          </button>
        </div>
        <p className="text-[12px] leading-[1.45] text-[var(--muted)]" aria-live="polite">
          {reportMsg || "SPICE export is validated against NEXUS's own grammar checker only; the report makes no claim of compatibility with other EDA tools."}
        </p>
      </li>
      <ExportRow title="Project file" detail="Everything in one .nexus.json (format v3): circuit, notes, tags, firmware, analysis settings and saved results. Import it here or open it in Build.">
        <button type="button" className={primaryBtn} onClick={() => download(projectFileName(p), exportProjectV3Json(p), "application/json")}>
          Download
        </button>
      </ExportRow>
      <ExportRow title="Schematic" detail="A standalone SVG drawn from the schematic view.">
        <button type="button" className={panelBtn} disabled={!p.circuit.parts.length} onClick={() => download(`${fileSlug(p.name)}-schematic.svg`, schematicToSvg(p.circuit, { title: p.name }), "image/svg+xml")}>
          SVG
        </button>
      </ExportRow>
      <ExportRow title="Bill of materials" detail="CSV with quantities, values and references.">
        <button type="button" className={panelBtn} disabled={!p.circuit.parts.length} onClick={() => download(`${fileSlug(p.name)}-bom.csv`, bomCsv(p.circuit), "text/csv")}>
          CSV
        </button>
      </ExportRow>
      <ExportRow title="Notes" detail={p.notes.trim() ? "Markdown, titled with the project name." : "No notes yet; the file will only hold the title."}>
        <button type="button" className={panelBtn} onClick={() => download(notes.filename, notes.content, notes.mime)}>
          .md
        </button>
      </ExportRow>
      <ExportRow title="Simulation settings" detail={cfg ? `Analysis and instrument configuration as JSON (${[p.analyses?.dc && "DC", p.analyses?.ac && "AC", p.analyses?.tran && "transient", p.analyses?.digital && "digital"].filter(Boolean).join(", ") || "instruments"}), with the circuit's electrical key.` : "No analysis or instrument settings are saved with this project yet."}>
        <button type="button" className={panelBtn} disabled={!cfg} onClick={() => cfg && download(cfg.filename, cfg.content, cfg.mime)}>
          JSON
        </button>
      </ExportRow>
      <ExportRow
        title="Firmware"
        detail={
          p.firmware
            ? `${fw.length} file${fw.length === 1 ? "" : "s"} for ${BOARD_LABEL[p.firmware.board]}. Download them one by one, or all together as one JSON bundle (the browser cannot write a zip here).`
            : "No firmware is saved with this project yet."
        }
      >
        <button type="button" className={panelBtn} disabled={!bundle} onClick={() => bundle && download(bundle.filename, bundle.content, bundle.mime)}>
          Bundle JSON
        </button>
      </ExportRow>
      {fw.map((f, i) => (
        <li key={i} className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-2 pl-3 last:border-b-0">
          <span className="min-w-0 truncate font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)]">{f.filename}</span>
          <button type="button" className={panelBtn} onClick={() => download(f.filename, f.content, f.mime)} aria-label={`Download ${f.filename}`}>
            Download
          </button>
        </li>
      ))}
    </ul>
  );
}
