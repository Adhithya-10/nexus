// BUILD flagship: a miniature series-loop circuit workspace with live ERC and BOM, then the Build roadmap.
// Server component; the workspace itself is the client island.

import FlagshipHead from "@/components/originkit/ui/shared/flagship-head";
import { Capabilities, type Stage } from "@/components/originkit/ui/shared/status";
import Workspace from "@/components/originkit/ui/build/workspace";

const ROADMAP: { name: string; stage: Stage }[] = [
  { name: "Drag-and-drop breadboard", stage: "available" },
  { name: "Schematic editor", stage: "available" },
  { name: "Electrical rule checking", stage: "available" },
  { name: "Bill of materials & SPICE export", stage: "available" },
  { name: "Save, import & export", stage: "available" },
  { name: "Series-loop mini workspace", stage: "preview" },
  { name: "Circuit assistant (local rules, not AI)", stage: "available" },
  { name: "Code editor · Arduino Uno emulation (ESP32, Pico source only)", stage: "preview" },
  { name: "PCB layout · experimental Gerber export", stage: "preview" },
];

export default function Build() {
  return (
    <section id="build" className="section overflow-x-clip" style={{ background: "var(--surface)" }}>
      <div className="container flex flex-col gap-[var(--space-8)]">
        <FlagshipHead
          index="02"
          word="Build"
          title="A circuit workspace that checks your work."
          lead="Place parts, close the loop and watch the electrical rules, currents and bill of materials update as you design."
        />
        <div data-reveal className="min-w-0">
          <Workspace />
        </div>
        <div
          data-reveal
          className="min-w-0 sm:[&_ul]:grid sm:[&_ul]:grid-cols-2 sm:[&_ul]:gap-x-[var(--space-6)] lg:[&_ul]:grid-cols-4"
        >
          <Capabilities label="Build roadmap" items={ROADMAP} />
        </div>
      </div>
    </section>
  );
}
