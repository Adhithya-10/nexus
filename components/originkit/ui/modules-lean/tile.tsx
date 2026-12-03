import type { ReactNode } from "react";
import { StageBadge, type Stage } from "@/components/originkit/ui/shared/status";

/* Shared, server-rendered pieces of the Modules bento: one tile family. */

export type Status = Stage;

/* Keyframes the previews share. Loops only run when the visitor allows motion. */
export const MODULES_CSS = `
@keyframes nxm-flow{to{stroke-dashoffset:-14}}
@keyframes nxm-on{0%,49.9%{opacity:1}50%,100%{opacity:0}}
@keyframes nxm-off{0%,49.9%{opacity:0}50%,100%{opacity:1}}
@keyframes nxm-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes nxm-dot{0%,100%{opacity:.25}50%{opacity:1}}
.nxm-off{opacity:0}
@media (prefers-reduced-motion:no-preference){
.nxm-flow{animation:nxm-flow var(--nxm-dur,.5s) linear infinite}
.nxm-on{animation:nxm-on 2s linear infinite}
.nxm-off{animation:nxm-off 2s linear infinite}
.nxm-in{animation:nxm-in 420ms cubic-bezier(.16,1,.3,1) both}
.nxm-dot{animation:nxm-dot 1s ease-in-out infinite}
}
`;

export function Badge({ status }: { status: Status }) {
  return <StageBadge stage={status} />;
}

export function Fig({ n, className = "" }: { n: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`label-muted pointer-events-none select-none text-[11px] leading-none ${className}`}
    >
      FIG. {n}
    </span>
  );
}

export function TileLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="group/link inline-block min-h-6 py-0.5 text-[15px] font-medium leading-[1.4] text-[var(--fg)] hover:text-[var(--accent)]"
    >
      {children}
      {"\u00a0"}
      <span
        aria-hidden="true"
        className="inline-block transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)] motion-safe:group-hover/link:translate-x-0.5"
      >
        →
      </span>
    </a>
  );
}

export function Head({
  n,
  title,
  status,
  children,
  link,
}: {
  n: string;
  title: string;
  status: Status;
  children: ReactNode;
  link?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col gap-[var(--space-3)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
        <span className="label-muted tabular-nums">{n}</span>
        <Badge status={status} />
      </div>
      <h3>{title}</h3>
      <p className="max-w-[42ch] text-[length:var(--text-body)] leading-[1.55]">{children}</p>
      {link ? (
        <div className="pt-[var(--space-1)]">
          <TileLink href={link.href}>{link.label}</TileLink>
        </div>
      ) : null}
    </div>
  );
}

export function Tile({
  span,
  delay,
  className = "",
  children,
}: {
  span: string;
  delay?: 1 | 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-reveal="" data-reveal-delay={delay ? String(delay) : undefined} className={`flex min-w-0 ${span}`}>
      <article
        className={`group/tile @container relative flex w-full min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] transition-transform duration-[var(--dur-med)] ease-[var(--ease-out)] motion-safe:hover:-translate-y-0.5 ${className}`}
      >
        {/* hover/focus edge: an overlay whose opacity changes, so only opacity animates */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px z-10 rounded-[inherit] border border-[color-mix(in_oklab,var(--accent)_38%,var(--border))] opacity-0 transition-opacity duration-[var(--dur-med)] ease-[var(--ease-out)] group-hover/tile:opacity-100 group-focus-within/tile:opacity-100"
        />
        {children}
      </article>
    </div>
  );
}
