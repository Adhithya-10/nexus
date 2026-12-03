"use client";

// The sidebar list of the ten available lessons with their state, shared by /learn and every lesson page.

import Link from "next/link";

import { IconCheck } from "@/components/originkit/ui/shell/icons";
import { useProgress } from "@/components/originkit/ui/shell/store";
import { lessonStatus, partsReached, PART_IDS } from "@/lib/nexus/learn/outline";
import { LESSONS } from "@/lib/nexus/registry";

export function StatusMark({ status, parts }: { status: ReturnType<typeof lessonStatus>; parts: number }) {
  if (status === "completed")
    return (
      <span aria-hidden="true" className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-[rgba(34,211,238,0.14)] text-[var(--accent)]">
        <IconCheck width={12} height={12} strokeWidth={2.2} />
      </span>
    );
  const frac = parts / PART_IDS.length;
  const c = 2 * Math.PI * 7;
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
      <circle cx="9" cy="9" r="7" fill="none" stroke="var(--border)" strokeWidth="1.6" />
      {status === "in-progress" && (
        <circle cx="9" cy="9" r="7" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeDasharray={`${Math.max(0.08, frac) * c} ${c}`} transform="rotate(-90 9 9)" strokeLinecap="round" />
      )}
    </svg>
  );
}

export const STATUS_TEXT = { "not-started": "Not started", "in-progress": "In progress", completed: "Completed" } as const;

export default function LessonList({ current }: { current?: string }) {
  const [doc] = useProgress();
  const lessons = LESSONS.filter((l) => l.stage === "available");
  return (
    <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
      {lessons.map((l, i) => {
        const p = doc.lessons[l.slug];
        const status = lessonStatus(p);
        const active = l.slug === current;
        return (
          <li key={l.slug}>
            <Link
              href={`/learn/${l.slug}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-9 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] px-[var(--space-3)] py-1.5 text-[13px] leading-snug transition-colors ${
                active ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"
              }`}
            >
              <StatusMark status={status} parts={partsReached(p)} />
              <span className="w-4 shrink-0 font-[family-name:var(--font-mono)] text-[10.5px] text-[var(--muted)]/70">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1">{l.title}</span>
              <span className="sr-only">, {STATUS_TEXT[status]}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
