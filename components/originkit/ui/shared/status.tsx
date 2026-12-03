// One honest vocabulary for what exists: Available (works now), Preview (a working slice),
// In development (being built), Planned (on the roadmap). Server component.

export type Stage = "available" | "preview" | "development" | "planned";

export const STAGE_LABEL: Record<Stage, string> = {
  available: "Available",
  preview: "Preview",
  development: "In development",
  planned: "Planned",
};

const DOT: Record<Stage, string> = {
  available: "bg-[var(--accent)]",
  preview: "bg-[var(--accent-2)]",
  development: "border border-[var(--gold)]",
  planned: "border border-[var(--muted)]",
};

export function StageDot({ stage }: { stage: Stage }) {
  return <span aria-hidden="true" className={`inline-block size-1.5 shrink-0 rounded-full ${DOT[stage]}`} />;
}

export function StageBadge({ stage, className = "" }: { stage: Stage; className?: string }) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] px-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase leading-none tracking-[0.08em] text-[var(--muted)] ${className}`}
    >
      <StageDot stage={stage} />
      {STAGE_LABEL[stage]}
    </span>
  );
}

/** A capability roadmap: each line a capability and where it stands. */
export function Capabilities({ items, label = "Capabilities" }: { items: { name: string; stage: Stage }[]; label?: string }) {
  return (
    <div className="flex flex-col gap-[var(--space-3)]">
      <h3 className="label-muted m-0 font-normal" style={{ fontSize: "var(--text-label)", letterSpacing: "var(--track-label)", textTransform: "uppercase", fontFamily: "var(--font-mono)" }}>
        {label}
      </h3>
      <ul className="m-0 list-none border-t border-[var(--border)] p-0">
        {items.map((c) => (
          <li key={c.name} className="flex min-h-11 items-center justify-between gap-[var(--space-4)] border-b border-[var(--border)] py-[var(--space-2)] text-[15px] text-[var(--fg)]">
            <span>{c.name}</span>
            <span className="inline-flex shrink-0 items-center gap-2 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.06em] text-[var(--muted)]">
              <StageDot stage={c.stage} />
              {STAGE_LABEL[c.stage]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
