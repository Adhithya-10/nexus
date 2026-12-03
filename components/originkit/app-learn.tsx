"use client";

// /learn: the learning library. Nine tracks × four levels as a matrix (each cell lists its lessons), a Continue strip
// for the lesson last worked on, a level filter, the lesson list in the sidebar and overall progress in the properties
// panel. Every number comes from saved progress (lib/nexus/storage) and the registry: nothing is invented.

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";

import LessonList, { STATUS_TEXT, StatusMark } from "@/components/originkit/ui/learn-app/lesson-list";
import AppShell, { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { Segmented } from "@/components/originkit/ui/shell/controls";
import { IconArrow } from "@/components/originkit/ui/shell/icons";
import { useProgress } from "@/components/originkit/ui/shell/store";
import { PART_IDS, continueLesson, learnStats, lessonStatus, nextUnfinished, partsReached } from "@/lib/nexus/learn/outline";
import { LEVELS, type LessonMeta, type Level, type ProgressDoc } from "@/lib/nexus/models";
import { LESSONS, TRACKS } from "@/lib/nexus/registry";

type Filter = "all" | Level;

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)} %`);

function LessonChip({ lesson, doc }: { lesson: LessonMeta; doc: ProgressDoc }) {
  if (lesson.stage !== "available") {
    return (
      <div className="flex flex-col gap-1 rounded-[var(--radius-sm)] border border-dashed border-[var(--border)] px-[var(--space-3)] py-[var(--space-2)]">
        <span className="text-[13.5px] leading-snug text-[var(--muted)]">{lesson.title}</span>
        <span className="inline-flex items-center gap-1.5 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]/80">
          <span aria-hidden="true" className="size-1.5 rounded-full border border-[var(--muted)]" />
          Planned
        </span>
      </div>
    );
  }
  const p = doc.lessons[lesson.slug];
  const status = lessonStatus(p);
  const parts = partsReached(p);
  return (
    <Link
      href={`/learn/${lesson.slug}`}
      className={`group flex flex-col gap-1.5 rounded-[var(--radius-sm)] border px-[var(--space-3)] py-[var(--space-2)] transition-colors hover:border-[color-mix(in_oklab,var(--accent)_45%,var(--border))] hover:bg-[rgba(34,211,238,0.04)] hover:text-[var(--fg)] ${
        status === "completed" ? "border-[color-mix(in_oklab,var(--accent)_30%,var(--border))] bg-[rgba(34,211,238,0.05)]" : "border-[var(--border)] bg-[var(--surface)]"
      }`}
    >
      <span className="flex items-start gap-[var(--space-2)]">
        <span className="mt-[1px]">
          <StatusMark status={status} parts={parts} />
        </span>
        <span className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-[var(--fg)]">{lesson.title}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-[var(--space-3)] gap-y-0.5 pl-[26px] font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
        <span>{lesson.minutes} min</span>
        {status !== "not-started" && <span>{parts}/{PART_IDS.length} parts</span>}
        {p?.quizBest != null && <span className="text-[var(--accent)]">Quiz {pct(p.quizBest)}</span>}
        <span className="sr-only">{STATUS_TEXT[status]}</span>
      </span>
    </Link>
  );
}

function ContinueStrip({ doc }: { doc: ProgressDoc }) {
  const resume = continueLesson(doc, LESSONS);
  const lesson = resume ?? nextUnfinished(doc, LESSONS);
  if (!lesson) {
    return (
      <div className="instrument flex flex-wrap items-center justify-between gap-[var(--space-4)] p-[var(--space-5)]">
        <div className="flex flex-col gap-1">
          <span className="label">Library complete</span>
          <p className="text-[16px] text-[var(--fg)]">You have completed every available lesson. New lessons appear here as the roadmap ships.</p>
        </div>
      </div>
    );
  }
  const p = doc.lessons[lesson.slug];
  const parts = partsReached(p);
  const track = TRACKS.find((t) => t.id === lesson.track);
  return (
    <Link
      href={`/learn/${lesson.slug}`}
      className="instrument group flex flex-col gap-[var(--space-4)] p-[var(--space-5)] transition-colors hover:text-[var(--fg)] @min-[640px]:flex-row @min-[640px]:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="label">{resume ? "Continue where you left off" : "Start here"}</span>
        <span className="font-[family-name:var(--font-display)] text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[var(--fg)]">{lesson.title}</span>
        <span className="text-[14.5px] text-[var(--muted)]">
          {track?.label} · {lesson.summary}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-[var(--space-5)]">
        {resume && (
          <div className="flex flex-col gap-1.5">
            <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
              {parts}/{PART_IDS.length} parts{p?.quizBest != null ? ` · quiz ${pct(p.quizBest)}` : ""}
            </span>
            <span aria-hidden="true" className="flex gap-1">
              {PART_IDS.map((id) => (
                <span key={id} className={`h-1 w-6 rounded-full ${p?.parts.includes(id) ? "bg-[var(--accent)]" : "bg-[var(--border)]"}`} />
              ))}
            </span>
          </div>
        )}
        <span className="btn btn-primary h-11! px-5! text-[14px]!">
          {resume ? "Resume" : "Begin"} <IconArrow width={16} height={16} className="arrow" />
        </span>
      </div>
    </Link>
  );
}

export default function AppLearn() {
  const [doc] = useProgress();
  const [filter, setFilter] = useState<Filter>("all");
  const stats = useMemo(() => learnStats(doc, LESSONS), [doc]);
  const levels = filter === "all" ? LEVELS : LEVELS.filter((l) => l.id === filter);
  const cell = (track: string, level: Level) => LESSONS.filter((l) => l.track === track && l.level === level);
  const tracks = TRACKS.filter((t) => levels.some((lv) => cell(t.id, lv.id).length > 0));
  const shownAvailable = LESSONS.filter((l) => l.stage === "available" && levels.some((lv) => lv.id === l.level)).length;
  const shownPlanned = LESSONS.filter((l) => l.stage !== "available" && levels.some((lv) => lv.id === l.level)).length;

  const overall = (
    <>
      <InspectorSection title="Your progress">
        <div className="flex items-end justify-between gap-[var(--space-3)]">
          <span className="font-[family-name:var(--font-display)] text-[34px] font-semibold leading-none tracking-[-0.03em] text-[var(--fg)]">
            {stats.completed}
            <span className="text-[18px] text-[var(--muted)]">/{stats.available}</span>
          </span>
          <span className="pb-1 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">lessons completed</span>
        </div>
        <div aria-hidden="true" className="flex gap-1">
          {LESSONS.filter((l) => l.stage === "available").map((l) => {
            const s = lessonStatus(doc.lessons[l.slug]);
            return <span key={l.slug} className={`h-1.5 flex-1 rounded-full ${s === "completed" ? "bg-[var(--accent)]" : s === "in-progress" ? "bg-[var(--accent)]/35" : "bg-[var(--border)]"}`} />;
          })}
        </div>
        <PropRow label="Started" value={`${stats.visited}/${stats.available}`} />
        <PropRow label="Parts reached" value={`${stats.partsReached}/${stats.partsTotal}`} />
        <PropRow label="Quizzes taken" value={`${stats.quizzesTaken}/${stats.available}`} />
        <PropRow label="Quiz average (best scores)" value={pct(stats.quizAverage)} accent={stats.quizAverage !== null} />
        <p className="text-[12.5px] leading-[1.5] text-[var(--muted)]">Saved in this browser only. A lesson completes when you mark it, or when every part is read and its quiz is 80 % or more.</p>
      </InspectorSection>
      <InspectorSection title="Library">
        <PropRow label="Available lessons" value={stats.available} />
        <PropRow label="Planned" value={stats.planned} />
        <PropRow label="Tracks" value={TRACKS.length} />
        <PropRow label="Levels" value={LEVELS.length} />
      </InspectorSection>
    </>
  );

  return (
    <AppShell section="learn" crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Learn" }]} sidebar={<LessonList />} sidebarTitle="Lessons">
      <Inspector>{overall}</Inspector>
      <div className="@container mx-auto flex w-full max-w-[1320px] flex-col gap-[var(--space-6)] px-[var(--space-4)] py-[var(--space-6)] md:px-[var(--space-6)] md:py-[var(--space-7)]">
        <header className="flex flex-wrap items-end justify-between gap-[var(--space-5)]">
          <div className="flex max-w-[68ch] flex-col gap-[var(--space-3)]">
            <span className="label">Learn · Library</span>
            <h1 className="text-[clamp(30px,3.6vw,44px)] leading-[1.06] tracking-[-0.03em]">From charge to silicon.</h1>
            <p className="text-[16.5px] leading-[1.6] text-[var(--muted)]">
              {stats.available} interactive lessons are available now, each with a live model, worked example and knowledge check. The {stats.planned} marked Planned are the
              honest roadmap for the rest of the library.
            </p>
          </div>
        </header>

        <ContinueStrip doc={doc} />

        <section aria-labelledby="matrix-title" className="flex flex-col gap-[var(--space-4)]">
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)]">
            <div className="flex flex-col gap-1">
              <h2 id="matrix-title" className="text-[20px] font-semibold tracking-[-0.02em]">
                Tracks × levels
              </h2>
              <p className="font-[family-name:var(--font-mono)] text-[11.5px] uppercase tracking-[0.1em] text-[var(--muted)]" aria-live="polite">
                {shownAvailable} available · {shownPlanned} planned
              </p>
            </div>
            <div className="-mx-[var(--space-4)] max-w-[calc(100%+2*var(--space-4))] overflow-x-auto px-[var(--space-4)] [scrollbar-width:none] [&_.nx-seg]:max-w-none [&_.nx-seg]:flex-nowrap">
            <Segmented<Filter>
              label="Filter by level"
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[{ v: "all", label: "All" }, ...LEVELS.map((l) => ({ v: l.id as Filter, label: l.label }))]}
            />
            </div>
          </div>

          {/* Medium and wide: a matrix, tracks as rows and levels as columns (the track name spans the row until there is room beside it). */}
          <div
            role="table"
            aria-label="Lessons by track and level. Available lessons are links; planned ones are labelled Planned."
            aria-colcount={levels.length + 1}
            style={{ "--n": levels.length } as CSSProperties}
            className="hidden overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] @min-[560px]:grid @min-[560px]:grid-cols-[repeat(var(--n),minmax(0,1fr))] @min-[1000px]:grid-cols-[190px_repeat(var(--n),minmax(0,1fr))]"
          >
            <div role="row" className="contents">
              <div role="columnheader" className="hidden bg-[rgba(12,18,32,0.6)] px-[var(--space-4)] py-[var(--space-3)] font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)] @min-[1000px]:flex @min-[1000px]:items-end">
                Track
              </div>
              {levels.map((l, i) => (
                <div key={l.id} role="columnheader" className={`flex flex-col gap-0.5 bg-[rgba(12,18,32,0.6)] px-[var(--space-3)] py-[var(--space-3)] ${i > 0 ? "border-l border-[var(--border)]" : "@min-[1000px]:border-l @min-[1000px]:border-[var(--border)]"}`}>
                  <span className="flex items-center gap-2 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--accent)]">
                    <span aria-hidden="true" className="text-[var(--muted)]">L{LEVELS.findIndex((x) => x.id === l.id) + 1}</span>
                    {l.label}
                  </span>
                  <span className="hidden text-[12px] leading-snug text-[var(--muted)] @min-[760px]:block">{l.blurb}</span>
                </div>
              ))}
            </div>
            {tracks.map((t) => (
              <div key={t.id} role="row" className="contents">
                <div role="rowheader" className="col-span-full flex flex-col gap-0.5 border-t border-[var(--border)] px-[var(--space-4)] pb-1 pt-[var(--space-3)] @min-[1000px]:col-span-1 @min-[1000px]:pb-[var(--space-3)]">
                  <span className="text-[14.5px] font-medium text-[var(--fg)]">{t.label}</span>
                  <span className="hidden text-[12px] leading-snug text-[var(--muted)] @min-[1000px]:block">{t.blurb}</span>
                </div>
                {levels.map((l, i) => {
                  const items = cell(t.id, l.id);
                  return (
                    <div
                      key={l.id}
                      role="cell"
                      className={`border-[var(--border)] px-[var(--space-2)] pb-[var(--space-2)] @min-[1000px]:border-t @min-[1000px]:border-[var(--border)] @min-[1000px]:pt-[var(--space-2)] ${i > 0 ? "border-l" : "@min-[1000px]:border-l"}`}
                    >
                      {items.length ? (
                        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                          {items.map((lesson) => (
                            <li key={lesson.slug}>
                              <LessonChip lesson={lesson} doc={doc} />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span aria-label="No lessons" className="flex h-full min-h-10 items-center justify-center font-[family-name:var(--font-mono)] text-[12px] text-[var(--border)]">·</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Narrow: one block per track, lessons grouped by level. */}
          <ol className="m-0 flex list-none flex-col gap-[var(--space-3)] p-0 @min-[560px]:hidden">
            {tracks.map((t) => (
              <li key={t.id} className="flex flex-col gap-[var(--space-3)] rounded-[var(--radius-md)] border border-[var(--border)] p-[var(--space-4)]">
                <h3 className="text-[16px] font-medium">{t.label}</h3>
                {levels.map((l) => {
                  const items = cell(t.id, l.id);
                  if (!items.length) return null;
                  return (
                    <div key={l.id} className="flex flex-col gap-1.5">
                      <span className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--accent)]">{l.label}</span>
                      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                        {items.map((lesson) => (
                          <li key={lesson.slug}>
                            <LessonChip lesson={lesson} doc={doc} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </AppShell>
  );
}
