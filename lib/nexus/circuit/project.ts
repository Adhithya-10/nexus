// NEXUS project documents (schema nexus.project v2), import validation, v1 migration, bill of materials and local
// persistence (saved projects library + autosave for recovery).
//
// v2 file:
//   { "schema": "nexus.project", "version": 2, "id", "name", "description"?, "createdAt", "updatedAt",
//     "generator": "NEXUS Build", "circuit": <nexus.circuit v2> }
// v1 files (Cycle 1 netlist exports) are migrated on import: their parts and nets become parts and links, with an
// automatic schematic layout. Unknown library parts become design-only boxes rather than being dropped.
// v3 files (the full project format, lib/nexus/projects/format.ts) are read here as their circuit and identity, so
// the Build editor can open a file exported from the Project Hub. The Hub's own library (lib/nexus/projects/library.ts)
// mirrors every project into the LIBRARY store below and picks up the editor's saves from it.

import { holeById } from "./board.ts";
import { CIRCUIT_SCHEMA, CIRCUIT_VERSION, emptyDoc, type CircuitDoc, type End, type Link, type Part } from "./model.ts";
import { addPart, addWire, freeSchSlot } from "./edit.ts";
import { checkParam, specOf, PART_SPECS } from "./parts.ts";
import { read, write, type StorageLike, type StoreSpec } from "../storage.ts";

export const PROJECT_SCHEMA = "nexus.project" as const;
export const PROJECT_VERSION_V2 = 2 as const;
/** The newest project file version this app reads (v3: lib/nexus/projects/format.ts). */
export const PROJECT_VERSION_LATEST = 3 as const;

export type ProjectV2 = {
  readonly schema: typeof PROJECT_SCHEMA;
  readonly version: typeof PROJECT_VERSION_V2;
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly generator?: string;
  readonly circuit: CircuitDoc;
};

export function newProjectV2(name = "Untitled circuit", circuit: CircuitDoc = emptyDoc(), now = new Date(), id?: string): ProjectV2 {
  const t = now.toISOString();
  return {
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION_V2,
    id: id ?? `prj-${now.getTime().toString(36)}-${Math.floor(Math.random() * 46656).toString(36)}`,
    name,
    createdAt: t,
    updatedAt: t,
    generator: "NEXUS Build",
    circuit,
  };
}

export const exportProjectJson = (p: ProjectV2): string => JSON.stringify(p, null, 2);

export type ImportOutcome = { readonly ok: true; readonly project: ProjectV2; readonly notes: ReadonlyArray<string> } | { readonly ok: false; readonly errors: ReadonlyArray<string> };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isRot = (x: unknown) => x === 0 || x === 90 || x === 180 || x === 270;
const isPt = (x: unknown) => Array.isArray(x) && x.length === 2 && isNum(x[0]) && isNum(x[1]);

/** Size limits for an imported circuit: well above what an 830-hole breadboard holds, low enough that a crafted file
 *  cannot stall the editor or the solvers. */
export const CIRCUIT_LIMITS = { parts: 400, links: 2000, nodes: 2000 } as const;

/** Deep validation of a v2 circuit. Returns the list of problems (empty when valid). */
export function validateCircuitDoc(c: unknown): string[] {
  const e: string[] = [];
  if (!isObj(c)) return ["circuit is not an object"];
  if (c.schema !== CIRCUIT_SCHEMA) e.push(`circuit.schema must be "${CIRCUIT_SCHEMA}"`);
  if (c.version !== CIRCUIT_VERSION) e.push(`circuit.version must be ${CIRCUIT_VERSION}`);
  if (!Array.isArray(c.parts) || !Array.isArray(c.links) || !Array.isArray(c.nodes)) return [...e, "circuit needs parts, links and nodes arrays"];
  const over = (["parts", "links", "nodes"] as const).filter((k) => (c[k] as unknown[]).length > CIRCUIT_LIMITS[k]);
  if (over.length) return [...e, ...over.map((k) => `circuit has ${(c[k] as unknown[]).length} ${k === "links" ? "wires" : k}; NEXUS opens at most ${CIRCUIT_LIMITS[k]}`)];
  if (!isObj(c.board) || c.board.kind !== "830" || typeof c.board.splitRails !== "boolean") e.push("circuit.board must be { kind: \"830\", splitRails: boolean }");
  const ids = new Set<string>();
  const refs = new Set<string>();
  const pins = new Map<string, Set<string>>();
  c.parts.forEach((p: unknown, i: number) => {
    const at = `parts[${i}]`;
    if (!isObj(p)) return e.push(`${at} is not an object`);
    if (typeof p.id !== "string" || !p.id) e.push(`${at}.id missing`);
    else if (ids.has(p.id)) e.push(`${at}.id "${p.id}" is duplicated`);
    else ids.add(p.id);
    if (typeof p.ref !== "string" || !p.ref) e.push(`${at}.ref missing`);
    else if (refs.has(p.ref)) e.push(`reference ${p.ref} is used twice`);
    else refs.add(p.ref);
    const spec = typeof p.kind === "string" ? specOf(p.kind) : undefined;
    if (!spec) return e.push(`${at}.kind "${String(p.kind)}" is not a known part`);
    pins.set(String(p.id), new Set(spec.pins.map((x) => x.id)));
    if (!isObj(p.params)) e.push(`${at}.params must be an object`);
    else
      for (const ps of spec.params) {
        const v = p.params[ps.key];
        if (v === undefined) continue; // defaults apply
        const m = checkParam(ps, v as never);
        if (m) e.push(`${p.ref ?? at}: ${m}`);
      }
    if (!isObj(p.sch) || !isNum(p.sch.x) || !isNum(p.sch.y) || !isRot(p.sch.rot)) e.push(`${at}.sch must be { x, y, rot }`);
    if (p.bb !== undefined && (!isObj(p.bb) || !isNum(p.bb.x) || !isNum(p.bb.y) || !isRot(p.bb.rot))) e.push(`${at}.bb must be { x, y, rot }`);
  });
  const nodeIds = new Set<string>();
  c.nodes.forEach((n: unknown, i: number) => {
    if (!isObj(n) || typeof n.id !== "string" || !isNum(n.x) || !isNum(n.y)) e.push(`nodes[${i}] must be { id, x, y }`);
    else if (ids.has(n.id) || nodeIds.has(n.id)) e.push(`nodes[${i}].id "${n.id}" is duplicated`);
    else nodeIds.add(n.id);
  });
  const holes = new Set<string>();
  const checkEnd = (x: unknown, at: string) => {
    if (!isObj(x)) return e.push(`${at} is not an endpoint`);
    if (x.t === "pin") {
      if (!pins.has(String(x.part))) e.push(`${at} refers to missing part "${String(x.part)}"`);
      else if (!pins.get(String(x.part))!.has(String(x.pin))) e.push(`${at} refers to missing pin "${String(x.pin)}"`);
    } else if (x.t === "hole") {
      if (typeof x.hole !== "string" || !holeById(x.hole)) e.push(`${at} refers to unknown hole "${String(x.hole)}"`);
      else if (holes.has(x.hole)) e.push(`hole ${x.hole} is used twice`);
      else holes.add(x.hole);
    } else if (x.t === "node") {
      if (!nodeIds.has(String(x.node))) e.push(`${at} refers to missing junction "${String(x.node)}"`);
    } else e.push(`${at}.t must be pin, hole or node`);
  };
  const linkIds = new Set<string>();
  c.links.forEach((l: unknown, i: number) => {
    const at = `links[${i}]`;
    if (!isObj(l)) return e.push(`${at} is not an object`);
    if (typeof l.id !== "string" || !l.id || linkIds.has(l.id) || ids.has(l.id)) e.push(`${at}.id missing or duplicated`);
    else linkIds.add(l.id);
    if (l.kind !== "wire" && l.kind !== "seat") e.push(`${at}.kind must be wire or seat`);
    checkEnd(l.a, `${at}.a`);
    checkEnd(l.b, `${at}.b`);
    if (l.sch !== undefined && (!isObj(l.sch) || !Array.isArray(l.sch.points) || !l.sch.points.every(isPt))) e.push(`${at}.sch.points must be [x, y] pairs`);
    if (l.bb !== undefined && (!isObj(l.bb) || typeof l.bb.colour !== "string" || (l.bb.points !== undefined && (!Array.isArray(l.bb.points) || !l.bb.points.every(isPt)))))
      e.push(`${at}.bb must be { colour, points? }`);
  });
  return e;
}

/** Parses, validates and (for v1) migrates a project file. Never throws; never returns a partially valid project. */
export function importProjectJson(text: string): ImportOutcome {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`Not valid JSON: ${(err as Error).message}`] };
  }
  if (!isObj(d)) return { ok: false, errors: ["The file is not a JSON object"] };
  if (d.schema !== PROJECT_SCHEMA) return { ok: false, errors: [`Not a NEXUS project (schema is ${JSON.stringify(d.schema)}, expected "${PROJECT_SCHEMA}")`] };
  if (!isNum(d.version)) return { ok: false, errors: ["Missing project version"] };
  if (d.version > PROJECT_VERSION_LATEST) return { ok: false, errors: [`This project was saved by a newer NEXUS (version ${d.version}); this app reads up to version ${PROJECT_VERSION_LATEST}.`] };
  if (d.version === 1) return migrateV1(d);
  if (d.version !== 2 && d.version !== 3) return { ok: false, errors: [`Unsupported project version ${d.version}`] };
  const errors: string[] = [];
  if (typeof d.id !== "string" || !d.id) errors.push("Project id missing");
  if (typeof d.name !== "string") errors.push("Project name missing");
  if (typeof d.createdAt !== "string" || typeof d.updatedAt !== "string") errors.push("Project timestamps missing");
  errors.push(...validateCircuitDoc(d.circuit));
  if (errors.length) return { ok: false, errors };
  if (d.version === 3) {
    // A full v3 project (lib/nexus/projects/format.ts): the editor takes its circuit and identity. Complete
    // validation of the v3-only fields happens in the Project Hub, which keeps them.
    const v2: ProjectV2 = {
      schema: PROJECT_SCHEMA,
      version: PROJECT_VERSION_V2,
      id: d.id as string,
      name: d.name as string,
      ...(typeof d.description === "string" ? { description: d.description } : {}),
      createdAt: d.createdAt as string,
      updatedAt: d.updatedAt as string,
      generator: typeof d.generator === "string" ? d.generator : "NEXUS",
      circuit: d.circuit as CircuitDoc,
    };
    return { ok: true, project: v2, notes: ["Opened the circuit of a version 3 project file. Its notes, tags, firmware and saved analyses are not edited here: import the file in the Project Hub to keep them."] };
  }
  return { ok: true, project: d as unknown as ProjectV2, notes: [] };
}

const V1_KIND: Readonly<Record<string, string>> = {
  resistor: "resistor",
  capacitor: "capacitor",
  inductor: "inductor",
  led: "led",
  diode: "diode",
  "bjt-2n3904": "npn",
  "mosfet-2n7000": "nmos",
  "timer-ne555": "ne555",
  "logic-74hc00": "74hc00",
  "arduino-uno-r3": "arduino-uno",
  "esp32-devkitc-v4": "esp32",
};

/** v1 (Cycle 1 netlist) → v2. Nets become chains of schematic-unrouted links; layout is automatic. */
export function migrateV1(d: Record<string, unknown>): ImportOutcome {
  const circuits = d.circuits;
  if (!Array.isArray(circuits) || circuits.length === 0) return { ok: false, errors: ["Version 1 project has no circuits"] };
  const c = circuits[0] as Record<string, unknown>;
  if (!Array.isArray(c.instances) || !Array.isArray(c.nets)) return { ok: false, errors: ["Version 1 circuit is malformed"] };
  const notes: string[] = ["Migrated from project version 1: schematic positions were laid out automatically."];
  if (circuits.length > 1) notes.push(`Only the first of ${circuits.length} circuits was imported.`);
  let doc = emptyDoc();
  const idOf = new Map<string, string>();
  for (const inst of c.instances as Array<Record<string, unknown>>) {
    const kind = V1_KIND[String(inst.component)];
    if (!kind) return { ok: false, errors: [`Version 1 part ${String(inst.ref)} uses "${String(inst.component)}", which the editor cannot represent`] };
    const params: Record<string, number | string | boolean> = {};
    const p = isObj(inst.params) ? inst.params : {};
    if (kind === "resistor" && isNum(p.resistance)) params.resistance = p.resistance;
    if (kind === "capacitor" && isNum(p.capacitance)) params.capacitance = p.capacitance;
    if (kind === "inductor" && isNum(p.inductance)) params.inductance = p.inductance;
    if (kind === "led" && typeof p.colour === "string" && ["red", "yellow", "green", "blue", "white"].includes(p.colour)) params.colour = p.colour;
    const r = addPart(doc, kind, { ref: String(inst.ref), params, sch: freeSchSlot(doc, kind) });
    if (!r.ok) return { ok: false, errors: [r.message ?? "Could not migrate a part"] };
    doc = r.doc;
    idOf.set(String(inst.ref), r.id!);
  }
  for (const net of c.nets as Array<Record<string, unknown>>) {
    const nodes = (Array.isArray(net.nodes) ? net.nodes : []) as Array<Record<string, unknown>>;
    for (let i = 1; i < nodes.length; i++) {
      const a = idOf.get(String(nodes[i - 1].ref));
      const b = idOf.get(String(nodes[i].ref));
      if (!a || !b) return { ok: false, errors: [`Net ${String(net.id)} refers to an unknown part`] };
      const r = addWire(doc, { t: "pin", part: a, pin: String(nodes[i - 1].terminal) }, { t: "pin", part: b, pin: String(nodes[i].terminal) }, { sch: { points: [] } });
      if (!r.ok) return { ok: false, errors: [`Net ${String(net.id)}: ${r.message}`] };
      doc = r.doc;
    }
  }
  if (c.ground !== undefined) {
    const gnet = (c.nets as Array<Record<string, unknown>>).find((n) => n.id === c.ground);
    const first = gnet && Array.isArray(gnet.nodes) ? (gnet.nodes[0] as Record<string, unknown>) : undefined;
    if (first) {
      const g = addPart(doc, "ground", {});
      doc = g.doc;
      doc = addWire(doc, { t: "pin", part: g.id!, pin: "gnd" }, { t: "pin", part: idOf.get(String(first.ref))!, pin: String(first.terminal) }, { sch: { points: [] } }).doc;
    }
  }
  const errs = validateCircuitDoc(doc);
  if (errs.length) return { ok: false, errors: errs };
  const now = new Date();
  return {
    ok: true,
    notes,
    project: {
      schema: PROJECT_SCHEMA,
      version: PROJECT_VERSION_V2,
      id: typeof d.id === "string" ? d.id : `prj-${now.getTime().toString(36)}`,
      name: typeof d.name === "string" ? d.name : "Imported circuit",
      createdAt: typeof d.createdAt === "string" ? d.createdAt : now.toISOString(),
      updatedAt: now.toISOString(),
      generator: "NEXUS Build",
      circuit: doc,
    },
  };
}

// ---------- Bill of materials ----------

export type BomRow = { readonly qty: number; readonly refs: ReadonlyArray<string>; readonly part: string; readonly value: string; readonly library: string; readonly simulation: string };

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function valueText(p: Part): string {
  const s = specOf(p.kind);
  if (!s) return "";
  return s.params
    .filter((ps) => ps.key !== "position" && ps.key !== "closed")
    .map((ps) => {
      const v = p.params[ps.key] ?? ps.default;
      if (ps.kind === "number") return `${engNumber(Number(v))}${ps.unit ?? ""}`;
      if (ps.kind === "enum") return ps.options?.find((o) => o.v === v)?.label.split(" · ")[0] ?? String(v);
      return String(v);
    })
    .join(" ");
}

/** 4700 → "4.7k", 1e-6 → "1µ" (engineering notation, up to 4 significant digits). */
export function engNumber(v: number): string {
  if (v === 0) return "0";
  const pre: Array<[number, string]> = [
    [1e9, "G"],
    [1e6, "M"],
    [1e3, "k"],
    [1, ""],
    [1e-3, "m"],
    [1e-6, "µ"],
    [1e-9, "n"],
    [1e-12, "p"],
  ];
  const a = Math.abs(v);
  const [f, s] = pre.find(([f]) => a >= f * 0.9999999) ?? pre[pre.length - 1];
  return `${Number((v / f).toPrecision(4))}${s}`;
}

export function bomRows(doc: CircuitDoc): BomRow[] {
  const groups = new Map<string, { p: Part; refs: string[] }>();
  for (const p of doc.parts) {
    const s = specOf(p.kind);
    if (!s || s.sim === "annotation" || p.kind === "ground") continue;
    const k = `${p.kind}|${valueText(p)}`;
    const g = groups.get(k) ?? { p, refs: [] };
    g.refs.push(p.ref);
    groups.set(k, g);
  }
  const rows: BomRow[] = [...groups.values()]
    .map(({ p, refs }) => {
      const s = specOf(p.kind)!;
      return {
        qty: refs.length,
        refs: refs.sort(natural),
        part: s.name,
        value: valueText(p),
        library: s.component ?? "",
        simulation: s.sim === "supported" ? "DC model" : "design-only",
      };
    })
    .sort((a, b) => natural(a.refs[0], b.refs[0]));
  const jumpers = doc.links.filter((l) => l.kind === "wire" && l.bb);
  if (jumpers.length) {
    const byColour = new Map<string, number>();
    for (const j of jumpers) byColour.set(j.bb!.colour, (byColour.get(j.bb!.colour) ?? 0) + 1);
    rows.push({ qty: jumpers.length, refs: [], part: "Jumper wire", value: [...byColour].map(([c, n]) => `${n}× ${WIRE_COLOUR_NAMES[c] ?? c}`).join(", "), library: "", simulation: "ideal 0 Ω" });
  }
  if (doc.parts.some((p) => p.bb) || jumpers.length) rows.push({ qty: 1, refs: [], part: "Solderless breadboard, 830 points", value: doc.board.splitRails ? "split rails" : "continuous rails", library: "", simulation: "ideal connections" });
  return rows;
}

const csvCell = (s: string | number) => {
  const t = String(s);
  return /[",\r\n]/.test(t) || /^\s|\s$/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** RFC 4180 CSV (CRLF line ends, quoted where needed). */
export function bomCsv(doc: CircuitDoc): string {
  const rows = bomRows(doc);
  const lines = [["Qty", "References", "Part", "Value", "Library id", "Simulation"], ...rows.map((r) => [r.qty, r.refs.join(" "), r.part, r.value, r.library, r.simulation])];
  return lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export const WIRE_COLOURS: ReadonlyArray<{ readonly v: string; readonly name: string }> = [
  { v: "#e5484d", name: "red" },
  { v: "#3b82f6", name: "blue" },
  { v: "#1f2937", name: "black" },
  { v: "#22c55e", name: "green" },
  { v: "#f5c542", name: "yellow" },
  { v: "#f97316", name: "orange" },
  { v: "#a855f7", name: "purple" },
  { v: "#e5e7eb", name: "white" },
];
export const WIRE_COLOUR_NAMES: Readonly<Record<string, string>> = Object.fromEntries(WIRE_COLOURS.map((c) => [c.v, c.name]));

// ---------- Local persistence ----------

export type SavedLibrary = { readonly projects: Readonly<Record<string, ProjectV2>> };
export type Autosave = { readonly project: ProjectV2; readonly savedAt: string; /** Saved to the library since the last edit? */ readonly clean: boolean } | null;

const validProject = (x: unknown): x is ProjectV2 => isObj(x) && x.schema === PROJECT_SCHEMA && x.version === 2 && typeof x.id === "string" && typeof x.name === "string" && validateCircuitDoc(x.circuit).length === 0;

export const LIBRARY: StoreSpec<SavedLibrary> = {
  key: "nexus.build.library",
  version: 1,
  fallback: { projects: {} },
  validate: (d) => {
    if (!isObj(d) || !isObj(d.projects)) return undefined;
    // Keep every valid project; drop (only) corrupt entries rather than losing the whole library.
    const projects: Record<string, ProjectV2> = {};
    for (const [k, v] of Object.entries(d.projects)) if (validProject(v)) projects[k] = v;
    return { projects };
  },
};

export const AUTOSAVE: StoreSpec<Autosave> = {
  key: "nexus.build.autosave",
  version: 1,
  fallback: null,
  validate: (d) => {
    if (d === null) return null;
    if (!isObj(d) || !validProject(d.project) || typeof d.savedAt !== "string" || typeof d.clean !== "boolean") return undefined;
    return { project: d.project, savedAt: d.savedAt, clean: d.clean };
  },
};

export function saveToLibrary(storage: StorageLike | undefined, p: ProjectV2, now = new Date()): ProjectV2 {
  const saved = { ...p, updatedAt: now.toISOString() };
  const lib = read(LIBRARY, storage);
  write(LIBRARY, storage, { projects: { ...lib.projects, [p.id]: saved } });
  return saved;
}

export function deleteFromLibrary(storage: StorageLike | undefined, id: string) {
  const lib = read(LIBRARY, storage);
  const { [id]: _, ...rest } = lib.projects;
  write(LIBRARY, storage, { projects: rest });
}

export const listLibrary = (storage: StorageLike | undefined): ProjectV2[] =>
  Object.values(read(LIBRARY, storage).projects).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

export const readAutosave = (storage: StorageLike | undefined): Autosave => read(AUTOSAVE, storage);
export const writeAutosave = (storage: StorageLike | undefined, a: Autosave) => write(AUTOSAVE, storage, a);

export type { End, Link };
export const PART_KINDS = PART_SPECS.map((s) => s.kind);
