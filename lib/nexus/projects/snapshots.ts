// Saved versions ("snapshots") of a project: named, timestamped copies of the whole v3 project, stored in this browser
// only, separately from the project (nexus.projects.snap.<id>). Not the editor's undo history, which lives only for
// one editing session.
//
// Restore is careful: the snapshot is validated first; the current state is saved as an automatic "Before restore"
// snapshot; only then is the project replaced. If any step fails the project and its snapshot list are left exactly
// as they were and the reason is returned.
//
// Caps: SNAPSHOT_LIMITS.count per project and a size guard per snapshot and per project. Automatic snapshots are
// evicted oldest first to make room; named ones are never dropped silently.

import { canonical, parseProjectData, newProjectId, projectSummary, LIMITS, type ProjectV3 } from "./format.ts";
import { KEYS, addProject, getEntry, getRaw, removeRaw, saveProject, setRaw, type ProjectStore, type Result } from "./library.ts";

export const SNAPSHOT_LIMITS = { count: 50, chars: 400_000, totalChars: 3_000_000, name: 120 } as const;
export const BEFORE_RESTORE = "Before restore";

type Stored = { id: string; name: string; createdAt: string; auto: boolean; project: unknown };

export type SnapshotInfo = {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  /** Made by NEXUS (e.g. "Before restore") rather than by the user. */
  readonly auto: boolean;
  readonly chars: number;
  /** False when the stored copy no longer validates (it cannot be restored or duplicated). */
  readonly valid: boolean;
  readonly reasons: ReadonlyArray<string>;
  readonly projectName: string | null;
  /** Components (grounds and net labels not counted), as on the library cards. */
  readonly parts: number | null;
};

const ok = <T>(value: T, notes: string[] = []): Result<T> => ({ ok: true, value, notes });
const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isDate = (x: unknown): x is string => typeof x === "string" && Number.isFinite(Date.parse(x));

type ReadList = { ok: true; list: Stored[] } | { ok: false; reason: string };

function readList(s: ProjectStore, projectId: string): ReadList {
  const raw = getRaw(s, KEYS.snapshots(projectId));
  if (raw === null) return { ok: true, list: [] };
  try {
    const d = JSON.parse(raw) as unknown;
    if (!isObj(d) || d.v !== 1 || !isObj(d.data) || !Array.isArray(d.data.snapshots)) return { ok: false, reason: "the saved-versions store has an unexpected shape" };
    const list: Stored[] = [];
    d.data.snapshots.forEach((x: unknown, i: number) => {
      // Keep entries with damaged metadata too (never drop data silently); give them a stable stand-in id.
      const o = isObj(x) ? x : {};
      list.push({
        id: typeof o.id === "string" && o.id ? o.id : `damaged-${i}`,
        name: typeof o.name === "string" ? o.name : "Damaged saved version",
        createdAt: isDate(o.createdAt) ? o.createdAt : new Date(0).toISOString(),
        auto: o.auto === true,
        project: o.project,
      });
    });
    return { ok: true, list };
  } catch {
    return { ok: false, reason: "the saved-versions store is not valid JSON" };
  }
}

const writeList = (s: ProjectStore, projectId: string, list: ReadonlyArray<Stored>) => setRaw(s, KEYS.snapshots(projectId), JSON.stringify({ v: 1, data: { snapshots: list } }));

const charsOf = (x: Stored) => JSON.stringify(x).length;

function check(x: Stored, now = new Date()) {
  const r = parseProjectData(x.project, now);
  return r.ok ? ({ ok: true, project: r.project } as const) : ({ ok: false, reasons: r.errors } as const);
}

function info(x: Stored): SnapshotInfo {
  const c = check(x);
  return {
    id: x.id,
    name: x.name,
    createdAt: x.createdAt,
    auto: x.auto,
    chars: charsOf(x),
    valid: c.ok,
    reasons: c.ok ? [] : c.reasons,
    projectName: c.ok ? c.project.name : null,
    parts: c.ok ? projectSummary(c.project).parts : null,
  };
}

/** A project's saved versions, newest first. `problem` is set when the whole store is unreadable. */
export function listSnapshots(s: ProjectStore | undefined, projectId: string): { snapshots: SnapshotInfo[]; problem: string | null } {
  if (!s) return { snapshots: [], problem: null };
  const r = readList(s, projectId);
  if (!r.ok) return { snapshots: [], problem: `Saved versions for this project are unreadable (${r.reason}). They were left untouched; delete them to start again.` };
  return { snapshots: r.list.map(info).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), problem: null };
}

function fit(list: Stored[], keep: Stored): string | null {
  const evictAuto = () => {
    let at = -1;
    for (let i = 0; i < list.length; i++) if (list[i].auto && list[i] !== keep && (at < 0 || Date.parse(list[i].createdAt) < Date.parse(list[at].createdAt))) at = i;
    if (at < 0) return false;
    list.splice(at, 1);
    return true;
  };
  while (list.length > SNAPSHOT_LIMITS.count) if (!evictAuto()) return `This project already has ${SNAPSHOT_LIMITS.count} saved versions. Delete some you no longer need to make room.`;
  while (list.reduce((n, x) => n + charsOf(x), 0) > SNAPSHOT_LIMITS.totalChars)
    if (!evictAuto()) return `Saved versions for this project would exceed ${SNAPSHOT_LIMITS.totalChars / 1e6} M characters. Delete older ones to make room.`;
  return null;
}

function add(s: ProjectStore, project: ProjectV3, name: string, auto: boolean, now: Date): Result<{ info: SnapshotInfo; previous: Stored[] }> {
  const r = readList(s, project.id);
  if (!r.ok) return fail(`Saved versions for this project are unreadable (${r.reason}). Delete them to start again.`);
  const label = name.trim().replace(/\s+/g, " ").slice(0, SNAPSHOT_LIMITS.name) || `Saved ${now.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  const snap: Stored = { id: `snap-${now.getTime().toString(36)}-${Math.floor(Math.random() * 46656).toString(36)}`, name: label, createdAt: now.toISOString(), auto, project };
  const size = charsOf(snap);
  if (size > SNAPSHOT_LIMITS.chars) return fail(`This project is too large for a saved version (${Math.round(size / 1000)}k characters; the limit is ${SNAPSHOT_LIMITS.chars / 1000}k).`);
  const next = [...r.list, snap];
  const capErr = fit(next, snap);
  if (capErr) return fail(capErr);
  const err = writeList(s, project.id, next);
  if (err) return fail(err);
  return ok({ info: info(snap), previous: r.list });
}

/** Saves the project as it is now under a name. */
export function createSnapshot(s: ProjectStore | undefined, projectId: string, name: string, now = new Date(), opts: { auto?: boolean } = {}): Result<SnapshotInfo> {
  if (!s) return fail("Browser storage is not available.");
  const e = getEntry(s, projectId, now);
  if (!e) return fail("That project is no longer in the library (or its entry is damaged).");
  const r = add(s, e.project, name, opts.auto === true, now);
  return r.ok ? ok(r.value.info) : r;
}

export function deleteSnapshot(s: ProjectStore | undefined, projectId: string, snapshotId: string): Result<null> {
  if (!s) return fail("Browser storage is not available.");
  const r = readList(s, projectId);
  if (!r.ok) return fail(`Saved versions for this project are unreadable (${r.reason}).`);
  const next = r.list.filter((x) => x.id !== snapshotId);
  if (next.length === r.list.length) return fail("That saved version no longer exists.");
  if (!next.length) {
    removeRaw(s, KEYS.snapshots(projectId));
    return ok(null);
  }
  const err = writeList(s, projectId, next);
  return err ? fail(err) : ok(null);
}

/** Removes every saved version of a project (also the way out of an unreadable store). */
export function clearSnapshots(s: ProjectStore | undefined, projectId: string): Result<null> {
  if (!s) return fail("Browser storage is not available.");
  removeRaw(s, KEYS.snapshots(projectId));
  return ok(null);
}

function find(s: ProjectStore, projectId: string, snapshotId: string, now: Date): Result<{ stored: Stored; project: ProjectV3 }> {
  const r = readList(s, projectId);
  if (!r.ok) return fail(`Saved versions for this project are unreadable (${r.reason}).`);
  const stored = r.list.find((x) => x.id === snapshotId);
  if (!stored) return fail("That saved version no longer exists.");
  const c = check(stored, now);
  if (!c.ok) return fail(`This saved version is damaged and can't be used: ${c.reasons.slice(0, 3).join("; ")}${c.reasons.length > 3 ? "…" : ""}`);
  return ok({ stored, project: c.project });
}

/**
 * Replaces the project with a saved version. The current state is saved first as an automatic "Before restore"
 * version. On any failure nothing changes (the project and its list of saved versions are as before).
 */
export function restoreSnapshot(s: ProjectStore | undefined, projectId: string, snapshotId: string, now = new Date()): Result<{ project: ProjectV3; backup: SnapshotInfo }> {
  if (!s) return fail("Browser storage is not available.");
  const e = getEntry(s, projectId, now);
  if (!e) return fail("That project is no longer in the library (or its entry is damaged).");
  const f = find(s, projectId, snapshotId, now);
  if (!f.ok) return fail(`${f.error} Your project is unchanged.`);
  const cur = e.project;
  const restored = canonical({ ...f.value.project, id: cur.id, createdAt: cur.createdAt, favorite: cur.favorite, updatedAt: now.toISOString() });
  const before = add(s, cur, BEFORE_RESTORE, true, now);
  if (!before.ok) return fail(`The current state could not be saved before restoring (${before.error}). Your project is unchanged.`);
  const w = saveProject(s, restored, now, { touch: false });
  if (!w.ok) {
    const back = before.value.previous.length ? writeList(s, projectId, before.value.previous) : (removeRaw(s, KEYS.snapshots(projectId)), null);
    return fail(`Restore failed: ${w.error} Your project is unchanged${back ? ", but an extra “Before restore” version may be listed" : ""}.`);
  }
  return ok({ project: w.value, backup: before.value.info }, [...w.notes]);
}

/** A new project from a saved version (the original project is not touched). */
export function duplicateFromSnapshot(s: ProjectStore | undefined, projectId: string, snapshotId: string, now = new Date()): Result<ProjectV3> {
  if (!s) return fail("Browser storage is not available.");
  const f = find(s, projectId, snapshotId, now);
  if (!f.ok) return f;
  const t = now.toISOString();
  const base = getEntry(s, projectId, now)?.project.name ?? f.value.project.name;
  return addProject(s, canonical({ ...f.value.project, id: newProjectId(now), name: `${base} – ${f.value.stored.name}`.slice(0, LIMITS.name), createdAt: t, updatedAt: t, favorite: false }), now);
}

/** For a damaged project entry: replaces it with its newest valid saved version (the damaged copy is kept aside). */
export function recoverFromSnapshots(s: ProjectStore | undefined, projectId: string, now = new Date()): Result<ProjectV3> {
  if (!s) return fail("Browser storage is not available.");
  const r = readList(s, projectId);
  if (!r.ok) return fail(`Saved versions for this project are unreadable (${r.reason}).`);
  const valid = r.list
    .map((x) => ({ x, c: check(x, now) }))
    .filter((y) => y.c.ok)
    .sort((a, b) => Date.parse(b.x.createdAt) - Date.parse(a.x.createdAt));
  const best = valid[0];
  if (!best || !best.c.ok) return fail("This project has no usable saved version to recover from.");
  const raw = getRaw(s, KEYS.project(projectId));
  if (raw !== null) {
    const err = setRaw(s, `nexus.projects.damaged.${encodeURIComponent(projectId)}`, raw);
    if (err) return fail(`The damaged copy could not be kept aside (${err}); nothing was changed.`);
  }
  const p = canonical({ ...best.c.project, id: projectId, updatedAt: now.toISOString() });
  const w = saveProject(s, p, now, { touch: false });
  return w.ok ? ok(w.value, [`Recovered from the saved version “${best.x.name}”.`, ...w.notes]) : w;
}
