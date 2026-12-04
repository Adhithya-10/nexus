// Deep links into the embedded workspace: /embedded?example=<id>&project=<id>.
//
//   example   one of EXAMPLES' ids. Loads that example's files unless the workspace already holds it (so a reload of a
//             linked page keeps the user's edits). An unknown id is reported and ignored, never guessed.
//   project   a Project Hub id. The workspace is stored per project; on first open it starts from the hub project's
//             saved firmware (when it has some), and edits are written back to the hub project's firmware.
//
// Pure: the caller supplies what storage holds.

import { EXAMPLES, exampleBundle, getExample } from "./examples.ts";
import type { EmbeddedWorkspace, FirmwareBundle } from "./model.ts";

export type LinkNotice = { readonly tone: "info" | "warn"; readonly text: string };

export type LinkInput = {
  readonly example: string | null;
  readonly project: string | null;
  /** The workspace stored for the resolved project id, or null when nothing (valid) is stored. */
  readonly stored: (projectId: string) => EmbeddedWorkspace | null;
  /** The hub project with this id, when there is one (not in the trash). */
  readonly hub: (projectId: string) => { readonly name: string; readonly firmware: FirmwareBundle | null } | null;
  readonly fallback: EmbeddedWorkspace;
};

export type LinkResolution = {
  readonly projectId: string;
  /** True when edits should be written back to a Project Hub project. */
  readonly hubLinked: boolean;
  readonly hubName: string | null;
  readonly workspace: EmbeddedWorkspace;
  readonly notices: ReadonlyArray<LinkNotice>;
};

export const PROJECT_ID_RE = /^[\w-]{1,64}$/;

export function embeddedHref(example: string | null, project?: string | null): string {
  const q = new URLSearchParams();
  if (example) q.set("example", example);
  if (project && project !== "scratch") q.set("project", project);
  const s = q.toString();
  return s ? `/embedded?${s}` : "/embedded";
}

/** The example whose files a bundle still matches exactly (so it can be re-identified after a hub round trip). */
export function exampleMatching(bundle: FirmwareBundle): string | null {
  const sig = (b: FirmwareBundle) => JSON.stringify([b.board, [...b.files].map((f) => [f.path, f.content]).sort()]);
  const s = sig(bundle);
  for (const ex of EXAMPLES) if (sig(exampleBundle(ex.id)) === s) return ex.id;
  return null;
}

export function resolveEmbeddedLink(input: LinkInput): LinkResolution {
  const notices: LinkNotice[] = [];
  let projectId = "scratch";
  if (input.project !== null && input.project !== "") {
    if (PROJECT_ID_RE.test(input.project)) projectId = input.project;
    else notices.push({ tone: "warn", text: "The project link is not a valid project id, so the scratch workspace opened instead." });
  }
  const hub = projectId === "scratch" ? null : input.hub(projectId);
  let ws = input.stored(projectId);
  if (!ws && hub?.firmware) {
    ws = { ...input.fallback, bundle: hub.firmware, exampleId: exampleMatching(hub.firmware) };
    notices.push({ tone: "info", text: `Opened the firmware saved with "${hub.name}". Edits are saved back to that project.` });
  } else if (hub) {
    notices.push({ tone: "info", text: `Linked to "${hub.name}": edits are saved to that project's firmware.` });
  }
  ws ??= input.fallback;

  if (input.example !== null && input.example !== "") {
    const ex = getExample(input.example);
    if (!ex) {
      notices.push({ tone: "warn", text: `There is no example called "${input.example.slice(0, 40)}". Choose one from the Examples list; the workspace shows what it held before.` });
    } else if (ex.id !== ws.exampleId) {
      ws = { ...ws, bundle: exampleBundle(ex.id), exampleId: ex.id };
    }
  }
  return { projectId, hubLinked: !!hub, hubName: hub?.name ?? null, workspace: ws, notices };
}

/** True when two bundles hold the same board, files and active file. */
export function sameBundle(a: FirmwareBundle | null | undefined, b: FirmwareBundle | null | undefined): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify([a.board, a.activeFile ?? null, a.files]) === JSON.stringify([b.board, b.activeFile ?? null, b.files]);
}
