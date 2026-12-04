// NEXUS project format v3 (schema "nexus.project", version 3): one file for a whole engineering project.
//
//   { "schema": "nexus.project", "version": 3,
//     "id", "name", "description"?, "createdAt", "updatedAt", "generator",
//     "category": analog | digital | embedded | education | mixed,
//     "difficulty": beginner | intermediate | advanced | professional,
//     "tags": string[], "favorite": boolean, "notes": markdown,
//     "circuit": <nexus.circuit v2, unchanged>,
//     "logic"?: <nexus.logic document, stored opaque after a schema check>,
//     "firmware"?: { board, files: [{ path, content, kind: source | hex | note }], activeFile? },
//     "analyses"?: { dc?, ac?, tran?, digital?, advanced?, active? }   (configurations only, opaque JSON objects;
//                  advanced = saved parameter-sweep / tolerance / Monte Carlo / sensitivity set-ups)
//     "instruments"?: { scope?, dmm? }                     (opaque JSON objects)
//     "pcb"?: <nexus.pcb v1 board document, validated by lib/nexus/pcb/model.ts> (Cycle 4; optional, so every
//             earlier v3 file stays valid unchanged)
//     "results"?: [{ kind, electricalKey, savedAt, data }] (at most one per kind) }
//
// Saved results carry the circuit's electrical key at save time (lib/nexus/sim/dc.ts electricalKey); a result whose
// key differs from the current circuit's is STALE and must never be shown as current.
//
// Versions 1 and 2 are migrated on read (circuits preserved exactly for v2; v1 goes through the v1 → v2 migration).
// Future versions are rejected. Parsing never throws and never returns a partially valid project.

import { emptyDoc, type CircuitDoc } from "../circuit/model.ts";
import { specOf } from "../circuit/parts.ts";
import { PROJECT_SCHEMA, migrateV1, validateCircuitDoc, type ProjectV2 } from "../circuit/project.ts";
import { electricalKey } from "../sim/dc.ts";
import { validatePcbDoc, type PcbDoc } from "../pcb/model.ts";

export const PROJECT_VERSION_V3 = 3 as const;

export const CATEGORIES = ["analog", "digital", "embedded", "education", "mixed"] as const;
export type Category = (typeof CATEGORIES)[number];
export const DIFFICULTIES = ["beginner", "intermediate", "advanced", "professional"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const BOARDS = ["arduino-uno-r3", "esp32-devkitc-v4", "rpi-pico"] as const;
export type FirmwareBoard = (typeof BOARDS)[number];
export const FIRMWARE_KINDS = ["source", "hex", "note"] as const;
export type FirmwareKind = (typeof FIRMWARE_KINDS)[number];
export const ANALYSIS_KINDS = ["dc", "ac", "tran", "digital"] as const;
export type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

export const CATEGORY_LABEL: Readonly<Record<Category, string>> = { analog: "Analog", digital: "Digital", embedded: "Embedded", education: "Education", mixed: "Mixed" };
export const DIFFICULTY_LABEL: Readonly<Record<Difficulty, string>> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced", professional: "Professional" };
export const BOARD_LABEL: Readonly<Record<FirmwareBoard, string>> = { "arduino-uno-r3": "Arduino Uno R3", "esp32-devkitc-v4": "ESP32-DevKitC V4", "rpi-pico": "Raspberry Pi Pico" };

/** A JSON object whose contents belong to another module (validated as plain JSON, otherwise opaque). */
export type JsonObject = { readonly [k: string]: unknown };

export type FirmwareFile = { readonly path: string; readonly content: string; readonly kind: FirmwareKind };
export type Firmware = { readonly board: FirmwareBoard; readonly files: ReadonlyArray<FirmwareFile>; readonly activeFile?: string };
export type LogicDoc = JsonObject & { readonly schema: "nexus.logic"; readonly version: number };
export type Analyses = { readonly dc?: JsonObject; readonly ac?: JsonObject; readonly tran?: JsonObject; readonly digital?: JsonObject; readonly advanced?: JsonObject; readonly active?: AnalysisKind };
export type Instruments = { readonly scope?: JsonObject; readonly dmm?: JsonObject };
export type SavedResult = { readonly kind: AnalysisKind; readonly electricalKey: string; readonly savedAt: string; readonly data: unknown };

export type ProjectV3 = {
  readonly schema: typeof PROJECT_SCHEMA;
  readonly version: typeof PROJECT_VERSION_V3;
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly generator: string;
  readonly category: Category;
  readonly difficulty: Difficulty;
  readonly tags: ReadonlyArray<string>;
  readonly favorite: boolean;
  readonly notes: string;
  readonly circuit: CircuitDoc;
  readonly logic?: LogicDoc;
  readonly firmware?: Firmware;
  readonly analyses?: Analyses;
  readonly instruments?: Instruments;
  readonly results?: ReadonlyArray<SavedResult>;
  /** The project's two-layer board, synced from `circuit` (Cycle 4). */
  readonly pcb?: PcbDoc;
};

export const LIMITS = {
  name: 200,
  description: 2000,
  tags: 20,
  tag: 40,
  notes: 200_000,
  firmwareFiles: 64,
  firmwareFile: 512_000,
  firmwareTotal: 2_000_000,
  path: 200,
  opaque: 1_000_000,
  depth: 40,
} as const;

// ---------- Small checks ----------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isDate = (x: unknown): x is string => typeof x === "string" && x.length > 0 && Number.isFinite(Date.parse(x));
const oneOf = <T extends string>(list: ReadonlyArray<T>, x: unknown): x is T => typeof x === "string" && (list as ReadonlyArray<string>).includes(x);
const listText = (l: ReadonlyArray<string>) => l.map((x) => `"${x}"`).join(", ");

/** A JSON-safe value: null, boolean, finite number, string, array or plain object, within a depth limit. */
function jsonProblem(x: unknown, at: string, depth = 0): string | null {
  if (depth > LIMITS.depth) return `${at} is nested too deeply`;
  if (x === null || typeof x === "boolean" || typeof x === "string") return null;
  if (typeof x === "number") return Number.isFinite(x) ? null : `${at} contains a non-finite number`;
  if (Array.isArray(x)) {
    for (let i = 0; i < x.length; i++) {
      const p = jsonProblem(x[i], `${at}[${i}]`, depth + 1);
      if (p) return p;
    }
    return null;
  }
  if (isObj(x)) {
    const proto = Object.getPrototypeOf(x);
    if (proto !== Object.prototype && proto !== null) return `${at} is not a plain JSON object`;
    for (const [k, v] of Object.entries(x)) {
      const p = jsonProblem(v, `${at}.${k}`, depth + 1);
      if (p) return p;
    }
    return null;
  }
  return `${at} contains a value JSON cannot hold (${typeof x})`;
}

function opaqueObject(x: unknown, at: string, e: string[]) {
  if (!isObj(x)) return void e.push(`${at} must be a JSON object`);
  const p = jsonProblem(x, at);
  if (p) return void e.push(p);
  if (JSON.stringify(x).length > LIMITS.opaque) e.push(`${at} is larger than ${LIMITS.opaque / 1000} kB`);
}

const SAFE_PATH = /^[A-Za-z0-9_][A-Za-z0-9_.\- ]*(\/[A-Za-z0-9_][A-Za-z0-9_.\- ]*)*$/;

/** Problems with a firmware path (relative, forward slashes, no "..", no control characters). */
export function firmwarePathProblem(path: string): string | null {
  if (!path) return "is empty";
  if (path.length > LIMITS.path) return `is longer than ${LIMITS.path} characters`;
  if (path.split("/").some((s) => s === "." || s === "..")) return "may not contain . or .. segments";
  if (!SAFE_PATH.test(path)) return "may use letters, digits, _ . - and spaces, with / between folders, and must not start with / or a dot";
  return null;
}

// ---------- Validation ----------

/** Every problem with a version 3 project object (empty when valid). */
export function validateProjectV3(d: unknown): string[] {
  if (!isObj(d)) return ["The project is not a JSON object"];
  const e: string[] = [];
  if (d.schema !== PROJECT_SCHEMA) e.push(`schema must be "${PROJECT_SCHEMA}"`);
  if (d.version !== PROJECT_VERSION_V3) e.push(`version must be ${PROJECT_VERSION_V3}`);
  if (typeof d.id !== "string" || !d.id.trim()) e.push("Project id missing");
  else if (d.id.length > 200 || /[\u0000-\u001f]/.test(d.id)) e.push("Project id is too long or contains control characters");
  if (typeof d.name !== "string" || !d.name.trim()) e.push("Project name missing");
  else if (d.name.length > LIMITS.name) e.push(`Project name is longer than ${LIMITS.name} characters`);
  if (d.description !== undefined && (typeof d.description !== "string" || d.description.length > LIMITS.description)) e.push(`description must be text of at most ${LIMITS.description} characters`);
  if (!isDate(d.createdAt)) e.push("createdAt must be an ISO date");
  if (!isDate(d.updatedAt)) e.push("updatedAt must be an ISO date");
  if (typeof d.generator !== "string") e.push("generator must be text");
  if (!oneOf(CATEGORIES, d.category)) e.push(`category must be one of ${listText(CATEGORIES)}`);
  if (!oneOf(DIFFICULTIES, d.difficulty)) e.push(`difficulty must be one of ${listText(DIFFICULTIES)}`);
  if (!Array.isArray(d.tags) || !d.tags.every((t) => typeof t === "string" && t.trim().length > 0 && t.length <= LIMITS.tag)) e.push(`tags must be a list of non-empty texts of at most ${LIMITS.tag} characters`);
  else if (d.tags.length > LIMITS.tags) e.push(`at most ${LIMITS.tags} tags`);
  else if (new Set(d.tags.map((t: string) => t.toLowerCase())).size !== d.tags.length) e.push("tags contain duplicates");
  if (typeof d.favorite !== "boolean") e.push("favorite must be true or false");
  if (typeof d.notes !== "string") e.push("notes must be text (Markdown)");
  else if (d.notes.length > LIMITS.notes) e.push(`notes are longer than ${LIMITS.notes / 1000}k characters`);
  e.push(...validateCircuitDoc(d.circuit));
  if (d.logic !== undefined) {
    if (!isObj(d.logic) || d.logic.schema !== "nexus.logic") e.push('logic must be a digital logic document (schema "nexus.logic")');
    else if (typeof d.logic.version !== "number" || !Number.isInteger(d.logic.version) || d.logic.version < 1) e.push("logic.version must be a positive integer");
    else opaqueObject(d.logic, "logic", e);
  }
  if (d.firmware !== undefined) validateFirmware(d.firmware, e);
  if (d.analyses !== undefined) {
    if (!isObj(d.analyses)) e.push("analyses must be an object");
    else {
      for (const [k, v] of Object.entries(d.analyses)) {
        if (k === "active") {
          if (!oneOf(ANALYSIS_KINDS, v)) e.push(`analyses.active must be one of ${listText(ANALYSIS_KINDS)}`);
        } else if (oneOf(ANALYSIS_KINDS, k) || k === "advanced") {
          if (v !== undefined) opaqueObject(v, `analyses.${k}`, e);
        } else e.push(`analyses.${k} is not a known analysis`);
      }
    }
  }
  if (d.pcb !== undefined) for (const m of validatePcbDoc(d.pcb)) e.push(`pcb: ${m}`);
  if (d.instruments !== undefined) {
    if (!isObj(d.instruments)) e.push("instruments must be an object");
    else
      for (const [k, v] of Object.entries(d.instruments)) {
        if (k !== "scope" && k !== "dmm") e.push(`instruments.${k} is not a known instrument`);
        else if (v !== undefined) opaqueObject(v, `instruments.${k}`, e);
      }
  }
  if (d.results !== undefined) {
    if (!Array.isArray(d.results)) e.push("results must be a list");
    else {
      const kinds = new Set<string>();
      d.results.forEach((r: unknown, i: number) => {
        const at = `results[${i}]`;
        if (!isObj(r)) return void e.push(`${at} must be an object`);
        if (!oneOf(ANALYSIS_KINDS, r.kind)) e.push(`${at}.kind must be one of ${listText(ANALYSIS_KINDS)}`);
        else if (kinds.has(r.kind)) e.push(`results has more than one "${r.kind}" entry`);
        else kinds.add(r.kind);
        if (typeof r.electricalKey !== "string" || !r.electricalKey) e.push(`${at}.electricalKey missing (results are only kept with the circuit they belong to)`);
        if (!isDate(r.savedAt)) e.push(`${at}.savedAt must be an ISO date`);
        if (!("data" in r)) e.push(`${at}.data missing`);
        else {
          const p = jsonProblem(r.data, `${at}.data`);
          if (p) e.push(p);
        }
      });
    }
  }
  return e;
}

function validateFirmware(f: unknown, e: string[]) {
  if (!isObj(f)) return void e.push("firmware must be an object");
  if (!oneOf(BOARDS, f.board)) e.push(`firmware.board must be one of ${listText(BOARDS)}`);
  if (!Array.isArray(f.files)) return void e.push("firmware.files must be a list");
  if (f.files.length > LIMITS.firmwareFiles) e.push(`firmware has more than ${LIMITS.firmwareFiles} files`);
  const paths = new Set<string>();
  let total = 0;
  f.files.forEach((x: unknown, i: number) => {
    const at = `firmware.files[${i}]`;
    if (!isObj(x)) return void e.push(`${at} must be an object`);
    if (typeof x.path !== "string") e.push(`${at}.path missing`);
    else {
      const p = firmwarePathProblem(x.path);
      if (p) e.push(`${at}.path "${x.path}" ${p}`);
      else if (paths.has(x.path)) e.push(`firmware file "${x.path}" appears twice`);
      else paths.add(x.path);
    }
    if (typeof x.content !== "string") e.push(`${at}.content must be text`);
    else {
      total += x.content.length;
      if (x.content.length > LIMITS.firmwareFile) e.push(`${at} is larger than ${LIMITS.firmwareFile / 1000} kB`);
    }
    if (!oneOf(FIRMWARE_KINDS, x.kind)) e.push(`${at}.kind must be one of ${listText(FIRMWARE_KINDS)}`);
  });
  if (total > LIMITS.firmwareTotal) e.push(`firmware files total more than ${LIMITS.firmwareTotal / 1e6} MB`);
  if (f.activeFile !== undefined && (typeof f.activeFile !== "string" || !paths.has(f.activeFile))) e.push("firmware.activeFile must name one of the files");
}

// ---------- Canonical form ----------

/** Rebuilds a (validated) v3 project with known fields only, in canonical key order. */
export function canonical(d: ProjectV3): ProjectV3 {
  return {
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION_V3,
    id: d.id,
    name: d.name,
    ...(d.description !== undefined ? { description: d.description } : {}),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    generator: d.generator,
    category: d.category,
    difficulty: d.difficulty,
    tags: [...d.tags],
    favorite: d.favorite,
    notes: d.notes,
    circuit: d.circuit,
    ...(d.logic !== undefined ? { logic: d.logic } : {}),
    ...(d.firmware !== undefined ? { firmware: d.firmware } : {}),
    ...(d.analyses !== undefined ? { analyses: d.analyses } : {}),
    ...(d.instruments !== undefined ? { instruments: d.instruments } : {}),
    ...(d.results !== undefined ? { results: d.results } : {}),
    ...(d.pcb !== undefined ? { pcb: d.pcb } : {}),
  };
}

const KNOWN = new Set(["schema", "version", "id", "name", "description", "createdAt", "updatedAt", "generator", "category", "difficulty", "tags", "favorite", "notes", "circuit", "logic", "firmware", "analyses", "instruments", "results", "pcb"]);

// ---------- Construction and migration ----------

export const newProjectId = (now = new Date()) => `prj-${now.getTime().toString(36)}-${Math.floor(Math.random() * 46656).toString(36).padStart(3, "0")}`;

/** A best guess from the parts actually in the circuit: boards → embedded, logic ICs → digital, otherwise analog. */
export function inferCategory(c: CircuitDoc): Category {
  const groups = new Set(c.parts.map((p) => specOf(p.kind)?.group));
  const boards = groups.has("Boards");
  const logic = c.parts.some((p) => p.kind === "74hc00");
  const analog = c.parts.some((p) => {
    const g = specOf(p.kind)?.group;
    return g === "Passives" || g === "Semiconductors";
  });
  if (boards) return "embedded";
  if (logic && analog) return "mixed";
  if (logic) return "digital";
  return "analog";
}

export type NewProjectInit = {
  readonly name?: string;
  readonly circuit?: CircuitDoc;
  readonly category?: Category;
  readonly difficulty?: Difficulty;
  readonly tags?: ReadonlyArray<string>;
  readonly notes?: string;
  readonly description?: string;
  readonly id?: string;
};

export function newProjectV3(init: NewProjectInit = {}, now = new Date()): ProjectV3 {
  const t = now.toISOString();
  const circuit = init.circuit ?? emptyDoc();
  return canonical({
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION_V3,
    id: init.id ?? newProjectId(now),
    name: init.name?.trim() || "Untitled project",
    ...(init.description ? { description: init.description } : {}),
    createdAt: t,
    updatedAt: t,
    generator: "NEXUS",
    category: init.category ?? inferCategory(circuit),
    difficulty: init.difficulty ?? "beginner",
    tags: normaliseTags(init.tags ?? []),
    favorite: false,
    notes: init.notes ?? "",
    circuit,
  });
}

/** Trims, drops empties, de-duplicates case-insensitively and caps the list. */
export function normaliseTags(tags: ReadonlyArray<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const t = raw.trim().replace(/\s+/g, " ").slice(0, LIMITS.tag);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= LIMITS.tags) break;
  }
  return out;
}

/** v2 → v3. The circuit object is carried over untouched; library fields get neutral defaults. */
export function fromV2(p: ProjectV2, now = new Date()): { project: ProjectV3; notes: string[] } {
  const notes: string[] = [];
  const fix = (x: string, what: string) => {
    if (isDate(x)) return x;
    notes.push(`The ${what} date was unreadable and was set to the import time.`);
    return now.toISOString();
  };
  const name = p.name.trim() ? p.name.slice(0, LIMITS.name) : "Untitled circuit";
  return {
    notes,
    project: canonical({
      schema: PROJECT_SCHEMA,
      version: PROJECT_VERSION_V3,
      id: p.id,
      name,
      ...(typeof p.description === "string" ? { description: p.description.slice(0, LIMITS.description) } : {}),
      createdAt: fix(p.createdAt, "creation"),
      updatedAt: fix(p.updatedAt, "last-change"),
      generator: p.generator ?? "NEXUS Build",
      category: inferCategory(p.circuit),
      difficulty: "beginner",
      tags: [],
      favorite: false,
      notes: "",
      circuit: p.circuit,
    }),
  };
}

/** v3 → the v2 shape the Build editor and its library read (circuit and identity only). */
export function toV2(p: ProjectV3): ProjectV2 {
  return {
    schema: PROJECT_SCHEMA,
    version: 2,
    id: p.id,
    name: p.name,
    ...(p.description !== undefined ? { description: p.description } : {}),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    generator: p.generator,
    circuit: p.circuit,
  };
}

// ---------- Parsing (files and stored entries) ----------

export type ParseOutcome =
  | { readonly ok: true; readonly project: ProjectV3; readonly notes: ReadonlyArray<string>; readonly from: 1 | 2 | 3 }
  | { readonly ok: false; readonly errors: ReadonlyArray<string> };

/** Validates (and migrates v1/v2) an already-parsed project object. */
export function parseProjectData(d: unknown, now = new Date()): ParseOutcome {
  if (!isObj(d)) return { ok: false, errors: ["The file is not a JSON object"] };
  if (d.schema !== PROJECT_SCHEMA) return { ok: false, errors: [`Not a NEXUS project (schema is ${JSON.stringify(d.schema) ?? "missing"}, expected "${PROJECT_SCHEMA}")`] };
  if (typeof d.version !== "number" || !Number.isFinite(d.version)) return { ok: false, errors: ["Missing project version"] };
  if (d.version > PROJECT_VERSION_V3) return { ok: false, errors: [`This project was saved by a newer NEXUS (version ${d.version}); this app reads up to version ${PROJECT_VERSION_V3}. Update NEXUS to open it.`] };
  if (d.version === 1) {
    const m = migrateV1(d);
    if (!m.ok) return m;
    const v3 = fromV2(m.project, now);
    return { ok: true, project: v3.project, notes: [...m.notes, ...v3.notes, "Upgraded to project version 3."], from: 1 };
  }
  if (d.version === 2) {
    const errors: string[] = [];
    if (typeof d.id !== "string" || !d.id) errors.push("Project id missing");
    if (typeof d.name !== "string") errors.push("Project name missing");
    if (typeof d.createdAt !== "string" || typeof d.updatedAt !== "string") errors.push("Project timestamps missing");
    errors.push(...validateCircuitDoc(d.circuit));
    if (errors.length) return { ok: false, errors };
    const v3 = fromV2(d as unknown as ProjectV2, now);
    return { ok: true, project: v3.project, notes: [...v3.notes, "Upgraded from project version 2 to 3; the circuit is unchanged."], from: 2 };
  }
  if (d.version !== PROJECT_VERSION_V3) return { ok: false, errors: [`Unsupported project version ${d.version}`] };
  const errors = validateProjectV3(d);
  if (errors.length) return { ok: false, errors };
  const unknown = Object.keys(d).filter((k) => !KNOWN.has(k));
  return { ok: true, project: canonical(d as unknown as ProjectV3), notes: unknown.length ? [`Ignored unknown fields: ${unknown.join(", ")}.`] : [], from: 3 };
}

/** Parses a project file's text. Never throws. */
export function parseProjectFile(text: string, now = new Date()): ParseOutcome {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`Not valid JSON: ${(err as Error).message}`] };
  }
  return parseProjectData(d, now);
}

// ---------- Saved results ----------

export type ResultStatus = "current" | "stale";

/** The electrical key of a project's circuit now (what results are checked against). */
export const circuitKey = (p: Pick<ProjectV3, "circuit">) => electricalKey(p.circuit);

/** A saved result is current only when the circuit's electrical key still matches the key it was saved with. */
export function resultStatus(p: Pick<ProjectV3, "circuit">, r: SavedResult, key = circuitKey(p)): ResultStatus {
  return r.electricalKey === key ? "current" : "stale";
}

export function resultsWithStatus(p: ProjectV3): Array<SavedResult & { readonly status: ResultStatus }> {
  if (!p.results?.length) return [];
  const key = circuitKey(p);
  return p.results.map((r) => ({ ...r, status: resultStatus(p, r, key) }));
}

/** Only results that belong to the circuit as it is now. */
export const currentResults = (p: ProjectV3): SavedResult[] => resultsWithStatus(p).filter((r) => r.status === "current").map(({ status: _s, ...r }) => r);

/** Stores (or replaces) the result of one analysis, stamped with the circuit's electrical key now. */
export function withResult(p: ProjectV3, kind: AnalysisKind, data: unknown, now = new Date()): ProjectV3 {
  const r: SavedResult = { kind, electricalKey: circuitKey(p), savedAt: now.toISOString(), data };
  return canonical({ ...p, results: [...(p.results ?? []).filter((x) => x.kind !== kind), r] });
}

/** Drops results that no longer match the circuit. */
export function pruneStaleResults(p: ProjectV3): ProjectV3 {
  if (!p.results) return p;
  const cur = currentResults(p);
  const { results: _r, ...rest } = p;
  return canonical(cur.length ? { ...rest, results: cur } : (rest as ProjectV3));
}

// ---------- Exports ----------

export const exportProjectV3Json = (p: ProjectV3): string => JSON.stringify(canonical(p), null, 2) + "\n";

export const fileSlug = (s: string) => s.trim().replace(/[^\w\-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "project";

export const projectFileName = (p: Pick<ProjectV3, "name">) => `${fileSlug(p.name)}.nexus.json`;

export type ExportFile = { readonly filename: string; readonly content: string; readonly mime: string };

const FW_MIME: Readonly<Record<FirmwareKind, string>> = { source: "text/plain", hex: "application/octet-stream", note: "text/markdown" };

/** Each firmware file as its own download (folders flattened to "a__b.ino" because downloads cannot create folders). */
export function firmwareExports(p: ProjectV3): ExportFile[] {
  if (!p.firmware) return [];
  return p.firmware.files.map((f) => ({ filename: f.path.replace(/\//g, "__"), content: f.content, mime: FW_MIME[f.kind] }));
}

/** All firmware files in one JSON bundle (no zip support in the browser without a dependency). */
export function firmwareBundle(p: ProjectV3, now = new Date()): ExportFile | null {
  if (!p.firmware) return null;
  const body = {
    schema: "nexus.firmware-bundle",
    version: 1,
    exportedAt: now.toISOString(),
    project: { id: p.id, name: p.name },
    board: p.firmware.board,
    ...(p.firmware.activeFile ? { activeFile: p.firmware.activeFile } : {}),
    files: p.firmware.files,
  };
  return { filename: `${fileSlug(p.name)}.firmware.json`, content: JSON.stringify(body, null, 2) + "\n", mime: "application/json" };
}

/** The notes as a Markdown file (titled with the project name unless the notes already open with a heading). */
export function notesMarkdown(p: ProjectV3): ExportFile {
  const body = p.notes.trim();
  const content = /^#\s/.test(body) ? `${body}\n` : `# ${p.name}\n\n${body}${body ? "\n" : ""}`;
  return { filename: `${fileSlug(p.name)}.notes.md`, content, mime: "text/markdown" };
}

/** Analysis and instrument configuration as JSON, with the electrical key of the circuit it was set up for. */
export function simConfigExport(p: ProjectV3, now = new Date()): ExportFile | null {
  if (!p.analyses && !p.instruments) return null;
  const body = {
    schema: "nexus.sim-config",
    version: 1,
    exportedAt: now.toISOString(),
    project: { id: p.id, name: p.name },
    electricalKey: circuitKey(p),
    analyses: p.analyses ?? {},
    instruments: p.instruments ?? {},
  };
  return { filename: `${fileSlug(p.name)}.sim-config.json`, content: JSON.stringify(body, null, 2) + "\n", mime: "application/json" };
}

/** A short, human summary of what is in a project (for cards and lists). */
export function projectSummary(p: ProjectV3): { parts: number; wires: number; firmwareFiles: number; hasLogic: boolean; results: number } {
  return {
    parts: p.circuit.parts.filter((x) => x.kind !== "ground" && specOf(x.kind)?.sim !== "annotation").length,
    wires: p.circuit.links.filter((l) => l.kind === "wire").length,
    firmwareFiles: p.firmware?.files.length ?? 0,
    hasLogic: p.logic !== undefined,
    results: p.results?.length ?? 0,
  };
}
