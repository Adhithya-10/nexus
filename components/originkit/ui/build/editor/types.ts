// Contract between the Build editor shell (use-editor.ts, editor.tsx, panels) and its two canvases
// (breadboard-view.tsx, schematic-view.tsx). Both canvases edit the SAME CircuitDoc through pure commands from
// lib/nexus/circuit/edit.ts and hand the new document to `commit` (one undo step each). Neither view keeps its own
// copy of connectivity; drags are local visual state until the drop commits.

import type { Ref } from "react";

import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import type { Netlist } from "@/lib/nexus/circuit/nets";
import type { DcResult } from "@/lib/nexus/sim/dc";

export type ViewId = "bb" | "sch";
export type WorkspaceTab = "bb" | "sch" | "netlist" | "results" | "assist" | "pcb";

export type Tool =
  | { readonly kind: "select" }
  | { readonly kind: "wire" }
  /** Click-to-place: the next click on the canvas drops this part kind (touch-friendly alternative to drag). */
  | { readonly kind: "place"; readonly part: string }
  /** Multimeter probe picking: the next click on a pin, hole, wire or junction reports its net. */
  | { readonly kind: "probe"; readonly slot: "a" | "b" };

export type Selection = { readonly parts: ReadonlyArray<string>; readonly links: ReadonlyArray<string>; readonly nodes: ReadonlyArray<string> };
export const EMPTY_SEL: Selection = { parts: [], links: [], nodes: [] };

export type SolvedResult = Extract<DcResult, { ok: true }>;

export type Overlays = { readonly voltages: boolean; readonly currents: boolean };

export type ViewHandle = {
  /** Fit the whole drawing in the viewport. */
  fit(): void;
  /** Multiply the zoom by f about the viewport centre. */
  zoom(f: number): void;
  /** World coordinates (grid units for the schematic, hole pitches for the breadboard) at the viewport centre. */
  center(): [number, number];
};

export type ViewProps = {
  readonly doc: CircuitDoc;
  readonly netlist: Netlist;
  /** The latest SUCCESSFUL result for exactly this document, or null (none yet, failed, or stale: the shell never
   *  passes an outdated result, so overlays can never show numbers for a circuit that has since changed). */
  readonly result: SolvedResult | null;
  readonly selection: Selection;
  readonly tool: Tool;
  /** Colour for new breadboard jumpers (lib/nexus/circuit/project WIRE_COLOURS). */
  readonly wireColour: string;
  readonly overlays: Overlays;
  readonly reducedMotion: boolean;
  /** Beginner mode: show connection hints and friendlier labels. */
  readonly beginner: boolean;
  /** Net key (NetInfo.key) to highlight, e.g. hovered in the netlist table. */
  readonly highlightNet: string | null;
  /** Records a new document as one undo step. `message` is shown as a status toast (e.g. why a part did not seat). */
  commit(next: CircuitDoc, message?: string): void;
  select(sel: Selection): void;
  setTool(t: Tool): void;
  notify(message: string, tone?: "info" | "warn" | "error"): void;
  /** Hovered net (null when none) so the other panels can highlight it. */
  hoverNet(netKey: string | null): void;
  /** Called when tool.kind === "probe" and the user clicks something on a net. */
  probe(netKey: string): void;
  readonly handleRef?: Ref<ViewHandle>;
};

/** DataTransfer type for dragging a part kind from the palette onto a canvas. */
export const PART_DRAG_MIME = "application/x-nexus-part";
