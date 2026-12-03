// The opening of a flagship section (Learn, Build, Simulate): a seam with a via and the section's index,
// the oversized workspace word in outline, the heading and the lead. Server component.

import type { ReactNode } from "react";

export default function FlagshipHead({
  index,
  word,
  title,
  lead,
  aside,
}: {
  index: string;
  word: string;
  title: ReactNode;
  lead: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[var(--space-6)]">
      <div aria-hidden="true" className="flex items-center gap-[var(--space-3)]">
        <span className="font-[family-name:var(--font-mono)] text-[12px] tracking-[0.14em] text-[var(--gold)]">{index}</span>
        <span className="relative size-[9px] shrink-0 rounded-full border border-[var(--gold)]">
          <span className="absolute inset-[2px] rounded-full bg-[var(--gold)] opacity-70" />
        </span>
        <span className="seam flex-1" />
      </div>
      <div className="grid gap-[var(--space-5)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-[var(--space-8)]" data-reveal>
        <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
          <span
            aria-hidden="true"
            className="block select-none font-[family-name:var(--font-display)] font-semibold leading-[0.85] tracking-[-0.04em]"
            style={{ fontSize: "clamp(64px,11vw,148px)", color: "transparent", WebkitTextStroke: "1px rgba(154,164,182,0.28)" }}
          >
            {word}
          </span>
          <h2 className="max-w-[18ch] text-balance">{title}</h2>
        </div>
        <div className="flex flex-col gap-[var(--space-4)]">
          <p className="lead">{lead}</p>
          {aside}
        </div>
      </div>
    </div>
  );
}
