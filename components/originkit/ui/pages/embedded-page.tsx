"use client";

// /embedded — the NEXUS embedded workspace: Arduino-style source editing (CodeMirror 6, loaded only here), Intel HEX
// firmware running on an ATmega328P emulator (avr8js) with a virtual board, serial monitor, diagnostics and pinouts.
// ESP32-DevKitC and Raspberry Pi Pico are design/source only. Deep links: /embedded?example=<id>&project=<id>.
// Runtime evaluation and limitations: lib/nexus/embedded/RUNTIME.md.

import EmbeddedWorkspace from "@/components/originkit/ui/embedded/workspace";
import { useTrackRecent } from "@/components/originkit/ui/shell/store";

export default function AppEmbedded() {
  useTrackRecent({ kind: "page", id: "embedded", title: "Embedded workspace", href: "/embedded" });
  return <EmbeddedWorkspace />;
}
