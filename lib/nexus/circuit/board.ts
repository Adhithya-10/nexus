// The virtual 830-point solderless breadboard: geometry (hole coordinates in 0.1 in pitches) and electrical buses.
//
// Layout (top to bottom), x = column position, y = row position, both in hole pitches:
//
//   y=0   T+  top positive rail   (red line)   50 holes
//   y=1   T-  top negative rail   (blue line)  50 holes
//   y=3..7    rows a b c d e      63 columns: each column's a–e is ONE 5-hole terminal strip
//   y=8       centre channel (no holes; DIP ICs straddle it)
//   y=9..13   rows f g h i j      63 columns: each column's f–j is ONE 5-hole terminal strip
//   y=15  B+  bottom positive rail
//   y=16  B-  bottom negative rail
//
// Terminal strips: hole a12, b12, c12, d12, e12 are connected; f12…j12 are a separate strip. Nothing connects across the
// channel, and neighbouring columns are not connected.
//
// Power rails: each rail's 50 holes sit in 10 groups of 5 (a blank pitch between groups, x = 3…61). Each rail is ONE
// conductor along its full length by default. Many real boards split each rail in the middle; with splitRails = true
// holes 1–25 and 26–50 of each rail are separate conductors (the gap between groups 5 and 6). The four rails are
// independent of each other: T+ is not connected to B+ unless the user adds a jumper, exactly as on a real board.

export const COLUMNS = 63;
export const STRIP_ROWS_TOP = ["a", "b", "c", "d", "e"] as const;
export const STRIP_ROWS_BOTTOM = ["f", "g", "h", "i", "j"] as const;
export const ROW_Y: Readonly<Record<string, number>> = { a: 3, b: 4, c: 5, d: 6, e: 7, f: 9, g: 10, h: 11, i: 12, j: 13 };
export const RAILS = [
  { id: "tp", label: "T+", y: 0, polarity: "+" },
  { id: "tn", label: "T−", y: 1, polarity: "−" },
  { id: "bp", label: "B+", y: 15, polarity: "+" },
  { id: "bn", label: "B−", y: 16, polarity: "−" },
] as const;
export const RAIL_HOLES = 50;
export const BOARD_WIDTH = 65; // x from 0 to 64
export const BOARD_TOP = -1.2;
export const BOARD_BOTTOM = 17.2;
export const CHANNEL_Y = 8;

export type Hole = { readonly id: string; readonly x: number; readonly y: number; readonly bus: string; readonly label: string };

/** x position of rail hole k (1-based): groups of five with a blank pitch between groups. */
export const railX = (k: number) => 2 + k + Math.floor((k - 1) / 5);

function build(split: boolean): { holes: Hole[]; byId: Map<string, Hole>; byPos: Map<string, Hole> } {
  const holes: Hole[] = [];
  for (let c = 1; c <= COLUMNS; c++) {
    for (const r of STRIP_ROWS_TOP) holes.push({ id: `${r}${c}`, x: c, y: ROW_Y[r], bus: `strip:L${c}`, label: `${r}${c}` });
    for (const r of STRIP_ROWS_BOTTOM) holes.push({ id: `${r}${c}`, x: c, y: ROW_Y[r], bus: `strip:R${c}`, label: `${r}${c}` });
  }
  for (const rail of RAILS) {
    for (let k = 1; k <= RAIL_HOLES; k++) {
      const half = split ? (k <= 25 ? ":1" : ":2") : "";
      holes.push({ id: `${rail.id}${k}`, x: railX(k), y: rail.y, bus: `rail:${rail.id}${half}`, label: `${rail.label} ${k}` });
    }
  }
  const byId = new Map(holes.map((h) => [h.id, h]));
  const byPos = new Map(holes.map((h) => [`${h.x},${h.y}`, h]));
  return { holes, byId, byPos };
}

const CACHE = { false: build(false), true: build(true) } as const;

export const boardHoles = (split = false): ReadonlyArray<Hole> => CACHE[`${split}`].holes;
export const holeById = (id: string, split = false): Hole | undefined => CACHE[`${split}`].byId.get(id);
export const holeAt = (x: number, y: number, split = false): Hole | undefined => CACHE[`${split}`].byPos.get(`${Math.round(x)},${Math.round(y)}`);
export const isHole = (id: string) => CACHE.false.byId.has(id);

/** The bus (conductor) a hole belongs to. Holes on the same bus are electrically one node. */
export const busOf = (id: string, split = false): string | undefined => holeById(id, split)?.bus;

/** Every hole on the same conductor as this one (for hover highlighting). */
export function holesOnBus(bus: string, split = false): Hole[] {
  return CACHE[`${split}`].holes.filter((h) => h.bus === bus);
}

/** A human description of a bus: "strip a–e of column 12", "T+ rail (left half)". */
export function describeBus(bus: string): string {
  if (bus.startsWith("strip:L")) return `column ${bus.slice(7)}, rows a–e`;
  if (bus.startsWith("strip:R")) return `column ${bus.slice(7)}, rows f–j`;
  const m = /^rail:(\w\w)(?::(\d))?$/.exec(bus);
  if (m) {
    const rail = RAILS.find((r) => r.id === m[1]);
    const half = m[2] === "1" ? " (holes 1–25)" : m[2] === "2" ? " (holes 26–50)" : "";
    return `${rail?.label ?? m[1]} rail${half}`;
  }
  return bus;
}

/** True when (x, y) lies on the board body (used to decide whether a dropped part should try to seat). */
export const onBoard = (x: number, y: number) => x >= 0 && x <= BOARD_WIDTH - 1 && y >= BOARD_TOP && y <= BOARD_BOTTOM;
