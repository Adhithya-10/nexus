"use client";

// /projects — the Project Hub: every project saved in this browser (format v3, lib/nexus/projects), with real schematic
// thumbnails, search, filters, sorting, favourites, recently opened, a 30-day Trash, import/export, notes, saved
// versions and a parts list per project; plus the reference builds that used to be this page.
// Nothing here is invented: counts, dates and "recent" come only from what is stored.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import AppShell, { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { WorkspaceBody, WorkspaceHeader } from "@/components/originkit/ui/shell/controls";
import { useStore, useTrackRecent } from "@/components/originkit/ui/shell/store";
import { download, panelBtn, primaryBtn, tbBtn } from "@/components/originkit/ui/build/editor/ui";
import { CATEGORIES, CATEGORY_LABEL, DIFFICULTIES, DIFFICULTY_LABEL, exportProjectV3Json, projectFileName, type Category, type Difficulty, type NewProjectInit, type ProjectV3 } from "@/lib/nexus/projects/format";
import { projectFromTemplate, type TemplateLink } from "@/lib/nexus/projects/templates";
import {
  TRASH_DAYS,
  addProject,
  createProject,
  deleteForever,
  duplicateProject,
  emptyTrash,
  importProject,
  openInBuild,
  queryLibrary,
  recentEntries,
  removeDamaged,
  renameProject,
  restoreProject,
  setFavorite,
  trashDaysLeft,
  trashProject,
  type LibraryEntry,
  type LibraryProblem,
  type SortKey,
} from "@/lib/nexus/projects/library";
import { recoverFromSnapshots } from "@/lib/nexus/projects/snapshots";
import type { StoreSpec } from "@/lib/nexus/storage";
import { ConfirmDialog, Modal, Select, Toasts, chipCls, inputCls, when } from "@/components/originkit/ui/projects-app/primitives";
import { ProjectCard, Thumbnail, type CardActions } from "@/components/originkit/ui/projects-app/project-card";
import ProjectDetail from "@/components/originkit/ui/projects-app/project-detail";
import NewProjectDialog from "@/components/originkit/ui/projects-app/new-project";
import ReferenceBuilds from "@/components/originkit/ui/projects-app/reference-builds";
import { hubStorage, useHub } from "@/components/originkit/ui/projects-app/use-hub";
import "@/components/originkit/ui/projects-app/projects.css";

type View = "library" | "trash" | "reference";
type HubPrefs = { readonly sort: SortKey; readonly layout: "grid" | "list" };
const HUB_PREFS: StoreSpec<HubPrefs> = {
  key: "nexus.projects.prefs",
  version: 1,
  fallback: { sort: "updated", layout: "grid" },
  validate: (d) => {
    const o = (typeof d === "object" && d !== null ? d : {}) as Record<string, unknown>;
    return {
      sort: o.sort === "created" || o.sort === "name" || o.sort === "opened" ? o.sort : "updated",
      layout: o.layout === "list" ? "list" : "grid",
    };
  },
};
const SORTS: ReadonlyArray<{ v: SortKey; label: string }> = [
  { v: "updated", label: "Last changed" },
  { v: "opened", label: "Last opened" },
  { v: "created", label: "Newest" },
  { v: "name", label: "Name A–Z" },
];

type Confirm =
  | { kind: "trash"; entry: LibraryEntry }
  | { kind: "forever"; entry: LibraryEntry }
  | { kind: "empty"; count: number }
  | { kind: "damaged"; problem: LibraryProblem }
  | null;

export default function AppProjects() {
  useTrackRecent({ kind: "page", id: "projects", title: "Project Hub", href: "/projects" });
  const router = useRouter();
  const hub = useHub();
  const [prefs, setPrefs] = useStore(HUB_PREFS);
  const [view, setView] = useState<View>("library");
  const [text, setText] = useState("");
  const [category, setCategory] = useState<Category | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [favs, setFavs] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [creating, setCreating] = useState(false);
  const [importErrors, setImportErrors] = useState<{ file: string; errors: ReadonlyArray<string> } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const lib = hub.view;
  const active = useMemo(() => lib?.active ?? [], [lib]);
  const trash = lib?.trash ?? [];
  const shown = useMemo(() => queryLibrary(active, { text, category, difficulty, favoritesOnly: favs, sort: prefs.sort }), [active, text, category, difficulty, favs, prefs.sort]);
  const recent = useMemo(() => recentEntries(active, 6), [active]);
  const detail = detailId ? (active.find((e) => e.project.id === detailId) ?? null) : null;
  const filtered = !!(text.trim() || category || difficulty || favs);

  // /projects?project=<id> opens that project's details.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("project");
    if (id) setDetailId(id);
  }, []);

  const name = useCallback((id: string) => active.find((e) => e.project.id === id)?.project.name ?? trash.find((e) => e.project.id === id)?.project.name ?? "the project", [active, trash]);

  const goBuild = useCallback(
    (id: string) => {
      const r = hub.run((s) => openInBuild(s, id), () => null);
      if (r) router.push(`/build?project=${encodeURIComponent(id)}`);
    },
    [hub, router],
  );

  const actions: CardActions = useMemo(
    () => ({
      details: (id) => setDetailId(id),
      openInBuild: goBuild,
      favorite: (id, on) => void hub.run((s) => setFavorite(s, id, on), () => null),
      rename: (id, n) => void hub.run((s) => renameProject(s, id, n), (p) => `Renamed to “${p.name}”.`),
      duplicate: (id) => void hub.run((s) => duplicateProject(s, id), (p) => `Created “${p.name}”.`, (p) => ({ label: "Show", run: () => setDetailId(p.id) })),
      exportFile: (id) => {
        const e = active.find((x) => x.project.id === id);
        if (e) download(projectFileName(e.project), exportProjectV3Json(e.project), "application/json");
      },
      trash: (id) => {
        const e = active.find((x) => x.project.id === id);
        if (e) setConfirm({ kind: "trash", entry: e });
      },
    }),
    [hub, goBuild, active],
  );

  const create = (init: NewProjectInit, open: boolean) => {
    const p = hub.run((s) => createProject(s, init), (v) => (open ? null : `Created “${v.name}”.`), (v) => ({ label: "Show", run: () => setDetailId(v.id) }));
    if (p && open) goBuild(p.id);
  };

  const createFromTemplate = (templateId: string, projectName: string): ProjectV3 | null =>
    hub.run(
      (s) => {
        const p = projectFromTemplate(templateId, new Date(), { name: projectName });
        return p ? addProject(s, p) : { ok: false as const, error: "That template is not available." };
      },
      () => null,
    );

  const openLink = (link: TemplateLink, p: ProjectV3) => {
    if (link.kind === "build") return goBuild(p.id);
    router.push(link.href);
  };

  const onImport = async (file: File) => {
    let textIn: string;
    try {
      if (file.size > 8_000_000) throw new Error("The file is larger than 8 MB, which is more than a NEXUS project can be.");
      textIn = await file.text();
    } catch (err) {
      setImportErrors({ file: file.name, errors: [(err as Error).message] });
      return;
    }
    const r = importProject(hubStorage(), textIn);
    hub.reload();
    if (!r.ok) return setImportErrors({ file: file.name, errors: r.errors });
    hub.notify(`Imported “${r.project.name}”.`, "info", { label: "Show", run: () => setDetailId(r.project.id) });
    for (const n of r.notes) hub.notify(n, "warn");
  };

  const clearFilters = () => {
    setText("");
    setCategory(null);
    setDifficulty(null);
    setFavs(false);
  };

  const crumb = view === "trash" ? "Trash" : view === "reference" ? "Reference builds" : detail ? detail.project.name : "Library";

  return (
    <AppShell
      section="projects"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Projects", href: "/projects" }, { label: crumb }]}
      sidebarTitle="Recently opened"
      sidebar={
        recent.length ? (
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {recent.map((e) => (
              <li key={e.project.id}>
                <button
                  type="button"
                  onClick={() => {
                    setView("library");
                    setDetailId(e.project.id);
                  }}
                  className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-[var(--radius-sm)] border-0 bg-transparent px-[var(--space-3)] py-1.5 text-left text-[13px] text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"
                >
                  <span className="w-full truncate">{e.project.name}</span>
                  <span className="font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]">{when(e.openedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-[var(--space-3)] text-[12.5px] leading-[1.5] text-[var(--muted)]">Projects you open in Build from here are listed here.</p>
        )
      }
    >
      <WorkspaceBody wide>
        <WorkspaceHeader
          eyebrow="Project Hub"
          title="Your circuits, notes and saved versions."
          lead="Everything here is stored in this browser only: there is no account and no cloud copy. Export a project file to back it up or move it to another machine."
          actions={
            <>
              <button type="button" className={`${primaryBtn} h-10 px-4 text-[13.5px]`} onClick={() => setCreating(true)}>
                New project
              </button>
              <button type="button" className={`${panelBtn} h-10 px-4 text-[13.5px]`} onClick={() => fileRef.current?.click()}>
                Import…
              </button>
              <input
                ref={fileRef}
                type="file"
                aria-label="Project file to import"
                accept=".json,.nexus.json,application/json"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void onImport(f);
                }}
              />
            </>
          }
        />

        <div className="-mt-[var(--space-3)] flex flex-col gap-[var(--space-5)]">
        <div role="tablist" aria-label="Project Hub views" className="flex gap-1 overflow-x-auto border-b border-[var(--border)]">
          {(
            [
              ["library", `Library${lib ? ` · ${active.length}` : ""}`],
              ["trash", `Trash${trash.length ? ` · ${trash.length}` : ""}`],
              ["reference", "Reference builds"],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`relative h-10 shrink-0 cursor-pointer bg-transparent px-3 text-[13.5px] transition-colors ${view === v ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}>
              {label}
              {view === v && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-px bg-[var(--accent)]" />}
            </button>
          ))}
        </div>

        {!hub.available && (
          <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--gold)]/40 bg-[var(--gold-soft)] px-4 py-3 text-[14px] text-[var(--fg)]">
            This browser is blocking local storage (private mode or a site setting), so projects cannot be saved here. You can still export and import files.
          </div>
        )}

        {hub.notices.length > 0 && (
          <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--accent-2)]/35 bg-[rgba(99,102,241,0.07)] px-4 py-3 text-[13.5px] text-[var(--fg)]">
            <ul className="m-0 flex flex-1 list-none flex-col gap-1 p-0">
              {hub.notices.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <button type="button" className={`${tbBtn} shrink-0`} onClick={hub.clearNotices}>
              Dismiss
            </button>
          </div>
        )}

        {lib && lib.problems.length > 0 && view !== "reference" && <Problems problems={lib.problems} onRemove={(p) => setConfirm({ kind: "damaged", problem: p })} onRecover={(p) => void hub.run((s) => recoverFromSnapshots(s, p.id), (v) => `Recovered “${v.name}”.`)} />}

        {view === "library" && (
          <section aria-label="Library" className="flex flex-col gap-[var(--space-4)]">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative min-w-[200px] flex-1">
                  <span className="sr-only">Search projects</span>
                  <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search names, tags, notes, parts (R1, led, 74hc00)…" className={`${inputCls} h-10`} />
                </label>
                <Select<SortKey> label="Sort" value={prefs.sort} options={SORTS} onChange={(sort) => setPrefs((p) => ({ ...p, sort }))} />
                <div className="flex rounded-[var(--radius-sm)] border border-[var(--border)] p-0.5" role="group" aria-label="Layout">
                  {(["grid", "list"] as const).map((l) => (
                    <button key={l} type="button" aria-pressed={prefs.layout === l} onClick={() => setPrefs((p) => ({ ...p, layout: l }))} className={`${tbBtn} h-8 px-2.5`}>
                      {l === "grid" ? "Grid" : "List"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="-mx-[var(--space-4)] flex items-center gap-1.5 overflow-x-auto px-[var(--space-4)] pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" role="group" aria-label="Filters">
                <button type="button" aria-pressed={favs} onClick={() => setFavs((v) => !v)} className={chipCls(favs)}>
                  <svg width={13} height={13} viewBox="0 0 20 20" aria-hidden="true" fill={favs ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" className={favs ? "text-[var(--gold)]" : ""}>
                    <path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" />
                  </svg>
                  Favourites
                </button>
                <span aria-hidden="true" className="mx-1 h-5 w-px bg-[var(--border)]" />
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory((x) => (x === c ? null : c))} className={chipCls(category === c)}>
                    {CATEGORY_LABEL[c]}
                  </button>
                ))}
                <span aria-hidden="true" className="mx-1 h-5 w-px bg-[var(--border)]" />
                {DIFFICULTIES.map((d) => (
                  <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty((x) => (x === d ? null : d))} className={chipCls(difficulty === d)}>
                    {DIFFICULTY_LABEL[d]}
                  </button>
                ))}
                {filtered && (
                  <button type="button" onClick={clearFilters} className={`${tbBtn} ml-1`}>
                    Clear filters
                  </button>
                )}
              </div>
              <p className="text-[12.5px] text-[var(--muted)]" aria-live="polite">
                {lib ? (filtered ? `${shown.length} of ${active.length} project${active.length === 1 ? "" : "s"}` : `${active.length} project${active.length === 1 ? "" : "s"}`) : "Loading your projects…"}
              </p>
            </div>

            {lib && active.length === 0 ? (
              <div className="instrument flex flex-col items-start gap-3 px-6 py-8">
                <h2 className="text-[20px] leading-[1.2]">No projects yet</h2>
                <p className="max-w-[60ch] text-[14.5px] leading-[1.6]">Start from an engineering template (LED, divider, bridge, transistor switch, RC, filters, resonance, a full adder, Arduino blink), a blank circuit or one of Build&apos;s worked examples, or import a .nexus.json file. Circuits you save in Build appear here too.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`${primaryBtn} h-9`} onClick={() => setCreating(true)}>
                    New project
                  </button>
                  <button type="button" className={`${panelBtn} h-9`} onClick={() => fileRef.current?.click()}>
                    Import a file
                  </button>
                </div>
              </div>
            ) : lib && shown.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-5 py-6">
                <p className="text-[14.5px] text-[var(--fg)]">No projects match these filters.</p>
                <button type="button" className={panelBtn} onClick={clearFilters}>
                  Clear filters
                </button>
              </div>
            ) : (
              <ul className={`m-0 list-none p-0 ${prefs.layout === "grid" ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-[var(--space-4)]" : "flex flex-col gap-2"}`} aria-label="Projects">
                {shown.map((e) => (
                  <ProjectCard key={e.project.id} entry={e} actions={actions} layout={prefs.layout} />
                ))}
              </ul>
            )}
          </section>
        )}

        {view === "trash" && (
          <section aria-label="Trash" className="flex flex-col gap-[var(--space-4)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-[70ch] text-[14px] leading-[1.6]">Projects in Trash keep their saved versions and are removed for good {TRASH_DAYS} days after they were moved here. Restore one to use it again.</p>
              {trash.length > 0 && (
                <button type="button" className={panelBtn} onClick={() => setConfirm({ kind: "empty", count: trash.length })}>
                  Empty Trash…
                </button>
              )}
            </div>
            {trash.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-5 py-6 text-[14px]">Trash is empty.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {trash.map((e) => (
                  <li key={e.project.id} className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2 pr-3">
                    <Thumbnail entry={e} className="h-[52px] w-[84px] shrink-0 rounded-[var(--radius-sm)] border border-[var(--border)] opacity-70" />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[14px] text-[var(--fg)]">{e.project.name}</span>
                      <span className="text-[12px] text-[var(--muted)]">
                        Moved to Trash {when(e.deletedAt)} · removed in {trashDaysLeft(e)} day{trashDaysLeft(e) === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" className={panelBtn} onClick={() => hub.run((s) => restoreProject(s, e.project.id), (p) => `Restored “${p.name}”.`)}>
                        Restore
                      </button>
                      <button type="button" className={panelBtn} onClick={() => setConfirm({ kind: "forever", entry: e })}>
                        Delete forever…
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {view === "reference" && <ReferenceBuilds />}
        </div>

        <Inspector>
          <InspectorSection title="Library">
            <PropRow label="Projects" value={lib ? active.length : "—"} />
            <PropRow label="Favourites" value={lib ? active.filter((e) => e.project.favorite).length : "—"} />
            <PropRow label="In Trash" value={lib ? trash.length : "—"} />
            <PropRow label="Storage used" value={lib ? (lib.chars * 2 < 1024 ? "< 1 kB" : `${Math.round((lib.chars * 2) / 1024)} kB`) : "—"} />
          </InspectorSection>
          <InspectorSection title="Where projects live">
            <p className="text-[13px] leading-[1.55]">In this browser&apos;s local storage, one entry per project. Clearing site data removes them. Export project files to keep copies elsewhere.</p>
          </InspectorSection>
          <InspectorSection title="Versions and undo">
            <p className="text-[13px] leading-[1.55]">
              <span className="text-[var(--fg)]">Undo</span> lives in the Build editor and lasts for one editing session. <span className="text-[var(--fg)]">Saved versions</span> are named copies of a whole project you can restore later, stored here in this browser.
            </p>
          </InspectorSection>
        </Inspector>
      </WorkspaceBody>

      {detail && (
        <ProjectDetail
          key={detail.project.id}
          entry={detail}
          hub={hub}
          onClose={() => setDetailId(null)}
          actions={{
            ...actions,
            trash: (id) => {
              const e = active.find((x) => x.project.id === id);
              if (e) setConfirm({ kind: "trash", entry: e });
            },
          }}
        />
      )}

      {creating && <NewProjectDialog onCreate={create} onCreateFromTemplate={createFromTemplate} onOpenLink={openLink} onShow={(id) => setDetailId(id)} onClose={() => setCreating(false)} />}

      {importErrors && (
        <Modal
          title="This file can't be imported"
          onClose={() => setImportErrors(null)}
          footer={
            <button type="button" className={`${primaryBtn} h-9`} onClick={() => setImportErrors(null)}>
              OK
            </button>
          }
        >
          <p className="mb-3 text-[14px]">
            Nothing was added. <span className="break-all font-[family-name:var(--font-mono)] text-[13px] text-[var(--fg)]">{importErrors.file}</span>:
          </p>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-[1.5] text-[var(--fg)]">
            {importErrors.errors.slice(0, 12).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          {importErrors.errors.length > 12 && <p className="mt-2 text-[13px]">…and {importErrors.errors.length - 12} more.</p>}
        </Modal>
      )}

      {confirm?.kind === "trash" && (
        <ConfirmDialog
          title={`Move “${confirm.entry.project.name}” to Trash?`}
          body={<p>It leaves the library and Build&apos;s Open… list. You can restore it from Trash for {TRASH_DAYS} days; its saved versions are kept with it.</p>}
          confirmLabel="Move to Trash"
          danger
          onConfirm={() => {
            const id = confirm.entry.project.id;
            if (detailId === id) setDetailId(null);
            hub.run(
              (s) => trashProject(s, id),
              () => `Moved “${confirm.entry.project.name}” to Trash.`,
              () => ({ label: "Undo", run: () => void hub.run((s) => restoreProject(s, id), (p) => `Restored “${p.name}”.`) }),
            );
          }}
          onClose={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === "forever" && (
        <ConfirmDialog
          title={`Delete “${confirm.entry.project.name}” for good?`}
          body={<p>The project and all of its saved versions are removed from this browser. This cannot be undone. Export the project file first if you might need it.</p>}
          confirmLabel="Delete forever"
          danger
          onConfirm={() => hub.run((s) => deleteForever(s, confirm.entry.project.id), () => `Deleted “${confirm.entry.project.name}”.`)}
          onClose={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === "empty" && (
        <ConfirmDialog
          title="Empty Trash?"
          body={<p>{confirm.count} project{confirm.count === 1 ? "" : "s"} and their saved versions will be removed from this browser. This cannot be undone.</p>}
          confirmLabel="Empty Trash"
          danger
          onConfirm={() => hub.run((s) => emptyTrash(s), (n) => `Removed ${n} project${n === 1 ? "" : "s"}.`)}
          onClose={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === "damaged" && (
        <ConfirmDialog
          title="Remove the damaged entry?"
          body={<p>The unreadable data and any saved versions of it are removed from this browser. Download the raw copy first if you want to try repairing it by hand.</p>}
          confirmLabel="Remove"
          danger
          onConfirm={() => hub.run((s) => removeDamaged(s, confirm.problem.id), () => "Removed the damaged entry.")}
          onClose={() => setConfirm(null)}
        />
      )}

      <Toasts toasts={hub.toasts} onDismiss={hub.dismiss} />
    </AppShell>
  );
}

function Problems({ problems, onRemove, onRecover }: { problems: ReadonlyArray<LibraryProblem>; onRemove: (p: LibraryProblem) => void; onRecover: (p: LibraryProblem) => void }) {
  return (
    <section aria-label="Storage problems" className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[#ff7a85]/35 bg-[rgba(255,122,133,0.05)] px-4 py-3">
      <h2 className="text-[15px] leading-[1.3]">
        {problems.length} stored item{problems.length === 1 ? "" : "s"} could not be read
      </h2>
      <p className="text-[13px] leading-[1.5]">They are left exactly as stored and do not affect your other projects.</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {problems.map((p) => (
          <li key={`${p.source}:${p.id}`} className="flex flex-col gap-1.5 border-t border-[var(--border)] pt-2 sm:flex-row sm:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)]">
                {p.source === "build-library" ? `Build library · ${p.id}` : p.source === "index" ? "Library index" : p.id}
              </span>
              <span className="text-[12.5px] leading-[1.45] text-[var(--muted)]">
                {p.reasons.slice(0, 2).join(" ")}
                {p.reasons.length > 2 ? ` (+${p.reasons.length - 2} more)` : ""}
              </span>
            </div>
            <div className="flex shrink-0 flex-wrap gap-1.5">
              {p.raw !== null && (
                <button type="button" className={panelBtn} onClick={() => download(`damaged-${p.id.replace(/[^\w-]+/g, "_")}.json`, p.raw!, "application/json")}>
                  Download raw copy
                </button>
              )}
              {p.id === "build-library-backup" && (
                <button type="button" className={panelBtn} onClick={() => onRemove(p)}>
                  Delete the old copy…
                </button>
              )}
              {p.source === "library" && (
                <>
                  <button type="button" className={panelBtn} onClick={() => onRecover(p)}>
                    Recover from a saved version
                  </button>
                  <button type="button" className={panelBtn} onClick={() => onRemove(p)}>
                    Remove…
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
