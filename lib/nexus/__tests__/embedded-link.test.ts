// /embedded?example=<id>&project=<id>: link resolution, hub seeding and invalid input.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { EXAMPLES, exampleBundle } from "../embedded/examples.ts";
import { embeddedHref, exampleMatching, resolveEmbeddedLink, sameBundle, type LinkInput } from "../embedded/link.ts";
import type { EmbeddedWorkspace } from "../embedded/model.ts";
import { ENGINEERING_TEMPLATES, projectFromTemplate, templateLinks } from "../projects/templates.ts";

const fallback: EmbeddedWorkspace = { bundle: exampleBundle("uno-blink"), exampleId: "uno-blink", speed: "realtime", monitorBaud: 9600, updatedAt: new Date(0).toISOString() };
const base = (o: Partial<LinkInput>): LinkInput => ({ example: null, project: null, stored: () => null, hub: () => null, fallback, ...o });

describe("embedded deep links", () => {
  test("every example id opens that example's files and board", () => {
    for (const ex of EXAMPLES) {
      const r = resolveEmbeddedLink(base({ example: ex.id }));
      assert.equal(r.workspace.exampleId, ex.id);
      assert.equal(r.workspace.bundle.board, ex.board);
      assert.ok(sameBundle(r.workspace.bundle, exampleBundle(ex.id)));
      assert.equal(r.notices.length, 0);
      assert.equal(r.projectId, "scratch");
    }
  });

  test("an unknown example is reported and ignored; the stored workspace stays", () => {
    const stored: EmbeddedWorkspace = { ...fallback, bundle: exampleBundle("uno-serial"), exampleId: "uno-serial" };
    const r = resolveEmbeddedLink(base({ example: "uno-nonexistent", stored: () => stored }));
    assert.equal(r.workspace, stored);
    assert.equal(r.notices[0].tone, "warn");
    assert.match(r.notices[0].text, /no example called "uno-nonexistent"/);
  });

  test("a reload of the same example keeps the user's edits", () => {
    const b = exampleBundle("uno-blink");
    const edited: EmbeddedWorkspace = { ...fallback, bundle: { ...b, files: b.files.map((f) => (f.path.endsWith(".ino") ? { ...f, content: f.content + "\n// mine" } : f)) } };
    const r = resolveEmbeddedLink(base({ example: "uno-blink", stored: () => edited }));
    assert.equal(r.workspace, edited);
  });

  test("an invalid project id falls back to scratch with a warning", () => {
    const r = resolveEmbeddedLink(base({ project: "../../etc" }));
    assert.equal(r.projectId, "scratch");
    assert.equal(r.hubLinked, false);
    assert.equal(r.notices[0].tone, "warn");
  });

  test("a hub project seeds the workspace from its saved firmware on first open, and is linked for saving", () => {
    const p = projectFromTemplate("arduino-blink", new Date("2026-01-01T00:00:00Z"), { id: "prj-blink" })!;
    assert.ok(p.firmware);
    const r = resolveEmbeddedLink(base({ project: "prj-blink", hub: (id) => (id === "prj-blink" ? { name: p.name, firmware: p.firmware! } : null) }));
    assert.equal(r.projectId, "prj-blink");
    assert.equal(r.hubLinked, true);
    assert.ok(sameBundle(r.workspace.bundle, p.firmware));
    assert.equal(r.workspace.exampleId, "uno-blink", "the template's firmware is recognised as the Blink example");
    assert.match(r.notices[0].text, /saved back to that project/);
  });

  test("a stored workspace for the project wins over the hub copy", () => {
    const stored: EmbeddedWorkspace = { ...fallback, bundle: exampleBundle("uno-pwm"), exampleId: "uno-pwm" };
    const r = resolveEmbeddedLink(base({ project: "prj-a", stored: (id) => (id === "prj-a" ? stored : null), hub: () => ({ name: "A", firmware: exampleBundle("uno-blink") }) }));
    assert.equal(r.workspace, stored);
    assert.equal(r.hubLinked, true);
  });

  test("hrefs and example matching", () => {
    assert.equal(embeddedHref("uno-blink"), "/embedded?example=uno-blink");
    assert.equal(embeddedHref("uno-blink", "prj-1"), "/embedded?example=uno-blink&project=prj-1");
    assert.equal(embeddedHref(null, "scratch"), "/embedded");
    for (const ex of EXAMPLES) assert.equal(exampleMatching(exampleBundle(ex.id)), ex.id);
    const b = exampleBundle("uno-blink");
    assert.equal(exampleMatching({ ...b, files: [...b.files, { path: "x.md", content: "", kind: "note" }] }), null);
  });

  test("every embedded template links to an example that exists", () => {
    for (const t of ENGINEERING_TEMPLATES.filter((x) => x.engine === "embedded")) {
      const link = templateLinks(t, "prj-x").find((l) => l.kind === "embedded")!;
      const q = new URL(link.href, "http://x").searchParams;
      assert.ok(EXAMPLES.some((e) => e.id === q.get("example")), link.href);
      assert.equal(q.get("project"), "prj-x");
    }
  });
});
