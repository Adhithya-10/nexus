// Project Hub library: CRUD, Build sync, search/filter/sort, favourites, recent, Trash, snapshots, corrupt storage.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { setParam } from "../circuit/edit.ts";
import { AUTOSAVE, LIBRARY, deleteFromLibrary, listLibrary, newProjectV2, readAutosave, saveToLibrary, writeAutosave } from "../circuit/project.ts";
import { TEMPLATES } from "../circuit/templates.ts";
import { exportProjectV3Json, withResult } from "../projects/format.ts";
import {
  KEYS,
  TRASH_DAYS,
  createProject,
  deleteForever,
  duplicateProject,
  emptyTrash,
  getEntry,
  importProject,
  loadLibrary,
  markOpened,
  openInBuild,
  queryLibrary,
  recentEntries,
  removeDamaged,
  renameProject,
  restoreProject,
  setFavorite,
  trashDaysLeft,
  trashProject,
  updateProject,
} from "../projects/library.ts";
import {
  BEFORE_RESTORE,
  SNAPSHOT_LIMITS,
  createSnapshot,
  deleteSnapshot,
  duplicateFromSnapshot,
  listSnapshots,
  recoverFromSnapshots,
  restoreSnapshot,
} from "../projects/snapshots.ts";

/** In-memory Storage with key()/length; `full` makes writes to matching keys throw a quota error. */
const mem = () => {
  const m = new Map<string, string>();
  const s = {
    m,
    full: null as null | ((key: string) => boolean),
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (s.full?.(k)) {
        const e = new Error("The quota has been exceeded.");
        e.name = "QuotaExceededError";
        throw e;
      }
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
  return s;
};

const at = (iso: string) => new Date(iso);
const D1 = at("2026-12-01T10:00:00.000Z");
const D2 = at("2026-12-02T10:00:00.000Z");
const D3 = at("2026-12-03T10:00:00.000Z");
const D4 = at("2026-12-04T10:00:00.000Z");
const tpl = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();
const must = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) assert.fail(r.error);
  return r.value;
};

describe("library", () => {
  test("create, rename, duplicate, update; every change is mirrored to Build's Open… list", () => {
    const s = mem();
    const a = must(createProject(s, { name: "  Divider  ", circuit: tpl("divider"), tags: ["adc", " ADC ", "lab"] }, D1));
    assert.equal(a.name, "Divider");
    assert.deepEqual(a.tags, ["adc", "lab"]);
    assert.deepEqual(listLibrary(s).map((p) => p.name), ["Divider"], "Build sees it");
    assert.deepEqual(listLibrary(s)[0].circuit, a.circuit);

    const r = must(renameProject(s, a.id, "Divider v2", D2));
    assert.equal(r.updatedAt, D2.toISOString());
    assert.equal(listLibrary(s)[0].name, "Divider v2");
    assert.equal(renameProject(s, a.id, "   ", D2).ok, false, "empty names are refused");

    const c = must(duplicateProject(s, a.id, D3));
    assert.equal(c.name, "Divider v2 copy");
    assert.notEqual(c.id, a.id);
    assert.deepEqual(c.circuit, a.circuit);
    assert.equal(c.createdAt, D3.toISOString());

    const u = must(updateProject(s, a.id, { notes: "## Bench\nMeasured 2.9 V", category: "education", difficulty: "intermediate" }, D4));
    assert.equal(u.notes, "## Bench\nMeasured 2.9 V");
    assert.equal(getEntry(s, a.id)!.project.category, "education");
    assert.equal(updateProject(s, a.id, { category: "quantum" as never }, D4).ok, false, "invalid patches are refused");
    assert.equal(getEntry(s, a.id)!.project.category, "education", "and change nothing");

    const v = loadLibrary(s, D4);
    assert.deepEqual(v.active.map((e) => e.project.name).sort(), ["Divider v2", "Divider v2 copy"]);
    assert.deepEqual(v.problems, []);
  });

  test("Build's library is migrated on read and kept; Build's later saves and deletions are picked up", () => {
    const s = mem();
    const old = saveToLibrary(s, newProjectV2("From Build", tpl("divider"), D1, "prj-build"), D1);
    const before = s.m.get(LIBRARY.key);
    const v = loadLibrary(s, D2);
    assert.equal(v.active.length, 1);
    const p = v.active[0].project;
    assert.equal(p.version, 3);
    assert.equal(p.id, "prj-build");
    assert.deepEqual(p.circuit, old.circuit, "circuit preserved exactly");
    assert.equal(s.m.get(LIBRARY.key), before, "the original stays untouched");
    assert.match(v.notices.join(), /added to the library/);

    // Hub-only fields survive a later save in Build, which replaces circuit and name.
    must(updateProject(s, p.id, { notes: "keep me", tags: ["x"], favorite: true }, D2));
    const r1 = old.circuit.parts.find((x) => x.kind === "resistor")!;
    const edited = setParam(old.circuit, r1.id, "resistance", 4700).doc;
    saveToLibrary(s, { ...old, name: "Renamed in Build", circuit: edited }, D3);
    const after = loadLibrary(s, D3).active[0].project;
    assert.equal(after.name, "Renamed in Build");
    assert.deepEqual(after.circuit, edited);
    assert.equal(after.notes, "keep me");
    assert.deepEqual(after.tags, ["x"]);
    assert.equal(after.favorite, true);

    // Deleting in Build's Open… moves it to Trash rather than losing it.
    deleteFromLibrary(s, p.id);
    const v2 = loadLibrary(s, D4);
    assert.equal(v2.active.length, 0);
    assert.equal(v2.trash.length, 1);
    assert.match(v2.notices.join(), /moved to Trash/);
  });

  test("search, filters and sort", () => {
    const s = mem();
    must(createProject(s, { name: "LED blinker", circuit: tpl("led-resistor"), category: "education", difficulty: "beginner", tags: ["led"] }, D1));
    must(createProject(s, { name: "Bridge", circuit: tpl("wheatstone"), category: "analog", difficulty: "intermediate", notes: "Balance with a pot" }, D2));
    const z = must(createProject(s, { name: "alpha", circuit: tpl("divider"), category: "analog", difficulty: "advanced" }, D3));
    must(setFavorite(s, z.id, true));
    const all = loadLibrary(s, D4).active;
    const names = (q: Parameters<typeof queryLibrary>[1]) => queryLibrary(all, q).map((e) => e.project.name);
    assert.deepEqual(names({}), ["alpha", "Bridge", "LED blinker"], "default: last updated first");
    assert.deepEqual(names({ sort: "created" }), ["alpha", "Bridge", "LED blinker"]);
    assert.deepEqual(names({ sort: "name" }), ["alpha", "Bridge", "LED blinker"]);
    assert.deepEqual(names({ text: "pot" }), ["Bridge"], "notes are searched");
    assert.deepEqual(names({ text: "LED" }), ["LED blinker"], "name, tag and part kind");
    assert.deepEqual(names({ text: "R4" }), ["Bridge"], "part references are searched");
    assert.deepEqual(names({ text: "resistor bridge" }), ["Bridge"], "all terms must match");
    assert.deepEqual(names({ category: "analog" }), ["alpha", "Bridge"]);
    assert.deepEqual(names({ difficulty: "beginner" }), ["LED blinker"]);
    assert.deepEqual(names({ favoritesOnly: true }), ["alpha"]);
    assert.deepEqual(names({ category: "digital" }), []);
    // Favouriting does not count as an edit.
    assert.equal(all.find((e) => e.project.id === z.id)!.project.updatedAt, D3.toISOString());
  });

  test("recent lists only projects actually opened, newest first", () => {
    const s = mem();
    const a = must(createProject(s, { name: "A" }, D1));
    const b = must(createProject(s, { name: "B" }, D1));
    must(createProject(s, { name: "C" }, D1));
    assert.deepEqual(recentEntries(loadLibrary(s, D1).active), [], "nothing invented");
    must(markOpened(s, a.id, D2));
    must(markOpened(s, b.id, D3));
    const v = loadLibrary(s, D4);
    assert.deepEqual(recentEntries(v.active).map((e) => e.project.name), ["B", "A"]);
    assert.deepEqual(queryLibrary(v.active, { sort: "opened" }).map((e) => e.project.name), ["B", "A", "C"]);
  });

  test("Trash: restore within 30 days, purge after; delete forever and empty Trash", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Keep", circuit: tpl("divider") }, D1));
    const b = must(createProject(s, { name: "Gone" }, D1));
    must(createSnapshot(s, a.id, "v1", D1));
    must(trashProject(s, a.id, D2));
    let v = loadLibrary(s, D2);
    assert.deepEqual(v.active.map((e) => e.project.name), ["Gone"]);
    assert.deepEqual(v.trash.map((e) => e.project.name), ["Keep"]);
    assert.equal(trashDaysLeft(v.trash[0], D2), TRASH_DAYS);
    assert.ok(!listLibrary(s).some((p) => p.id === a.id), "hidden from Build while in Trash");
    must(restoreProject(s, a.id, D3));
    v = loadLibrary(s, D3);
    assert.equal(v.active.length, 2);
    assert.ok(listLibrary(s).some((p) => p.id === a.id), "back in Build");
    assert.equal(listSnapshots(s, a.id).snapshots.length, 1, "saved versions came back with it");

    must(trashProject(s, a.id, D3));
    const later = new Date(D3.getTime() + (TRASH_DAYS + 1) * 86_400_000);
    v = loadLibrary(s, later);
    assert.equal(v.trash.length, 0);
    assert.match(v.notices.join(), /removed permanently/);
    assert.equal(s.m.get(KEYS.project(a.id)), undefined);
    assert.equal(s.m.get(KEYS.snapshots(a.id)), undefined);

    must(trashProject(s, b.id, D4));
    assert.equal(must(emptyTrash(s, D4)), 1);
    assert.equal(loadLibrary(s, D4).active.length + loadLibrary(s, D4).trash.length, 0);
    assert.equal(deleteForever(s, "nope").ok, true, "idempotent");
  });

  test("import validates and never overwrites an existing project", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Mine", circuit: tpl("divider") }, D1));
    const text = exportProjectV3Json(withResult(a, "dc", { v: 1 }, D1));
    const r = importProject(s, text, D2);
    assert.ok(r.ok);
    assert.notEqual(r.project.id, a.id);
    assert.match(r.notes.join(), /separate copy/);
    assert.equal(r.project.results?.length, 1);
    const bad = importProject(s, JSON.stringify({ schema: "nexus.project", version: 9 }), D2);
    assert.equal(bad.ok, false);
    assert.match((bad as { errors: ReadonlyArray<string> }).errors.join(), /newer NEXUS/);
    assert.equal(loadLibrary(s, D2).active.length, 2);
  });

  test("storage full: a new project is not half-written and the reason is given", () => {
    const s = mem();
    s.full = () => true;
    const r = createProject(s, { name: "Big" }, D1);
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /storage is full/);
    s.full = (k) => k === KEYS.index;
    const r2 = createProject(s, { name: "Big" }, D1);
    assert.equal(r2.ok, false);
    assert.deepEqual([...s.m.keys()].filter((k) => k.startsWith(KEYS.projectPrefix)), [], "rolled back");
  });

  test("corrupt entries are isolated and reported, never crash or spread", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Fine", circuit: tpl("divider") }, D1));
    const b = must(createProject(s, { name: "Broken" }, D1));
    const c = must(createProject(s, { name: "Invalid" }, D1));
    s.m.set(KEYS.project(b.id), "{not json");
    const inv = JSON.parse(s.m.get(KEYS.project(c.id))!);
    inv.circuit.parts.push({ id: "x", ref: "X1", kind: "flux-capacitor", params: {}, sch: { x: 0, y: 0, rot: 0 } });
    s.m.set(KEYS.project(c.id), JSON.stringify(inv));
    const v = loadLibrary(s, D2);
    assert.deepEqual(v.active.map((e) => e.project.name), ["Fine"]);
    assert.deepEqual(v.problems.map((p) => p.id).sort(), [b.id, c.id].sort());
    assert.match(v.problems.find((p) => p.id === b.id)!.reasons.join(), /Not valid JSON/);
    assert.match(v.problems.find((p) => p.id === c.id)!.reasons.join(), /flux-capacitor/);
    assert.equal(s.m.get(KEYS.project(b.id)), "{not json", "left byte-for-byte for the user");
    // Writing other projects does not disturb them; Build's mirrored copies are not overwritten by the sync.
    must(renameProject(s, a.id, "Fine 2", D3));
    assert.equal(s.m.get(KEYS.project(b.id)), "{not json");
    must(removeDamaged(s, b.id));
    assert.equal(loadLibrary(s, D3).problems.length, 1);

    // A damaged Build library entry is reported and kept.
    const lib = JSON.parse(s.m.get(LIBRARY.key)!);
    lib.data.projects.zzz = { schema: "nexus.project", version: 2, id: "zzz", circuit: { nonsense: true } };
    s.m.set(LIBRARY.key, JSON.stringify(lib));
    const v3 = loadLibrary(s, D4);
    assert.ok(v3.problems.some((p) => p.source === "build-library" && p.id === "zzz"));
    must(renameProject(s, a.id, "Fine 3", D4));
    assert.ok(JSON.parse(s.m.get(LIBRARY.key)!).data.projects.zzz, "the mirror write keeps it");

    // A corrupt index is rebuilt from the stored projects.
    s.m.set(KEYS.index, "garbage");
    const v4 = loadLibrary(s, D4);
    assert.ok(v4.active.some((e) => e.project.name === "Fine 3"));
    assert.ok(v4.problems.some((p) => p.source === "index"));
    assert.equal(s.m.get(`${KEYS.index}.damaged`), "garbage");
  });

  test("Open in Build hands the project over and keeps unsaved Build work", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Target", circuit: tpl("divider") }, D1));
    const wip = newProjectV2("Work in progress", tpl("led-resistor"), D1, "prj-wip");
    writeAutosave(s, { project: wip, savedAt: D1.toISOString(), clean: false });
    const r = must(openInBuild(s, a.id, D2));
    assert.ok(r.recovered);
    assert.equal(r.recovered!.name, "Work in progress (recovered)");
    assert.deepEqual(r.recovered!.circuit, wip.circuit);
    const auto = readAutosave(s)!;
    assert.equal(auto.clean, true);
    assert.equal(auto.project.id, a.id);
    assert.deepEqual(auto.project.circuit, a.circuit);
    assert.equal(getEntry(s, a.id)!.openedAt, D2.toISOString());
    // A clean hand-over makes no recovered copies.
    const again = must(openInBuild(s, a.id, D3));
    assert.equal(again.recovered, null);
    assert.equal(s.m.has(AUTOSAVE.key), true);
  });
});

describe("snapshots", () => {
  test("create, list, delete; undo history is not involved", () => {
    const s = mem();
    const a = must(createProject(s, { name: "P", circuit: tpl("divider") }, D1));
    const one = must(createSnapshot(s, a.id, "  First  ", D1));
    must(createSnapshot(s, a.id, "Second", D2));
    const l = listSnapshots(s, a.id);
    assert.equal(l.problem, null);
    assert.deepEqual(l.snapshots.map((x) => x.name), ["Second", "First"]);
    assert.equal(l.snapshots[1].valid, true);
    assert.equal(one.auto, false);
    must(deleteSnapshot(s, a.id, one.id));
    assert.deepEqual(listSnapshots(s, a.id).snapshots.map((x) => x.name), ["Second"]);
    assert.equal(deleteSnapshot(s, a.id, one.id).ok, false);
  });

  test("restore saves a Before restore version first and brings the old state back", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Divider", circuit: tpl("divider"), notes: "v1 notes" }, D1));
    must(setFavorite(s, a.id, true));
    const snap = must(createSnapshot(s, a.id, "Original", D1));
    const r1 = a.circuit.parts.find((x) => x.kind === "resistor")!;
    must(updateProject(s, a.id, { name: "Divider (edited)", notes: "v2", circuit: setParam(a.circuit, r1.id, "resistance", 1).doc }, D2));
    const r = must(restoreSnapshot(s, a.id, snap.id, D3));
    assert.deepEqual(r.project.circuit, a.circuit);
    assert.equal(r.project.notes, "v1 notes");
    assert.equal(r.project.name, "Divider");
    assert.equal(r.project.favorite, true, "library flags are the project's current ones");
    assert.equal(r.project.createdAt, a.createdAt);
    assert.equal(r.project.updatedAt, D3.toISOString());
    const list = listSnapshots(s, a.id).snapshots;
    const before = list.find((x) => x.name === BEFORE_RESTORE)!;
    assert.equal(before.auto, true);
    assert.equal(before.projectName, "Divider (edited)");
    assert.deepEqual(getEntry(s, a.id)!.project, r.project);
    assert.equal(listLibrary(s).find((p) => p.id === a.id)!.name, "Divider", "Build sees the restored state");
  });

  test("a damaged snapshot is refused and the project stays exactly as it was", () => {
    const s = mem();
    const a = must(createProject(s, { name: "P", circuit: tpl("divider") }, D1));
    const snap = must(createSnapshot(s, a.id, "Good once", D1));
    const raw = JSON.parse(s.m.get(KEYS.snapshots(a.id))!);
    raw.data.snapshots[0].project.circuit.parts[0].kind = "flux-capacitor";
    s.m.set(KEYS.snapshots(a.id), JSON.stringify(raw));
    const projectBefore = s.m.get(KEYS.project(a.id));
    const snapsBefore = s.m.get(KEYS.snapshots(a.id));
    const r = restoreSnapshot(s, a.id, snap.id, D2);
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /damaged.*flux-capacitor.*unchanged/s);
    assert.equal(s.m.get(KEYS.project(a.id)), projectBefore);
    assert.equal(s.m.get(KEYS.snapshots(a.id)), snapsBefore, "no Before restore left behind");
    assert.equal(listSnapshots(s, a.id).snapshots[0].valid, false);
    assert.equal(duplicateFromSnapshot(s, a.id, snap.id, D2).ok, false);
  });

  test("a restore whose write fails rolls everything back", () => {
    const s = mem();
    const a = must(createProject(s, { name: "P", circuit: tpl("divider") }, D1));
    const snap = must(createSnapshot(s, a.id, "S", D1));
    must(renameProject(s, a.id, "P2", D2));
    const projectBefore = s.m.get(KEYS.project(a.id));
    const snapsBefore = s.m.get(KEYS.snapshots(a.id));
    s.full = (k) => k === KEYS.project(a.id);
    const r = restoreSnapshot(s, a.id, snap.id, D3);
    s.full = null;
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /storage is full.*unchanged/s);
    assert.equal(s.m.get(KEYS.project(a.id)), projectBefore);
    assert.equal(s.m.get(KEYS.snapshots(a.id)), snapsBefore);
  });

  test("duplicate from a snapshot makes a new project and leaves the original alone", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Base", circuit: tpl("divider") }, D1));
    const snap = must(createSnapshot(s, a.id, "Tuned", D1));
    must(renameProject(s, a.id, "Base edited", D2));
    const d = must(duplicateFromSnapshot(s, a.id, snap.id, D3));
    assert.notEqual(d.id, a.id);
    assert.equal(d.name, "Base edited – Tuned");
    assert.deepEqual(d.circuit, a.circuit);
    assert.equal(getEntry(s, a.id)!.project.name, "Base edited");
    assert.equal(loadLibrary(s, D3).active.length, 2);
  });

  test("caps: automatic versions make room, named ones are never dropped silently; size guard", () => {
    const s = mem();
    const a = must(createProject(s, { name: "Cap", circuit: tpl("divider") }, D1));
    const t = (i: number) => new Date(D1.getTime() + i * 1000);
    must(createSnapshot(s, a.id, "auto", t(0), { auto: true }));
    for (let i = 1; i < SNAPSHOT_LIMITS.count; i++) must(createSnapshot(s, a.id, `n${i}`, t(i)));
    assert.equal(listSnapshots(s, a.id).snapshots.length, SNAPSHOT_LIMITS.count);
    must(createSnapshot(s, a.id, "one more", t(100)));
    const l = listSnapshots(s, a.id).snapshots;
    assert.equal(l.length, SNAPSHOT_LIMITS.count);
    assert.ok(!l.some((x) => x.auto), "the automatic one was evicted");
    const r = createSnapshot(s, a.id, "too many", t(101));
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /already has 50 saved versions/);

    const b = mem();
    const huge = must(createProject(b, { name: "Huge", notes: "z".repeat(199_000) }, D1));
    assert.ok(createSnapshot(b, huge.id, "fits", D1).ok);
    const tooBig = must(updateProject(b, huge.id, { firmware: { board: "rpi-pico", files: [{ path: "a.hex", content: "0".repeat(300_000), kind: "hex" }] } }, D2));
    const r2 = createSnapshot(b, tooBig.id, "too big", D2);
    assert.equal(r2.ok, false);
    assert.match((r2 as { error: string }).error, /too large/);
  });

  test("unreadable snapshot store is reported; a damaged project can be recovered from its versions", () => {
    const s = mem();
    const a = must(createProject(s, { name: "R", circuit: tpl("divider") }, D1));
    must(createSnapshot(s, a.id, "Safe", D1));
    s.m.set(KEYS.project(a.id), "{broken");
    assert.equal(loadLibrary(s, D2).problems.length, 1);
    const r = must(recoverFromSnapshots(s, a.id, D2));
    assert.equal(r.name, "R");
    assert.equal(s.m.get(`nexus.projects.damaged.${encodeURIComponent(a.id)}`), "{broken", "the damaged copy is kept aside");
    const v = loadLibrary(s, D2);
    assert.equal(v.problems.length, 0);
    assert.equal(v.active.length, 1);

    s.m.set(KEYS.snapshots(a.id), "nope");
    const l = listSnapshots(s, a.id);
    assert.match(l.problem ?? "", /unreadable/);
    assert.equal(createSnapshot(s, a.id, "x", D3).ok, false, "never overwrites an unreadable store");
    assert.equal(s.m.get(KEYS.snapshots(a.id)), "nope");
  });
});
