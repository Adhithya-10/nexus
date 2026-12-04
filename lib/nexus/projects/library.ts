// The Project Hub library: every project (format v3) in this browser, with favourites, recently opened, a 30-day
// Trash, search, filters and sorting. Pure functions over a Storage-like object, so it runs (and is tested) under node.
//
// Storage layout (one key per project, so a damaged or oversized entry never takes the others with it):
//   nexus.projects.index            { v: 1, data: { items: { [id]: { openedAt, deletedAt, mirrored } } } }
//   nexus.projects.p.<id>           the project file itself (nexus.project v3 JSON)
//   nexus.projects.snap.<id>        saved versions (snapshots.ts)
//
// The Build editor keeps its own v2 library (circuit/project.ts LIBRARY, "nexus.build.library"). The Hub mirrors each
// live project into it (so Build's Open… lists it) and, on every load, picks up what Build saved there: new entries are
// migrated to v3; a newer save in Build replaces the circuit and name and keeps the Hub's notes, tags and the rest; an
// entry deleted in Build moves the project to Trash (recoverable). Build's entries are never removed by a migration.
//
// Reading never throws. Entries that fail to parse or validate are reported as problems and left byte-for-byte in
// storage until the user removes them. Writes report storage-full and verify that the browser kept the data.

import { specOf } from "../circuit/parts.ts";
import { AUTOSAVE, LIBRARY, readAutosave, type ProjectV2 } from "../circuit/project.ts";
import { DAMAGED_SUFFIX, encode, type StorageLike } from "../storage.ts";
import {
  LIMITS,
  canonical,
  fromV2,
  newProjectId,
  newProjectV3,
  normaliseTags,
  parseProjectData,
  parseProjectFile,
  toV2,
  validateProjectV3,
  type Category,
  type Difficulty,
  type NewProjectInit,
  type ProjectV3,
} from "./format.ts";

export type ProjectStore = StorageLike & { readonly length?: number; key?(index: number): string | null };

export const KEYS = {
  index: "nexus.projects.index",
  projectPrefix: "nexus.projects.p.",
  snapshotPrefix: "nexus.projects.snap.",
  project: (id: string) => `nexus.projects.p.${encodeURIComponent(id)}`,
  snapshots: (id: string) => `nexus.projects.snap.${encodeURIComponent(id)}`,
} as const;

export const TRASH_DAYS = 30;
const DAY = 86_400_000;

export type Result<T> = { readonly ok: true; readonly value: T; readonly notes: ReadonlyArray<string> } | { readonly ok: false; readonly error: string };
const ok = <T>(value: T, notes: string[] = []): Result<T> => ({ ok: true, value, notes });
const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });

export type LibraryEntry = { readonly project: ProjectV3; readonly openedAt: string | null; readonly deletedAt: string | null };
export type LibraryProblem = {
  readonly id: string;
  readonly key: string;
  /** "library": a Hub project entry; "build-library": an entry (or the whole store) of Build's own library; "index": the Hub's index. */
  readonly source: "library" | "build-library" | "index";
  readonly reasons: ReadonlyArray<string>;
  readonly raw: string | null;
};
export type LibraryView = {
  readonly active: ReadonlyArray<LibraryEntry>;
  readonly trash: ReadonlyArray<LibraryEntry>;
  readonly problems: ReadonlyArray<LibraryProblem>;
  /** Things the load did on the user's behalf (migrations, Build deletions moved to Trash, Trash purges). */
  readonly notices: ReadonlyArray<string>;
  /** Characters this library occupies in storage (projects, snapshots, index). */
  readonly chars: number;
};

type IndexItem = { openedAt: string | null; deletedAt: string | null; mirrored: boolean };
type Index = Record<string, IndexItem>;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isDate = (x: unknown): x is string => typeof x === "string" && Number.isFinite(Date.parse(x));
const time = (x: string | null | undefined) => (x ? Date.parse(x) : NaN);
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

// ---------- Raw storage with honest errors ----------

function storageError(err: unknown): string {
  const e = err as { name?: string; message?: string; code?: number } | null;
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  if (/quota|exceed|full/i.test(text) || e?.code === 22 || e?.code === 1014) return "Browser storage is full. Empty the Trash or delete projects and saved versions you no longer need, then try again.";
  return `The browser refused to save (${(e?.message ?? String(err)) || "storage unavailable"}).`;
}

export function getRaw(s: StorageLike, key: string): string | null {
  try {
    return s.getItem(key);
  } catch {
    return null;
  }
}

/** Writes and reads back. Returns an error message, or null on success. */
export function setRaw(s: StorageLike, key: string, value: string): string | null {
  try {
    s.setItem(key, value);
  } catch (err) {
    return storageError(err);
  }
  try {
    if (s.getItem(key) !== value) return "The browser did not keep the data (storage may be full or blocked).";
  } catch (err) {
    return storageError(err);
  }
  return null;
}

export function removeRaw(s: StorageLike, key: string): void {
  try {
    s.removeItem(key);
  } catch {
    // Nothing more we can do; the entry stays where it was.
  }
}

// ---------- Index ----------

function normaliseItem(x: unknown): IndexItem | null {
  if (!isObj(x)) return null;
  return {
    openedAt: isDate(x.openedAt) ? x.openedAt : null,
    deletedAt: isDate(x.deletedAt) ? x.deletedAt : null,
    mirrored: x.mirrored === true,
  };
}

function enumerateProjectIds(s: ProjectStore): string[] | null {
  if (typeof s.length !== "number" || typeof s.key !== "function") return null;
  const ids: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k && k.startsWith(KEYS.projectPrefix)) {
      try {
        ids.push(decodeURIComponent(k.slice(KEYS.projectPrefix.length)));
      } catch {
        // A key we did not write; ignore it.
      }
    }
  }
  return ids;
}

function readIndex(s: ProjectStore): { index: Index; problem: LibraryProblem | null; rebuilt: boolean } {
  const raw = getRaw(s, KEYS.index);
  if (raw === null) return { index: {}, problem: null, rebuilt: false };
  let reason: string | null = null;
  try {
    const d = JSON.parse(raw) as unknown;
    if (!isObj(d) || d.v !== 1 || !isObj(d.data) || !isObj(d.data.items)) reason = isObj(d) && typeof d.v === "number" && d.v > 1 ? "It was written by a newer NEXUS." : "It has an unexpected shape.";
    else {
      const index: Index = {};
      for (const [id, item] of Object.entries(d.data.items)) {
        const n = normaliseItem(item);
        if (n) index[id] = n;
      }
      return { index, problem: null, rebuilt: false };
    }
  } catch {
    reason = "It is not valid JSON.";
  }
  // Damaged index: keep a copy of it, then rebuild the list from the stored projects themselves.
  setRaw(s, `${KEYS.index}.damaged`, raw);
  const ids = enumerateProjectIds(s) ?? [];
  const index: Index = {};
  for (const id of ids) index[id] = { openedAt: null, deletedAt: null, mirrored: false };
  return {
    index,
    rebuilt: true,
    problem: {
      id: "index",
      key: KEYS.index,
      source: "index",
      reasons: [`The library index was unreadable (${reason}) and was rebuilt from ${ids.length} stored project${ids.length === 1 ? "" : "s"}. Favourites are kept; opened times and Trash dates were reset. A copy of the old index is in ${KEYS.index}.damaged.`],
      raw,
    },
  };
}

function writeIndex(s: StorageLike, index: Index): string | null {
  return setRaw(s, KEYS.index, JSON.stringify({ v: 1, data: { items: index } }));
}

// ---------- Projects ----------

type ReadOutcome = { project: ProjectV3; upgraded: boolean; raw: string } | { project: null; reasons: string[]; raw: string | null };

function readProject(s: StorageLike, id: string, now: Date): ReadOutcome {
  const raw = getRaw(s, KEYS.project(id));
  if (raw === null) return { project: null, reasons: ["The project is missing from storage."], raw: null };
  let d: unknown;
  try {
    d = JSON.parse(raw);
  } catch (err) {
    return { project: null, reasons: [`Not valid JSON: ${(err as Error).message}`], raw };
  }
  const r = parseProjectData(d, now);
  if (!r.ok) return { project: null, reasons: [...r.errors], raw };
  if (r.project.id !== id) return { project: null, reasons: [`The stored project's id ("${r.project.id}") does not match its entry ("${id}").`], raw };
  return { project: r.project, upgraded: r.from !== 3, raw };
}

function putProject(s: StorageLike, p: ProjectV3): string | null {
  const errors = validateProjectV3(p);
  if (errors.length) return `This project can't be saved: ${errors.slice(0, 4).join("; ")}${errors.length > 4 ? "…" : ""}`;
  return setRaw(s, KEYS.project(p.id), JSON.stringify(p));
}

// ---------- Build's v2 library (mirror) ----------

type LegacyDoc = { v: number; data: { projects: Record<string, unknown> } & Record<string, unknown> } & Record<string, unknown>;

function readLegacy(s: StorageLike): { ok: true; doc: LegacyDoc | null } | { ok: false; reason: string; raw: string } {
  const raw = getRaw(s, LIBRARY.key);
  if (raw === null) return { ok: true, doc: null };
  try {
    const d = JSON.parse(raw) as unknown;
    if (!isObj(d) || d.v !== LIBRARY.version || !isObj(d.data) || !isObj(d.data.projects)) return { ok: false, reason: "Build's saved-projects store has an unexpected shape; it was left untouched.", raw };
    return { ok: true, doc: d as LegacyDoc };
  } catch {
    return { ok: false, reason: "Build's saved-projects store is not valid JSON; it was left untouched.", raw };
  }
}

/** Puts (or with null removes) one entry of Build's library, leaving every other entry exactly as stored. */
function writeLegacyEntry(s: StorageLike, id: string, p: ProjectV2 | null): string | null {
  const r = readLegacy(s);
  if (!r.ok) return r.reason;
  const doc: LegacyDoc = r.doc ?? (JSON.parse(encode(LIBRARY, { projects: {} })) as LegacyDoc);
  const projects = { ...doc.data.projects };
  if (p) projects[id] = p;
  else if (id in projects) delete projects[id];
  else return null;
  return setRaw(s, LIBRARY.key, JSON.stringify({ ...doc, data: { ...doc.data, projects } }));
}

// ---------- Commit (write a project and its index entry) ----------

function loadIndexForWrite(s: ProjectStore): Index {
  return readIndex(s).index;
}

function commit(s: ProjectStore, p: ProjectV3, patch: Partial<IndexItem> = {}): Result<ProjectV3> {
  const isNew = getRaw(s, KEYS.project(p.id)) === null;
  const err = putProject(s, p);
  if (err) return fail(err);
  const index = loadIndexForWrite(s);
  const item: IndexItem = { ...(index[p.id] ?? { openedAt: null, deletedAt: null, mirrored: false }), ...patch };
  const notes: string[] = [];
  if (!item.deletedAt) {
    const m = writeLegacyEntry(s, p.id, toV2(p));
    item.mirrored = m === null;
    if (m) notes.push(`Build's Open… list was not updated: ${m}`);
  }
  index[p.id] = item;
  const ie = writeIndex(s, index);
  if (ie) {
    if (isNew) {
      removeRaw(s, KEYS.project(p.id));
      if (item.mirrored) writeLegacyEntry(s, p.id, null);
      return fail(ie);
    }
    notes.push(`The library list was not updated: ${ie}`);
  }
  return ok(p, notes);
}

// ---------- Load (with Build sync and Trash purge) ----------

const EMPTY_VIEW: LibraryView = { active: [], trash: [], problems: [], notices: [], chars: 0 };

export function loadLibrary(s: ProjectStore | undefined, now = new Date()): LibraryView {
  if (!s) return EMPTY_VIEW;
  const notices: string[] = [];
  const problems: LibraryProblem[] = [];
  const ix = readIndex(s);
  const index = ix.index;
  let changed = ix.rebuilt;
  if (ix.problem) problems.push(ix.problem);

  const projects = new Map<string, ProjectV3>();
  const damaged = new Set<string>();
  let chars = (getRaw(s, KEYS.index) ?? "").length;
  for (const id of Object.keys(index)) {
    const r = readProject(s, id, now);
    if (r.project) {
      projects.set(id, r.project);
      chars += r.raw.length + (getRaw(s, KEYS.snapshots(id)) ?? "").length;
      if (r.upgraded && !putProject(s, r.project)) notices.push(`“${r.project.name}” was upgraded to project version 3.`);
    } else if (r.raw === null) {
      delete index[id];
      changed = true;
    } else {
      damaged.add(id);
      chars += r.raw.length;
      problems.push({ id, key: KEYS.project(id), source: "library", reasons: r.reasons, raw: r.raw });
    }
  }

  // Pick up Build's saves, deletions and new projects.
  const legacy = readLegacy(s);
  let added = 0;
  // Build replaced its unreadable store when it next saved; the old copy was kept under <key>.damaged (storage.ts).
  const legacyBackup = getRaw(s, LIBRARY.key + DAMAGED_SUFFIX);
  if (legacyBackup !== null)
    problems.push({ id: "build-library-backup", key: LIBRARY.key + DAMAGED_SUFFIX, source: "build-library", reasons: ["Build's saved-projects store was unreadable and was replaced at the next save in Build. The old copy is kept: download it to keep it."], raw: legacyBackup });
  if (!legacy.ok) problems.push({ id: "build-library", key: LIBRARY.key, source: "build-library", reasons: [legacy.reason], raw: legacy.raw });
  else {
    const seen = new Set<string>();
    for (const [key, val] of Object.entries(legacy.doc?.data.projects ?? {})) {
      const parsed = parseProjectData(val, now);
      if (!parsed.ok || parsed.from !== 2) {
        problems.push({ id: key, key: LIBRARY.key, source: "build-library", reasons: parsed.ok ? ["Not a version 2 entry."] : [...parsed.errors], raw: JSON.stringify(val) ?? null });
        continue;
      }
      const L = val as ProjectV2;
      const id = parsed.project.id;
      seen.add(id);
      if (damaged.has(id)) continue; // never overwrite a damaged entry; the user decides what happens to it
      const P = projects.get(id);
      const item = index[id];
      if (!P) {
        const err = putProject(s, parsed.project);
        if (err) {
          notices.push(`“${parsed.project.name}” from Build's library could not be added: ${err}`);
          continue;
        }
        index[id] = { openedAt: null, deletedAt: null, mirrored: true };
        projects.set(id, parsed.project);
        changed = true;
        added++;
        continue;
      }
      const same = L.name === P.name && sameJson(L.circuit, P.circuit) && (L.description ?? undefined) === (P.description ?? undefined);
      if (same) {
        if (item.deletedAt) writeLegacyEntry(s, id, null);
        else if (!item.mirrored) {
          item.mirrored = true;
          changed = true;
        }
        continue;
      }
      if (!(time(L.updatedAt) < time(P.updatedAt))) {
        // Build saved it more recently: take its circuit and name, keep the Hub's own fields.
        const merged = canonical({ ...P, name: parsed.project.name, circuit: L.circuit, updatedAt: parsed.project.updatedAt, ...(L.description !== undefined ? { description: parsed.project.description } : {}) });
        const err = putProject(s, merged);
        if (err) {
          notices.push(`Build's latest save of “${L.name}” could not be copied into the library: ${err}`);
          continue;
        }
        projects.set(id, merged);
        if (item.deletedAt) {
          item.deletedAt = null;
          notices.push(`“${merged.name}” was saved in Build after it went to Trash, so it is back in the library.`);
        }
        item.mirrored = true;
        changed = true;
      } else if (!item.deletedAt) {
        // The Hub's copy is newer (renamed or restored here): refresh Build's copy.
        item.mirrored = writeLegacyEntry(s, id, toV2(P)) === null;
        changed = true;
      } else writeLegacyEntry(s, id, null);
    }
    for (const [id, item] of Object.entries(index)) {
      const P = projects.get(id);
      if (!P || item.deletedAt || seen.has(id)) continue;
      if (item.mirrored && legacyBackup === null) {
        item.deletedAt = now.toISOString();
        item.mirrored = false;
        notices.push(`“${P.name}” was deleted from Build's Open… list, so it was moved to Trash (kept for ${TRASH_DAYS} days).`);
      } else item.mirrored = writeLegacyEntry(s, id, toV2(P)) === null;
      changed = true;
    }
  }
  if (added) notices.push(`${added} project${added === 1 ? "" : "s"} saved in Build ${added === 1 ? "was" : "were"} added to the library.`);

  // Purge Trash older than TRASH_DAYS.
  let purged = 0;
  for (const [id, item] of Object.entries(index)) {
    if (!item.deletedAt || !projects.has(id)) continue;
    if (now.getTime() - time(item.deletedAt) > TRASH_DAYS * DAY) {
      removeRaw(s, KEYS.project(id));
      removeRaw(s, KEYS.snapshots(id));
      writeLegacyEntry(s, id, null);
      projects.delete(id);
      delete index[id];
      purged++;
      changed = true;
    }
  }
  if (purged) notices.push(`${purged} project${purged === 1 ? "" : "s"} in Trash for more than ${TRASH_DAYS} days ${purged === 1 ? "was" : "were"} removed permanently.`);

  if (changed) {
    const err = writeIndex(s, index);
    if (err) notices.push(`The library list could not be saved: ${err}`);
  }

  const active: LibraryEntry[] = [];
  const trash: LibraryEntry[] = [];
  for (const [id, project] of projects) {
    const item = index[id] ?? { openedAt: null, deletedAt: null, mirrored: false };
    (item.deletedAt ? trash : active).push({ project, openedAt: item.openedAt, deletedAt: item.deletedAt });
  }
  trash.sort((a, b) => time(b.deletedAt) - time(a.deletedAt));
  return { active: sortEntries(active, "updated"), trash, problems, notices, chars };
}

/** One project and its library state (no sync). Null when it is missing or damaged. */
export function getEntry(s: ProjectStore | undefined, id: string, now = new Date()): LibraryEntry | null {
  if (!s) return null;
  const r = readProject(s, id, now);
  if (!r.project) return null;
  const item = readIndex(s).index[id];
  return { project: r.project, openedAt: item?.openedAt ?? null, deletedAt: item?.deletedAt ?? null };
}

const need = (s: ProjectStore | undefined, id: string, now: Date): Result<LibraryEntry> => {
  if (!s) return fail("Browser storage is not available.");
  const e = getEntry(s, id, now);
  return e ? ok(e) : fail("That project is no longer in the library (or its entry is damaged).");
};

// ---------- Mutations ----------

const capName = (n: string) => n.trim().replace(/\s+/g, " ").slice(0, LIMITS.name);

/** Adds a complete project (a new id is assigned when the id is taken). */
export function addProject(s: ProjectStore | undefined, p: ProjectV3, now = new Date()): Result<ProjectV3> {
  if (!s) return fail("Browser storage is not available.");
  let project = canonical(p);
  const notes: string[] = [];
  if (getRaw(s, KEYS.project(project.id)) !== null || readIndex(s).index[project.id]) {
    let id = newProjectId(now);
    while (getRaw(s, KEYS.project(id)) !== null) id = newProjectId(now);
    project = canonical({ ...project, id });
    notes.push("A project with the same id is already in the library, so this one was added as a separate copy.");
  }
  const r = commit(s, project, { openedAt: null, deletedAt: null });
  return r.ok ? ok(r.value, [...notes, ...r.notes]) : r;
}

export function createProject(s: ProjectStore | undefined, init: NewProjectInit = {}, now = new Date()): Result<ProjectV3> {
  return addProject(s, newProjectV3(init, now), now);
}

export type ProjectPatch = Partial<Pick<ProjectV3, "name" | "description" | "category" | "difficulty" | "tags" | "notes" | "favorite" | "circuit" | "logic" | "firmware" | "analyses" | "instruments" | "results">>;

/**
 * Changes fields of a stored project (a key set to undefined removes an optional field). Bumps updatedAt unless only
 * the favourite flag changes. The result is fully validated before anything is written.
 */
export function updateProject(s: ProjectStore | undefined, id: string, patch: ProjectPatch, now = new Date()): Result<ProjectV3> {
  const e = need(s, id, now);
  if (!e.ok) return e;
  const cur = e.value.project;
  const next: Record<string, unknown> = { ...cur };
  for (const [k, v] of Object.entries(patch)) next[k] = v;
  if (typeof patch.name === "string") {
    const n = capName(patch.name);
    if (!n) return fail("A project needs a name.");
    next.name = n;
  }
  if (patch.tags) next.tags = normaliseTags(patch.tags);
  const onlyFavorite = Object.keys(patch).every((k) => k === "favorite");
  if (!onlyFavorite) next.updatedAt = now.toISOString();
  const p = canonical(next as ProjectV3);
  const errors = validateProjectV3(p);
  if (errors.length) return fail(`Not saved: ${errors.slice(0, 4).join("; ")}`);
  return commit(s!, p);
}

/** Saves a whole project object (upsert), stamping updatedAt unless touch is false. */
export function saveProject(s: ProjectStore | undefined, p: ProjectV3, now = new Date(), opts: { touch?: boolean } = {}): Result<ProjectV3> {
  if (!s) return fail("Browser storage is not available.");
  const project = canonical(opts.touch === false ? p : { ...p, updatedAt: now.toISOString() });
  return commit(s, project);
}

export const renameProject = (s: ProjectStore | undefined, id: string, name: string, now = new Date()) => updateProject(s, id, { name }, now);
export const setFavorite = (s: ProjectStore | undefined, id: string, favorite: boolean, now = new Date()) => updateProject(s, id, { favorite }, now);

/** A copy named "<name> copy" with a new id; saved versions stay with the original. */
export function duplicateProject(s: ProjectStore | undefined, id: string, now = new Date()): Result<ProjectV3> {
  const e = need(s, id, now);
  if (!e.ok) return e;
  const src = e.value.project;
  const t = now.toISOString();
  const copy = canonical({ ...src, id: newProjectId(now), name: `${src.name} copy`.slice(0, LIMITS.name), createdAt: t, updatedAt: t, favorite: false });
  return addProject(s, copy, now);
}

/** Moves a project to Trash (restorable for TRASH_DAYS days). Its saved versions are kept with it. */
export function trashProject(s: ProjectStore | undefined, id: string, now = new Date()): Result<LibraryEntry> {
  const e = need(s, id, now);
  if (!e.ok) return e;
  const index = loadIndexForWrite(s!);
  const prev = index[id] ?? { openedAt: null, deletedAt: null, mirrored: false };
  index[id] = { ...prev, deletedAt: now.toISOString(), mirrored: false };
  const err = writeIndex(s!, index);
  if (err) return fail(err);
  const notes: string[] = [];
  const le = writeLegacyEntry(s!, id, null);
  if (le) notes.push(`It may still be listed in Build's Open…: ${le}`);
  return ok({ project: e.value.project, openedAt: prev.openedAt, deletedAt: now.toISOString() }, notes);
}

export function restoreProject(s: ProjectStore | undefined, id: string, now = new Date()): Result<ProjectV3> {
  const e = need(s, id, now);
  if (!e.ok) return e;
  return commit(s!, e.value.project, { deletedAt: null });
}

/** Removes a project, its saved versions and Build's copy for good. */
export function deleteForever(s: ProjectStore | undefined, id: string): Result<null> {
  if (!s) return fail("Browser storage is not available.");
  const index = loadIndexForWrite(s);
  delete index[id];
  const err = writeIndex(s, index);
  if (err) return fail(err);
  removeRaw(s, KEYS.project(id));
  removeRaw(s, KEYS.snapshots(id));
  writeLegacyEntry(s, id, null);
  return ok(null);
}

export function emptyTrash(s: ProjectStore | undefined, now = new Date()): Result<number> {
  const v = loadLibrary(s, now);
  let n = 0;
  for (const e of v.trash) if (deleteForever(s, e.project.id).ok) n++;
  return ok(n);
}

/** Removes a damaged entry (after the user has had the chance to download it). */
export function removeDamaged(s: ProjectStore | undefined, id: string): Result<null> {
  if (id === "build-library-backup") {
    if (!s) return fail("Browser storage is not available.");
    removeRaw(s, LIBRARY.key + DAMAGED_SUFFIX);
    return ok(null);
  }
  return deleteForever(s, id);
}

/** Records that the user opened the project (the only source of "recent"). */
export function markOpened(s: ProjectStore | undefined, id: string, now = new Date()): Result<null> {
  if (!s) return fail("Browser storage is not available.");
  const index = loadIndexForWrite(s);
  if (!index[id]) return fail("That project is not in the library.");
  index[id] = { ...index[id], openedAt: now.toISOString() };
  const err = writeIndex(s, index);
  return err ? fail(err) : ok(null);
}

export type ImportResult = { readonly ok: true; readonly project: ProjectV3; readonly notes: ReadonlyArray<string> } | { readonly ok: false; readonly errors: ReadonlyArray<string> };

/** Validates (migrating v1/v2) and adds a project file. Nothing is written unless the whole file is valid. */
export function importProject(s: ProjectStore | undefined, text: string, now = new Date()): ImportResult {
  const r = parseProjectFile(text, now);
  if (!r.ok) return r;
  const a = addProject(s, r.project, now);
  if (!a.ok) return { ok: false, errors: [a.error] };
  return { ok: true, project: a.value, notes: [...r.notes, ...a.notes] };
}

/**
 * Hands a project to the Build editor: Build restores its recovery copy on load, so the project is written there,
 * marked saved. Unsaved work already in Build's recovery copy is first kept as a new "(recovered)" project.
 * Then open /build?project=<id>.
 */
export function openInBuild(s: ProjectStore | undefined, id: string, now = new Date()): Result<{ project: ProjectV2; recovered: ProjectV3 | null }> {
  const e = need(s, id, now);
  if (!e.ok) return e;
  if (e.value.deletedAt) return fail("Restore the project from Trash before opening it.");
  const target = e.value.project;
  const auto = readAutosave(s);
  let recovered: ProjectV3 | null = null;
  if (auto && !auto.clean) {
    const a = auto.project;
    const nonEmpty = a.circuit.parts.length > 0 || a.circuit.links.length > 0;
    const own = getEntry(s, a.id, now)?.project;
    const unchanged = own !== undefined && own.name === a.name && sameJson(own.circuit, a.circuit);
    if (nonEmpty && !unchanged) {
      const t = now.toISOString();
      const base = fromV2(a, now).project;
      const r = addProject(s, canonical({ ...base, id: newProjectId(now), name: `${base.name} (recovered)`.slice(0, LIMITS.name), createdAt: t, updatedAt: t }), now);
      if (!r.ok) return fail(`Build has unsaved work that could not be kept (${r.error}). Nothing was changed; open Build and save it first.`);
      recovered = r.value;
    }
  }
  const v2 = toV2(target);
  writeLegacyEntry(s!, id, v2);
  const handoff = encode(AUTOSAVE, { project: v2, savedAt: now.toISOString(), clean: true });
  const err = setRaw(s!, AUTOSAVE.key, handoff);
  if (err) return fail(`Could not hand the project to Build: ${err}`);
  markOpened(s, id, now);
  return ok({ project: v2, recovered }, recovered ? [`Your unsaved work in Build was kept as “${recovered.name}”.`] : []);
}

// ---------- Search, filter, sort (pure) ----------

export type SortKey = "updated" | "created" | "name" | "opened";
export type LibraryQuery = {
  readonly text?: string;
  readonly category?: Category | null;
  readonly difficulty?: Difficulty | null;
  readonly favoritesOnly?: boolean;
  readonly sort?: SortKey;
};

const HAY = new WeakMap<ProjectV3, string>();

/** Everything a search looks at: name, description, tags, notes, category, difficulty, part refs, kinds and names, firmware. */
export function haystack(p: ProjectV3): string {
  let h = HAY.get(p);
  if (h !== undefined) return h;
  const parts = p.circuit.parts.flatMap((x) => [x.ref, x.kind, specOf(x.kind)?.name ?? ""]);
  h = [p.name, p.description ?? "", ...p.tags, p.notes, p.category, p.difficulty, ...parts, p.firmware?.board ?? "", ...(p.firmware?.files.map((f) => f.path) ?? [])].join("\n").toLowerCase();
  HAY.set(p, h);
  return h;
}

/** Every whitespace-separated term must appear somewhere (case-insensitive). */
export function matchesText(p: ProjectV3, text: string): boolean {
  const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const h = haystack(p);
  return terms.every((t) => h.includes(t));
}

const byName = (a: LibraryEntry, b: LibraryEntry) => a.project.name.localeCompare(b.project.name, "en", { numeric: true, sensitivity: "base" }) || (a.project.id < b.project.id ? -1 : a.project.id > b.project.id ? 1 : 0);

export function sortEntries(list: ReadonlyArray<LibraryEntry>, sort: SortKey): LibraryEntry[] {
  const desc = (f: (e: LibraryEntry) => number) => (a: LibraryEntry, b: LibraryEntry) => {
    const x = f(a);
    const y = f(b);
    const nx = Number.isNaN(x);
    const ny = Number.isNaN(y);
    if (nx !== ny) return nx ? 1 : -1;
    return (nx ? 0 : y - x) || byName(a, b);
  };
  const cmp =
    sort === "name" ? byName
    : sort === "created" ? desc((e) => time(e.project.createdAt))
    : sort === "opened" ? desc((e) => time(e.openedAt))
    : desc((e) => time(e.project.updatedAt));
  return [...list].sort(cmp);
}

export function queryLibrary(list: ReadonlyArray<LibraryEntry>, q: LibraryQuery): LibraryEntry[] {
  const filtered = list.filter(
    (e) =>
      (!q.category || e.project.category === q.category) &&
      (!q.difficulty || e.project.difficulty === q.difficulty) &&
      (!q.favoritesOnly || e.project.favorite) &&
      matchesText(e.project, q.text ?? ""),
  );
  return sortEntries(filtered, q.sort ?? "updated");
}

/** Projects the user has actually opened, most recent first. */
export function recentEntries(list: ReadonlyArray<LibraryEntry>, limit = 5): LibraryEntry[] {
  return sortEntries(list.filter((e) => e.openedAt !== null), "opened").slice(0, limit);
}

/** Whole days left before a trashed project is removed for good. */
export function trashDaysLeft(e: Pick<LibraryEntry, "deletedAt">, now = new Date()): number {
  if (!e.deletedAt) return TRASH_DAYS;
  return Math.max(0, Math.ceil((time(e.deletedAt) + TRASH_DAYS * DAY - now.getTime()) / DAY));
}
