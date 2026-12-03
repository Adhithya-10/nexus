import type { ReactNode } from "react";
import type { Project } from "./data";
import DrawIn from "./draw-in";
import ProjectIndex from "./project-index";
import WiringDiagram from "./diagram";

// Editorial layout: a sticky intro + index on the left, the projects stacked large on the right,
// diagram and text alternating sides. Server-rendered; only the index and the draw-in are client leaves.
const STYLE = `
.nxp-trace{stroke-dasharray:1;stroke-dashoffset:0;transition:stroke-dashoffset 1.4s var(--ease-out) var(--d,0s);}
.nxp-fade{transition:opacity .7s var(--ease-out) calc(var(--d,0s) + .35s);}
.nxp-dia[data-state="armed"] .nxp-trace{stroke-dashoffset:1;}
.nxp-dia[data-state="armed"] .nxp-fade{opacity:0;}
.nxp-pulse{opacity:0;}
@media (prefers-reduced-motion: no-preference){
  .nxp-dia[data-state="in"] .nxp-pulse{opacity:1;animation:nxp-run 3.6s linear infinite;animation-delay:calc(var(--d,0s) + 1.6s);}
}
@keyframes nxp-run{from{stroke-dashoffset:.1}to{stroke-dashoffset:-1}}
@media (prefers-reduced-motion: reduce){
  .nxp-dia .nxp-trace{stroke-dashoffset:0!important;}
  .nxp-dia .nxp-fade{opacity:1!important;}
}
`;

function ProjectArticle({ p, flip }: { p: Project; flip: boolean }) {
  const dOrder = flip ? "md:order-2 lg:order-none xl:order-2" : "";
  return (
    <article
      id={p.id}
      aria-labelledby={`${p.id}-h`}
      className="grid scroll-mt-[var(--space-9)] items-center gap-[var(--space-6)] border-t border-[var(--border)] py-[var(--space-7)] md:grid-cols-2 md:gap-[var(--space-7)] lg:grid-cols-1 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:py-[var(--space-8)]"
      data-reveal
    >
      <div className={`min-w-0 ${dOrder}`}>
        <DrawIn className="-mx-[var(--gutter)] border-y border-[var(--border)] py-[var(--space-5)] sm:mx-0 sm:rounded-[var(--radius-lg)] sm:border sm:px-[var(--space-4)]">
          <div
            className="mx-auto w-full max-w-[440px]"
            style={{ backgroundImage: "radial-gradient(rgba(154,164,182,0.14) 1px, transparent 1px)", backgroundSize: "16px 16px" }}
          >
            <WiringDiagram diagram={p.diagram} id={p.id} />
          </div>
        </DrawIn>
      </div>

      <div className="flex min-w-0 flex-col gap-[var(--space-5)]">
        <div className="flex flex-wrap items-center gap-x-[var(--space-4)] gap-y-[var(--space-2)]">
          <span className="font-[family-name:var(--font-mono)] text-[13px] tracking-[0.08em] text-[var(--accent)]">{p.num}</span>
          <span className="inline-flex items-center gap-[var(--space-2)] font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--muted)]">
            <span aria-hidden="true" className="size-[6px] rounded-full border border-[var(--accent)]" />
            Tutorial coming soon
          </span>
          {p.illustrative && (
            <span className="rounded-[var(--radius-pill)] border border-[var(--border)] px-[10px] py-[2px] font-[family-name:var(--font-mono)] text-[12px] tracking-[0.04em] text-[var(--fg)]">
              Illustrative tutorial project
            </span>
          )}
        </div>
        <h3 id={`${p.id}-h`} className="text-[clamp(22px,2.4vw,28px)] leading-[1.15] tracking-[-0.02em] text-balance">
          {p.title}
        </h3>
        <p className="text-[16px] leading-[1.65]">{p.description}</p>
        <div className="flex flex-col gap-[var(--space-2)]">
          <p className="label-muted" id={`${p.id}-hw`}>Hardware</p>
          <ul aria-labelledby={`${p.id}-hw`} className="m-0 flex list-none flex-col p-0">
            {p.hardware.map((h) => (
              <li key={h} className="flex items-baseline gap-[var(--space-3)] border-t border-[var(--border)] py-[var(--space-2)] text-[16px] text-[var(--fg)] first:border-t-0">
                <span aria-hidden="true" className="translate-y-[-2px] text-[10px] text-[var(--accent)]">▪</span>
                {h}
              </li>
            ))}
          </ul>
        </div>
        <ul aria-label="Tags" className="m-0 flex list-none flex-wrap gap-[var(--space-2)] p-0">
          {p.tags.map((t) => (
            <li key={t} className="rounded-[var(--radius-xs)] border border-[var(--border)] px-[8px] py-[2px] font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">
              {t}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export default function ProjectShowcase({ items, intro, outro }: { items: Project[]; intro: ReactNode; outro: ReactNode }) {
  return (
    <div className="grid gap-[var(--space-7)] lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-[var(--space-8)]">
      <style>{STYLE}</style>
      <div className="flex flex-col gap-[var(--space-6)] lg:sticky lg:top-[var(--space-9)] lg:self-start">
        {intro}
        <ProjectIndex items={items.map(({ id, num, title }) => ({ id, num, title }))} />
        {outro}
      </div>
      <div className="min-w-0 border-b border-[var(--border)]">
        {items.map((p, i) => (
          <ProjectArticle key={p.id} p={p} flip={i % 2 === 1} />
        ))}
      </div>
    </div>
  );
}
