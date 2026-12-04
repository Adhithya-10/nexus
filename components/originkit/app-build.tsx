"use client";

// /build — the NEXUS Build workspace: an interactive breadboard and schematic editor over one canonical circuit
// model (lib/nexus/circuit), with live electrical rule checks, a real DC solver (lib/nexus/sim/dc: MNA + Newton for
// diodes/LEDs), DC instruments, local projects with autosave, and JSON / BOM / SPICE / SVG / PNG export.
// Deep links: /build?tab=bb|sch|netlist|results, /build?example=<DC, AC or transient template id> and
// /build?project=<Project Hub id> (opens that project under its own id, so Save updates it and the Hub keeps one entry).

import BuildEditor from "@/components/originkit/ui/build/editor/editor";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";

export default function AppBuild() {
  useTrackRecent({ kind: "page", id: "build", title: "Build workspace", href: "/build" });
  return <BuildEditor />;
}
