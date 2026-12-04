// NEXUS PCB studio core: a two-layer board document synced from the canonical circuit, a verified footprint library,
// geometric connectivity, DRC and experimental Gerber/Excellon export. Millimetres throughout.

export * from "./model.ts";
export * from "./footprints.ts";
export * from "./geometry.ts";
export * from "./connectivity.ts";
export * from "./sync.ts";
export * from "./drc.ts";
export * from "./export.ts";
export * from "./parse.ts";
export * from "./examples.ts";
export {
  nextId,
  isOctilinear,
  route45,
  placeFootprint,
  moveFootprint,
  rotateFootprint,
  setOutline,
  addTrace,
  addTracePath,
  setTraceWidth,
  acceptCopper,
  addVia,
  addHole,
  deleteItems as deletePcbItems,
  setRules,
  type PcbEditResult,
  type TraceInput,
} from "./edit.ts";
