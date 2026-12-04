"use client";

// Where a project's board lives in this browser: "nexus.pcb.<project id>" holds { v: 1, data: PcbDoc }, validated on
// read (a corrupt or future document is reported, never loaded half-way). When the project is also in the Project Hub,
// "Save board to project" writes the board into the hub's project file (format v3 "pcb" field) as well.

import { getEntry, loadLibrary, saveProject } from "@/lib/nexus/projects/library";
import { validatePcbDoc, type PcbDoc } from "@/lib/nexus/pcb/model";

const KEY = (projectId: string) => `nexus.pcb.${projectId}`;

export type BoardLoad = { readonly doc: PcbDoc | null; readonly source: "browser" | "project" | null; readonly problem?: string };

export function loadBoard(projectId: string): BoardLoad {
  if (typeof window === "undefined") return { doc: null, source: null };
  const s = window.localStorage;
  try {
    const raw = s.getItem(KEY(projectId));
    if (raw) {
      const o = JSON.parse(raw) as { v?: unknown; data?: unknown };
      if (o && o.v === 1) {
        const errs = validatePcbDoc(o.data);
        if (!errs.length) return { doc: o.data as PcbDoc, source: "browser" };
        return { doc: null, source: null, problem: `The saved board could not be read: ${errs.slice(0, 3).join("; ")}` };
      }
      return { doc: null, source: null, problem: "The saved board was written by a newer or unknown version and was not loaded." };
    }
  } catch {
    return { doc: null, source: null, problem: "The saved board is not valid JSON and was not loaded." };
  }
  const entry = getEntry(s, projectId);
  if (entry?.project.pcb) return { doc: entry.project.pcb, source: "project" };
  return { doc: null, source: null };
}

export function storeBoard(projectId: string, doc: PcbDoc): string | null {
  try {
    window.localStorage.setItem(KEY(projectId), JSON.stringify({ v: 1, data: doc }));
    return null;
  } catch (e) {
    return `The board could not be saved in this browser (${(e as Error).message}).`;
  }
}

/** Writes the board into the Project Hub's copy of the project. */
export function saveBoardToProject(projectId: string, doc: PcbDoc): { ok: boolean; message: string } {
  const s = window.localStorage;
  loadLibrary(s); // copies Build's latest saves into the Hub first
  const entry = getEntry(s, projectId);
  if (!entry) return { ok: false, message: "Save the circuit first (⌘S): the board is stored with the project in the Project Hub." };
  const r = saveProject(s, { ...entry.project, pcb: doc });
  return r.ok ? { ok: true, message: `Board saved into “${entry.project.name}” in the Project Hub.` } : { ok: false, message: r.error };
}
