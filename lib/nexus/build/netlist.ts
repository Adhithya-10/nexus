// Build foundation: electrical rule checks (ERC), bill of materials (BOM), versioned project import/export and
// reference circuits. Operates on the shared netlist model (lib/nexus/models.ts) so the future breadboard, schematic and
// PCB editors, the MNA solver and a SPICE exporter all read the same document.

import {
  emptyCircuit,
  validateCircuit,
  type Circuit,
  type ComponentDefinition,
  type ComponentId,
  type Project,
} from "../models.ts";

export type Lookup = (id: ComponentId) => ComponentDefinition | undefined;

// ---------- ERC ----------

export type ErcSeverity = "error" | "warning" | "info";
export type ErcFinding = { readonly severity: ErcSeverity; readonly code: string; readonly message: string; readonly refs: ReadonlyArray<string> };

const isPassive2 = (def: ComponentDefinition | undefined) => !!def && def.category === "passive";

/**
 * Electrical rule checks on a netlist. Structural errors first (validateCircuit), then:
 * - E-DUP: a terminal appears in more than one net (they are really one node).
 * - E-SHORT: a net joins a power terminal and a ground terminal (supply short).
 * - E-PWR: a net joins two different power outputs (e.g. 5V and 3V3).
 * - W-LED: an LED shares a net directly with a power or output pin, with no resistor in that net.
 * - W-FLOAT: a passive two-terminal part with a terminal on no net.
 * - W-GND: no ground net declared.
 * Educational subset; a full ERC needs pin-type matrices per part (Phase 5).
 */
export function erc(c: Circuit, lookup: Lookup): ErcFinding[] {
  const out: ErcFinding[] = validateCircuit(c, lookup).map((m) => ({ severity: "error" as const, code: "E-STRUCT", message: m, refs: [] }));
  const defOf = new Map(c.instances.map((i) => [i.ref, lookup(i.component)]));
  const kindOf = (ref: string, terminal: string) => defOf.get(ref)?.terminals.find((t) => t.id === terminal)?.kind;
  const nameOf = (ref: string, terminal: string) => defOf.get(ref)?.terminals.find((t) => t.id === terminal)?.name ?? terminal;

  const seen = new Map<string, string>();
  for (const net of c.nets) {
    for (const n of net.nodes) {
      const key = `${n.ref}.${n.terminal}`;
      const prev = seen.get(key);
      if (prev !== undefined && prev !== net.id) out.push({ severity: "error", code: "E-DUP", message: `${key} is on two nets (${prev}, ${net.id}); merge them`, refs: [n.ref] });
      seen.set(key, net.id);
    }
  }

  for (const net of c.nets) {
    const label = net.name ?? net.id;
    const power = net.nodes.filter((n) => kindOf(n.ref, n.terminal) === "power");
    const ground = net.nodes.filter((n) => kindOf(n.ref, n.terminal) === "ground");
    if (power.length > 0 && ground.length > 0) {
      out.push({ severity: "error", code: "E-SHORT", message: `Net ${label} connects ${power.map((p) => `${p.ref}.${nameOf(p.ref, p.terminal)}`).join(", ")} directly to ground`, refs: [...power, ...ground].map((n) => n.ref) });
    }
    const powerNames = new Set(power.map((p) => nameOf(p.ref, p.terminal).replace(/_\d+$/, "")));
    if (powerNames.size > 1) out.push({ severity: "error", code: "E-PWR", message: `Net ${label} ties different supplies together (${[...powerNames].join(", ")})`, refs: power.map((n) => n.ref) });

    const leds = net.nodes.filter((n) => defOf.get(n.ref)?.id === "led");
    const drivers = net.nodes.filter((n) => {
      const k = kindOf(n.ref, n.terminal);
      return k === "power" || k === "output" || k === "bidirectional";
    });
    const hasResistor = net.nodes.some((n) => defOf.get(n.ref)?.id === "resistor");
    if (leds.length > 0 && drivers.length > 0 && !hasResistor) {
      out.push({ severity: "warning", code: "W-LED", message: `LED ${leds.map((l) => l.ref).join(", ")} is driven from ${drivers.map((d) => `${d.ref}.${nameOf(d.ref, d.terminal)}`).join(", ")} with no current-limiting resistor`, refs: leds.map((l) => l.ref) });
    }
  }

  for (const inst of c.instances) {
    const def = defOf.get(inst.ref);
    if (!isPassive2(def) && def?.id !== "led" && def?.id !== "diode") continue;
    for (const t of def?.terminals ?? []) {
      if (!seen.has(`${inst.ref}.${t.id}`)) out.push({ severity: "warning", code: "W-FLOAT", message: `${inst.ref} terminal ${t.name} is unconnected`, refs: [inst.ref] });
    }
  }
  if (c.ground === undefined) out.push({ severity: "info", code: "W-GND", message: "No ground net declared; analysis needs a reference node", refs: [] });
  return out;
}

// ---------- BOM ----------

export type BomLine = { readonly component: ComponentId; readonly name: string; readonly value: string; readonly refs: ReadonlyArray<string>; readonly quantity: number };

const formatParams = (p: Readonly<Record<string, number | string | boolean>>) =>
  Object.keys(p)
    .sort()
    .map((k) => `${k}=${p[k]}`)
    .join(", ");

/** Groups identical parts (same component and parameters) into BOM lines, sorted by reference designator. */
export function bom(c: Circuit, lookup: Lookup): BomLine[] {
  const groups = new Map<string, { component: ComponentId; value: string; refs: string[] }>();
  for (const inst of c.instances) {
    const value = formatParams(inst.params);
    const key = `${inst.component}|${value}`;
    const g = groups.get(key) ?? { component: inst.component, value, refs: [] };
    g.refs.push(inst.ref);
    groups.set(key, g);
  }
  const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  return [...groups.values()]
    .map((g) => ({ component: g.component, name: lookup(g.component)?.name ?? g.component, value: g.value, refs: g.refs.sort(natural), quantity: g.refs.length }))
    .sort((a, b) => natural(a.refs[0], b.refs[0]));
}

// ---------- Project documents ----------

export const PROJECT_VERSION = 1;

export function newProject(id: string, name: string, now = new Date()): Project {
  return { schema: "nexus.project", version: 1, id, name, createdAt: now.toISOString(), updatedAt: now.toISOString(), circuits: [emptyCircuit(`${id}-main`, "Main")] };
}

export const exportProject = (p: Project): string => JSON.stringify(p, null, 2);

export type ImportResult = { readonly ok: true; readonly project: Project } | { readonly ok: false; readonly error: string };

/** Parses and checks a project file. Rejects unknown schemas and future versions instead of guessing. */
export function importProject(json: string): ImportResult {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return { ok: false, error: "Not valid JSON" };
  }
  if (typeof d !== "object" || d === null) return { ok: false, error: "Not a project object" };
  const o = d as Record<string, unknown>;
  if (o.schema !== "nexus.project") return { ok: false, error: "Not a NEXUS project (schema)" };
  if (typeof o.version !== "number") return { ok: false, error: "Missing version" };
  if (o.version > PROJECT_VERSION) return { ok: false, error: `Project version ${o.version} is newer than this app supports (${PROJECT_VERSION})` };
  if (typeof o.id !== "string" || typeof o.name !== "string" || !Array.isArray(o.circuits)) return { ok: false, error: "Project is missing id, name or circuits" };
  for (const c of o.circuits as unknown[]) {
    const cc = c as Record<string, unknown>;
    if (cc?.schema !== "nexus.circuit" || !Array.isArray(cc.instances) || !Array.isArray(cc.nets)) return { ok: false, error: "A circuit in the project is malformed" };
  }
  return { ok: true, project: d as Project };
}

// ---------- Reference circuits ----------

export const REFERENCE_CIRCUITS: ReadonlyArray<{ circuit: Circuit; blurb: string }> = [
  {
    blurb: "Uno R3 pin D13 drives an LED through a 330 Ω resistor. Passes every check.",
    circuit: {
      schema: "nexus.circuit",
      version: 1,
      id: "uno-blink",
      name: "Uno blink (D13 + LED)",
      instances: [
        { ref: "U1", component: "arduino-uno-r3", params: {} },
        { ref: "R1", component: "resistor", params: { resistance: 330 } },
        { ref: "D1", component: "led", params: { colour: "red" } },
      ],
      nets: [
        { id: "n-d13", name: "D13", nodes: [{ ref: "U1", terminal: "D13" }, { ref: "R1", terminal: "1" }] },
        { id: "n-led", name: "LED_A", nodes: [{ ref: "R1", terminal: "2" }, { ref: "D1", terminal: "anode" }] },
        { id: "gnd", name: "GND", nodes: [{ ref: "D1", terminal: "cathode" }, { ref: "U1", terminal: "GND_3" }] },
      ],
      ground: "gnd",
    },
  },
  {
    blurb: "The same LED wired straight to D13. The rule check flags the missing resistor.",
    circuit: {
      schema: "nexus.circuit",
      version: 1,
      id: "uno-led-no-resistor",
      name: "LED without a resistor",
      instances: [
        { ref: "U1", component: "arduino-uno-r3", params: {} },
        { ref: "D1", component: "led", params: { colour: "red" } },
      ],
      nets: [
        { id: "n-d13", name: "D13", nodes: [{ ref: "U1", terminal: "D13" }, { ref: "D1", terminal: "anode" }] },
        { id: "gnd", name: "GND", nodes: [{ ref: "D1", terminal: "cathode" }, { ref: "U1", terminal: "GND_3" }] },
      ],
      ground: "gnd",
    },
  },
  {
    blurb: "A 10 k / 4.7 k divider from 5 V into A0, plus a wiring mistake: 5V tied to GND.",
    circuit: {
      schema: "nexus.circuit",
      version: 1,
      id: "uno-divider-short",
      name: "Divider with a supply short",
      instances: [
        { ref: "U1", component: "arduino-uno-r3", params: {} },
        { ref: "R1", component: "resistor", params: { resistance: 10000 } },
        { ref: "R2", component: "resistor", params: { resistance: 4700 } },
      ],
      nets: [
        { id: "n-5v", name: "+5V", nodes: [{ ref: "U1", terminal: "5V" }, { ref: "R1", terminal: "1" }, { ref: "U1", terminal: "GND_1" }] },
        { id: "n-a0", name: "A0", nodes: [{ ref: "R1", terminal: "2" }, { ref: "R2", terminal: "1" }, { ref: "U1", terminal: "A0" }] },
        { id: "gnd", name: "GND", nodes: [{ ref: "R2", terminal: "2" }, { ref: "U1", terminal: "GND_2" }] },
      ],
      ground: "gnd",
    },
  },
];
