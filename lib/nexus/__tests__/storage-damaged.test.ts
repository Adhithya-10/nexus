// Data-loss guard (Phase 14 M11 finding): replacing stored data the app could not read keeps a copy under <key>.damaged,
// and the Project Hub lists that copy and never moves projects to Trash because of it.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { LIBRARY, listLibrary, newProjectV2, saveToLibrary } from "../circuit/project.ts";
import { emptyDoc } from "../circuit/model.ts";
import { loadLibrary } from "../projects/library.ts";
import { DAMAGED_SUFFIX, PREFS, read, unreadable, write } from "../storage.ts";

function mem() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    clear: () => m.clear(),
  };
}

describe("unreadable stored data is never overwritten without a copy", () => {
  test("unreadable() tells corrupt, rejected and future data from good data", () => {
    assert.equal(unreadable(LIBRARY, null), false);
    assert.equal(unreadable(LIBRARY, "{not json"), true);
    assert.equal(unreadable(LIBRARY, JSON.stringify({ v: 99, data: { projects: {} } })), true);
    assert.equal(unreadable(LIBRARY, JSON.stringify({ v: LIBRARY.version, data: { projects: {} } })), false);
  });

  test("saving in Build over a corrupt library keeps the old bytes in .damaged", () => {
    const s = mem();
    s.setItem(LIBRARY.key, "{not json");
    saveToLibrary(s, newProjectV2("After", emptyDoc()));
    assert.equal(s.getItem(LIBRARY.key + DAMAGED_SUFFIX), "{not json");
    assert.equal(listLibrary(s).length, 1);
    // A second save keeps the first damaged copy (it is not replaced by good data).
    saveToLibrary(s, newProjectV2("Again", emptyDoc()));
    assert.equal(s.getItem(LIBRARY.key + DAMAGED_SUFFIX), "{not json");
  });

  test("good data is replaced normally, with no backup", () => {
    const s = mem();
    write(PREFS, s, read(PREFS, s));
    write(PREFS, s, read(PREFS, s));
    assert.equal(s.getItem(PREFS.key + DAMAGED_SUFFIX), null);
  });

  test("the Hub lists the backup for download and does not trash projects missing from the replaced list", () => {
    const s = mem();
    // A project saved in Build and mirrored into the Hub.
    saveToLibrary(s, newProjectV2("Kept", emptyDoc()));
    let v = loadLibrary(s);
    assert.equal(v.active.length, 1);
    // Build's store is damaged, then Build saves a different project over it.
    s.setItem(LIBRARY.key, "{broken");
    saveToLibrary(s, newProjectV2("New", emptyDoc()));
    v = loadLibrary(s);
    assert.equal(v.trash.length, 0, "nothing goes to Trash because of the damage");
    assert.ok(v.active.some((e) => e.project.name === "Kept"));
    assert.ok(v.problems.some((p) => p.id === "build-library-backup" && p.raw === "{broken"));
    assert.ok(listLibrary(s).some((p) => p.name === "Kept"), "the Hub re-mirrors the project into Build's list");
  });
});
