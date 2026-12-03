// NEXUS canonical circuit document (schema nexus.circuit v2).
//
// One document serves the breadboard view, the schematic view, the netlist, the DC solver and every exporter.
//
//   Part      a placed component instance: stable id, reference designator, kind, electrical params, and one
//             independent placement per view (sch always; bb only when the part is on the breadboard canvas).
//   Link      one explicit electrical connection between two endpoints. Endpoints are a part pin, a breadboard hole
//             or a schematic junction node. A link may carry geometry for the view it was drawn in (a schematic route,
//             a breadboard wire colour); the geometry never decides connectivity, the link does.
//   Node      a schematic junction (a wire tee or a free wire end). Schematic-only geometry, electrically an endpoint.
//   Board     the 830-point breadboard, a fixture whose strips and rails are internal buses (lib/nexus/circuit/board.ts).
//
// Nets are DERIVED (nets.ts): union-find over links, breadboard buses, net labels and ground symbols. They are never
// stored, so the two views cannot disagree about connectivity: a connection made in one view appears in the other as
// a ratsnest line until it is drawn there.

export const CIRCUIT_SCHEMA = "nexus.circuit" as const;
export const CIRCUIT_VERSION = 2 as const;

export type Rot = 0 | 90 | 180 | 270;

/** Schematic placement in grid units (1 unit = 10 px at 100 %). */
export type SchPlacement = { readonly x: number; readonly y: number; readonly rot: Rot; readonly flip?: boolean };
/** Breadboard-canvas placement in hole pitches (0.1 in). x,y is pin 0's position. */
export type BbPlacement = { readonly x: number; readonly y: number; readonly rot: Rot };

export type ParamValue = number | string | boolean;

export type Part = {
  readonly id: string;
  readonly ref: string;
  readonly kind: string;
  readonly params: Readonly<Record<string, ParamValue>>;
  readonly sch: SchPlacement;
  readonly bb?: BbPlacement;
};

export type PinEnd = { readonly t: "pin"; readonly part: string; readonly pin: string };
export type HoleEnd = { readonly t: "hole"; readonly hole: string };
export type NodeEnd = { readonly t: "node"; readonly node: string };
export type End = PinEnd | HoleEnd | NodeEnd;

export type LinkKind = "wire" | "seat";

export type Link = {
  readonly id: string;
  readonly a: End;
  readonly b: End;
  /** "seat": a part lead pushed into a breadboard hole. "wire": a drawn wire or jumper. */
  readonly kind: LinkKind;
  /** Schematic route: intermediate bend points in grid units (corners are made orthogonal when drawn). */
  readonly sch?: { readonly points: ReadonlyArray<readonly [number, number]> };
  /** Breadboard jumper: colour and optional bend points in hole pitches. */
  readonly bb?: { readonly colour: string; readonly points?: ReadonlyArray<readonly [number, number]> };
};

export type JunctionNode = { readonly id: string; readonly x: number; readonly y: number };

export type BoardSpec = { readonly kind: "830"; readonly splitRails: boolean };

export type CircuitDoc = {
  readonly schema: typeof CIRCUIT_SCHEMA;
  readonly version: typeof CIRCUIT_VERSION;
  readonly parts: ReadonlyArray<Part>;
  readonly links: ReadonlyArray<Link>;
  readonly nodes: ReadonlyArray<JunctionNode>;
  readonly board: BoardSpec;
};

export const emptyDoc = (): CircuitDoc => ({
  schema: CIRCUIT_SCHEMA,
  version: CIRCUIT_VERSION,
  parts: [],
  links: [],
  nodes: [],
  board: { kind: "830", splitRails: false },
});

// ---------- Endpoint helpers ----------

export const pinEnd = (part: string, pin: string): PinEnd => ({ t: "pin", part, pin });
export const holeEnd = (hole: string): HoleEnd => ({ t: "hole", hole });
export const nodeEnd = (node: string): NodeEnd => ({ t: "node", node });

/** A stable string key for an endpoint: "p:<part>.<pin>", "h:<hole>", "n:<node>". */
export function endKey(e: End): string {
  return e.t === "pin" ? `p:${e.part}.${e.pin}` : e.t === "hole" ? `h:${e.hole}` : `n:${e.node}`;
}

export const sameEnd = (a: End, b: End) => endKey(a) === endKey(b);

/** Does the link touch this part? */
export const linkTouchesPart = (l: Link, partId: string) => (l.a.t === "pin" && l.a.part === partId) || (l.b.t === "pin" && l.b.part === partId);

// ---------- Ids ----------

let counter = 0;
/** Short unique id. Deterministic enough for tests when a prefix + existing set is used. */
export function uid(prefix: string, taken?: ReadonlySet<string>): string {
  for (;;) {
    counter = (counter + 1) % 1_000_000;
    const id = `${prefix}${Date.now().toString(36).slice(-4)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
    if (!taken || !taken.has(id)) return id;
  }
}

/** The next free reference designator for a prefix: R1, R2… (fills the lowest gap). */
export function nextRef(prefix: string, parts: ReadonlyArray<Part>): string {
  const used = new Set(parts.map((p) => p.ref));
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
}

// ---------- Geometry helpers (shared by both views) ----------

export function rotateOffset(dx: number, dy: number, rot: Rot, flip = false): [number, number] {
  const x = flip ? -dx : dx;
  switch (rot) {
    case 0:
      return [x, dy];
    case 90:
      return [-dy, x];
    case 180:
      return [-x, -dy];
    case 270:
      return [dy, -x];
  }
}

export const nextRot = (r: Rot): Rot => (((r + 90) % 360) as Rot);
