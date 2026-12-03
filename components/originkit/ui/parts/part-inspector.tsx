"use client";

// Properties-panel content for a part (Explorer hover/focus, detail page default) and for a single pin.

import Link from "next/link";

import { InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { IconArrow } from "@/components/originkit/ui/shell/icons";
import { keySpecOf } from "@/lib/nexus/components";
import type { ComponentDefinition, Terminal, TerminalKind } from "@/lib/nexus/models";
import { CATEGORY_SINGULAR, formatRange } from "./format";
import { TONE_COLOUR, TONE_LABEL, pinTone } from "./pinout-view";
import { Symbol } from "./symbols";

export function PartInspector({ def, link = true }: { def: ComponentDefinition; link?: boolean }) {
  const counts = def.terminals.length;
  return (
    <>
      <InspectorSection title={CATEGORY_SINGULAR[def.category]}>
        <div className="flex items-center gap-[var(--space-3)]">
          <span className="screen flex size-16 shrink-0 items-center justify-center text-[var(--accent)]">
            <Symbol id={def.id} size={44} />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-medium leading-snug text-[var(--fg)]">{def.name}</div>
            <div className="mt-0.5 font-[family-name:var(--font-mono)] text-[12px] text-[var(--accent)]">{keySpecOf(def.id)}</div>
          </div>
        </div>
        <p className="text-[13px] leading-[1.55]">{def.summary}</p>
        {def.variant && <p className="text-[12px] leading-[1.5] text-[var(--muted)]/85">Documented variant: {def.variant}</p>}
      </InspectorSection>
      {def.typical.length > 0 && (
        <InspectorSection title="Typical">
          {def.typical.slice(0, 4).map((p) => (
            <PropRow key={p.id} label={p.label} value={formatRange(p)} />
          ))}
        </InspectorSection>
      )}
      <InspectorSection title="At a glance">
        <PropRow label="Terminals" value={counts} />
        <PropRow label="Absolute max ratings" value={def.absoluteMax.length || "none published"} />
        <PropRow label="Cautions" value={def.cautions?.length ?? 0} />
        <PropRow label="Verify flags" value={<span className={def.verify?.length ? "text-[var(--gold)]" : ""}>{def.verify?.length ?? 0}</span>} />
        {def.spice && <PropRow label="SPICE" value={`${def.spice.prefix} · ${def.spice.nodes.join(" ")}`} />}
        {link && (
          <Link href={`/components/${def.id}`} className="mt-1 inline-flex items-center gap-2 text-[13px] text-[var(--accent)] hover:text-[var(--fg)]">
            Open specifications and pinout <IconArrow width={14} height={14} />
          </Link>
        )}
      </InspectorSection>
    </>
  );
}

const KIND_LABEL: Record<TerminalKind, string> = {
  passive: "Passive lead",
  power: "Power",
  ground: "Ground",
  input: "Input",
  output: "Output",
  bidirectional: "Digital I/O",
  analog: "Analog",
  "no-connect": "Not connected",
};

export function PinInspector({ def, terminal }: { def: ComponentDefinition; terminal: Terminal }) {
  const tone = pinTone(terminal);
  return (
    <>
      <InspectorSection title={`${def.name} · pin`}>
        <div className="flex items-center gap-[var(--space-3)]">
          <span aria-hidden="true" className="size-3 shrink-0 rounded-[3px]" style={{ background: TONE_COLOUR[tone] }} />
          <span className="font-[family-name:var(--font-mono)] text-[18px] text-[var(--fg)]">{terminal.name}</span>
        </div>
        <PropRow label="Terminal id" value={terminal.id} />
        {terminal.pin !== undefined && <PropRow label="Pin" value={terminal.pin} />}
        <PropRow label="Type" value={KIND_LABEL[terminal.kind]} accent={tone === "signal"} />
        {tone === "danger" && <PropRow label="Status" value={<span className="text-[var(--gold)]">{TONE_LABEL[tone]}</span>} />}
        {terminal.description && <p className={`text-[13px] leading-[1.55] ${tone === "danger" ? "text-[var(--gold)]" : ""}`}>{terminal.description}</p>}
      </InspectorSection>
      {terminal.functions && terminal.functions.length > 0 && (
        <InspectorSection title="Functions">
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {terminal.functions.map((f) => (
              <li
                key={f}
                className={`rounded-[var(--radius-xs)] border px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11.5px] ${
                  /strapping|input only|do not/i.test(f) ? "border-[rgba(212,166,74,0.4)] text-[var(--gold)]" : "border-[var(--border)] text-[var(--fg)]"
                }`}
              >
                {f}
              </li>
            ))}
          </ul>
        </InspectorSection>
      )}
    </>
  );
}
