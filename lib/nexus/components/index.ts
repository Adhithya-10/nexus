// The Component Explorer's single source of truth: one ComponentDefinition per registry id (lib/nexus/registry.ts).
// Pure data; UI imports it as "@/lib/nexus/components".

import type { ComponentDefinition, ComponentId, Terminal } from "../models.ts";
import { BOARDS } from "./boards.ts";
import type { PackageLayout, PartEntry } from "./define.ts";
import { ICS } from "./ics.ts";
import { MODULES } from "./modules.ts";
import { PASSIVES } from "./passives.ts";
import { SEMICONDUCTORS } from "./semiconductors.ts";

export type { PackageLayout, PartEntry } from "./define.ts";

export const PARTS: ReadonlyArray<PartEntry> = [...PASSIVES, ...SEMICONDUCTORS, ...ICS, ...BOARDS, ...MODULES];

export const COMPONENTS: ReadonlyArray<ComponentDefinition> = PARTS.map((p) => p.def);

const BY_ID: ReadonlyMap<ComponentId, PartEntry> = new Map(PARTS.map((p) => [p.def.id, p]));

export function getComponent(id: ComponentId): ComponentDefinition | undefined {
  return BY_ID.get(id)?.def;
}

/** The definition lookup models.validateCircuit expects. */
export const lookup = (id: ComponentId): ComponentDefinition | undefined => getComponent(id);

export function getPart(id: ComponentId): PartEntry | undefined {
  return BY_ID.get(id);
}

export function getTerminal(id: ComponentId, terminal: string): Terminal | undefined {
  return getComponent(id)?.terminals.find((t) => t.id === terminal);
}

export function layoutOf(id: ComponentId): PackageLayout | undefined {
  return BY_ID.get(id)?.layout;
}

export function keySpecOf(id: ComponentId): string {
  return BY_ID.get(id)?.keySpec ?? "";
}

// ---------- Search ----------

export type ComponentMatch = {
  readonly def: ComponentDefinition;
  readonly score: number;
  /** Set when the query matched a pin (name or function) rather than the part itself. */
  readonly pin?: { readonly terminal: Terminal; readonly text: string };
};

const norm = (s: string) => s.toLowerCase().replace(/[²]/g, "2").replace(/[‐-―]/g, "-");

/**
 * Searches name, variant/part number, tags, summary and pin names/functions. Every whitespace-separated word must
 * match somewhere; parts whose name or tags match rank above pin-function matches.
 */
export function searchComponents(query: string, parts: ReadonlyArray<ComponentDefinition> = COMPONENTS): ComponentMatch[] {
  const words = norm(query).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return parts.map((def) => ({ def, score: 0 }));
  const out: ComponentMatch[] = [];
  for (const def of parts) {
    const name = norm(def.name);
    const meta = norm([def.id, def.variant ?? "", ...def.tags].join(" "));
    const body = norm(def.summary);
    let score = 0;
    let pin: ComponentMatch["pin"];
    let ok = true;
    for (const w of words) {
      if (name.startsWith(w)) score += 6;
      else if (name.split(/[\s()/,]+/).some((x) => x.startsWith(w))) score += 5;
      else if (name.includes(w)) score += 4;
      else if (meta.includes(w)) score += 3;
      else if (body.includes(w)) score += 1;
      else {
        let hit: ComponentMatch["pin"];
        for (const t of def.terminals) {
          const texts = [t.name, t.id, ...(t.functions ?? [])];
          const found = texts.find((x) => norm(x).includes(w));
          if (found) {
            hit = { terminal: t, text: found };
            break;
          }
        }
        if (hit) {
          score += 0.5;
          pin ??= hit;
        } else {
          ok = false;
          break;
        }
      }
    }
    if (ok) out.push({ def, score, pin });
  }
  return out.sort((a, b) => b.score - a.score);
}
