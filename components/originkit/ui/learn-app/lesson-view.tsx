"use client";

// One lesson page: the long-form reading column with the lesson's six parts, the interactive figure in a sticky panel
// beside it (stacked above the text on narrow screens), progress tracking, related links and previous/next navigation.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import AppShell, { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { Assumptions } from "@/components/originkit/ui/shell/controls";
import { IconArrow, IconCheck, IconChip, IconGauge } from "@/components/originkit/ui/shell/icons";
import { useLessonProgress, useTrackRecent } from "@/components/originkit/ui/shell/store";
import { workedExampleFor } from "@/lib/nexus/learn/examples";
import { LESSON_PARTS, PART_IDS, lessonStatus, neighbours, partsReached, shouldAutoComplete } from "@/lib/nexus/learn/outline";
import { quizFor } from "@/lib/nexus/learn/quizzes";
import { LEVELS } from "@/lib/nexus/models";
import { CALCULATORS, COMPONENT_IDS, COMPONENT_NAMES, LESSONS, TRACKS, calculatorHref, lessonBySlug, type KnownComponentId } from "@/lib/nexus/registry";
import { LESSON_CONTENT } from "./lessons";
import LessonList, { STATUS_TEXT } from "./lesson-list";
import Quiz from "./quiz";

const isKnownComponent = (id: string): id is KnownComponentId => (COMPONENT_IDS as ReadonlyArray<string>).includes(id);

function PartHeading({ index, id, title }: { index: number; id: string; title: string }) {
  return (
    <h2 id={id} data-part={id} className={`${index === 0 ? "!mt-0" : "!mt-[var(--space-8)]"} flex scroll-mt-[var(--space-5)] items-baseline gap-[var(--space-3)]`}>
      <span aria-hidden="true" className="font-[family-name:var(--font-mono)] text-[12px] font-normal tracking-[0.12em] text-[var(--accent)]">
        {String(index + 1).padStart(2, "0")}
      </span>
      <span>{title}</span>
    </h2>
  );
}

function WorkedExampleView({ slug }: { slug: string }) {
  const ex = useMemo(() => workedExampleFor(slug), [slug]);
  if (!ex) return null;
  return (
    <div className="flex flex-col gap-[var(--space-4)]">
      <p className="!mb-0">{ex.problem}</p>
      <div className="flex flex-wrap gap-1.5">
        {ex.given.map((g) => (
          <span key={g} className="inline-flex min-h-7 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[#03060c] px-3 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)]/90">
            {g}
          </span>
        ))}
      </div>
      <ol className="!m-0 flex list-none flex-col !p-0">
        {ex.steps.map((s, i) => (
          <li key={i} className="!m-0 grid grid-cols-[28px_minmax(0,1fr)] gap-x-[var(--space-3)] border-t border-[var(--border)] py-[var(--space-3)]">
            <span className="pt-0.5 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">{String(i + 1).padStart(2, "0")}</span>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-[15.5px] leading-[1.55] text-[var(--fg)]/90">{s.text}</span>
              {(s.working || s.result) && (
                <span className="font-[family-name:var(--font-mono)] text-[13.5px] leading-[1.6] text-[var(--muted)] [overflow-wrap:anywhere]">
                  {s.working}
                  {s.working && s.result && " = "}
                  {s.result && <span className="text-[var(--accent)]">{s.result}</span>}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--gold-soft)] px-[var(--space-4)] py-[var(--space-3)]">
        <span className="label text-[11px] text-[var(--gold)]">Answer</span>
        <span className="text-[15.5px] leading-[1.6] text-[var(--fg)]">{ex.answer}</span>
      </div>
      <p className="!mb-0 text-[12.5px]! text-[var(--muted)]!">Every number above is computed live by the NEXUS engineering library, not typed in.</p>
    </div>
  );
}

/** The Build example that practises each lesson (Build's File → Examples ids); from Build, File → "AC sweep / Transient in Simulate" continues. */
const PRACTICE: Record<string, { example: string; name: string }> = {
  "voltage-current-resistance": { example: "led-resistor", name: "LED and series resistor" },
  "ohms-law": { example: "led-resistor", name: "LED and series resistor" },
  "series-parallel": { example: "parallel", name: "parallel resistor network" },
  "kirchhoffs-laws": { example: "wheatstone", name: "Wheatstone bridge" },
  "capacitors-charging": { example: "tran-rc-charge", name: "RC charging circuit" },
  inductors: { example: "tran-rl-rise", name: "RL current rise circuit" },
  "diodes-leds": { example: "led-resistor", name: "LED and series resistor" },
  "transistors-mosfets": { example: "npn-led-switch", name: "NPN LED switch" },
  "resistor-colour-codes": { example: "divider", name: "voltage divider" },
};

export default function LessonView({ slug }: { slug: string }) {
  const meta = lessonBySlug(slug)!;
  const content = LESSON_CONTENT[slug];
  const { progress, update } = useLessonProgress(slug);
  const questions = quizFor(slug);
  const track = TRACKS.find((t) => t.id === meta.track);
  const level = LEVELS.find((l) => l.id === meta.level);
  const { prev, next } = neighbours(slug, LESSONS);
  const status = lessonStatus(progress);
  const reached = new Set(progress?.parts ?? []);
  const [activePart, setActivePart] = useState<string>(PART_IDS[0]);
  const articleRef = useRef<HTMLDivElement>(null);
  const partsRef = useRef(progress?.parts ?? []);
  partsRef.current = progress?.parts ?? [];

  useTrackRecent({ kind: "lesson", id: slug, title: meta.title, href: `/learn/${slug}` });

  // Visited on open.
  useEffect(() => {
    update({ visited: true });
  }, [slug, update]);

  // Parts reached: a part counts once its heading has been on screen.
  useEffect(() => {
    const root = articleRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const heads = Array.from(root.querySelectorAll<HTMLElement>("[data-part]"));
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).map((e) => (e.target as HTMLElement).dataset.part!);
        const fresh = seen.filter((id) => !partsRef.current.includes(id));
        if (fresh.length) update({ parts: fresh });
      },
      { rootMargin: "0px 0px -25% 0px" },
    );
    heads.forEach((h) => io.observe(h));
    // The part being read: the last heading above 40 % of the viewport.
    const main = document.getElementById("nx-main");
    const onScroll = () => {
      const line = window.innerHeight * 0.4;
      let current = PART_IDS[0];
      for (const h of heads) if (h.getBoundingClientRect().top <= line) current = h.dataset.part!;
      setActivePart(current);
    };
    onScroll();
    main?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      main?.removeEventListener("scroll", onScroll);
    };
  }, [slug, update]);

  // Auto-complete: every part reached and the quiz at or above the pass mark.
  useEffect(() => {
    if (shouldAutoComplete(progress)) update({ completed: true });
  }, [progress, update]);

  const onScore = useCallback((score: number) => update({ quizBest: score }), [update]);

  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const components = (meta.components ?? []).filter(isKnownComponent);
  const calculators = (meta.tools ?? []).flatMap((id) => CALCULATORS.filter((c) => c.id === id));

  const completeButton = (
    <button
      type="button"
      disabled={status === "completed"}
      onClick={() => update({ completed: true })}
      className={`btn h-11! w-full px-4! text-[14px]! ${status === "completed" ? "btn-ghost cursor-default! text-[var(--accent)]!" : "btn-primary"}`}
    >
      {status === "completed" ? (
        <>
          <IconCheck width={16} height={16} /> Lesson completed
        </>
      ) : (
        "Mark lesson complete"
      )}
    </button>
  );

  const parts: { id: string; body: ReactNode }[] = [
    { id: "concept", body: content.concept },
    { id: "equations", body: content.equations },
    {
      id: "explore",
      body: (
        <>
          {content.explore}
          {content.assumptions && content.assumptions.length > 0 && (
            <div className="mt-[var(--space-4)]">
              <Assumptions items={content.assumptions} />
            </div>
          )}
        </>
      ),
    },
    {
      id: "applications",
      body: (
        <ul className="!m-0 grid list-none gap-[var(--space-3)] !p-0 @min-[620px]:grid-cols-2">
          {content.applications.map((a) => (
            <li key={a.title} className="!m-0 flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-4)]">
              <span className="text-[15px] font-medium text-[var(--fg)]">{a.title}</span>
              <span className="text-[14.5px] leading-[1.55] text-[var(--muted)]">{a.detail}</span>
            </li>
          ))}
        </ul>
      ),
    },
    { id: "example", body: <WorkedExampleView slug={slug} /> },
    { id: "check", body: <Quiz questions={questions} best={progress?.quizBest ?? null} onScore={onScore} /> },
  ];

  const Lab = content.Lab;

  return (
    <AppShell
      standalone
      section="learn"
      crumbs={[{ label: "Workspace", href: "/workspace" }, { label: "Learn", href: "/learn" }, { label: meta.title }]}
      sidebar={<LessonList current={slug} />}
      sidebarTitle="Lessons"
    >
      <Inspector>
        <InspectorSection title="Lesson progress">
          <ol className="m-0 flex list-none flex-col p-0" aria-label="Lesson parts">
            {LESSON_PARTS.map((p, i) => {
              const done = reached.has(p.id);
              const here = activePart === p.id;
              return (
                <li key={p.id} className="relative flex">
                  {i < LESSON_PARTS.length - 1 && (
                    <span aria-hidden="true" className={`absolute left-[8.5px] top-[26px] h-[calc(100%-18px)] w-px ${done && reached.has(LESSON_PARTS[i + 1].id) ? "bg-[var(--accent)]/60" : "bg-[var(--border)]"}`} />
                  )}
                  <button
                    type="button"
                    onClick={() => goTo(p.id)}
                    aria-current={here ? "step" : undefined}
                    className={`flex min-h-9 w-full cursor-pointer items-center gap-[var(--space-3)] rounded-[var(--radius-sm)] border-0 bg-transparent px-0 py-1 text-left text-[13.5px] transition-colors ${here ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`relative z-[1] inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border ${
                        done ? "border-[var(--accent)] bg-[#062029] text-[var(--accent)]" : here ? "border-[var(--fg)]/60 bg-[var(--surface)]" : "border-[var(--border)] bg-[var(--surface)]"
                      }`}
                    >
                      {done && <IconCheck width={11} height={11} strokeWidth={2.4} />}
                    </span>
                    <span className="flex-1">{p.title}</span>
                    <span className="sr-only">{done ? ", reached" : ", not reached yet"}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <PropRow label="Parts reached" value={`${partsReached(progress)}/${PART_IDS.length}`} accent />
          <PropRow label="Quiz best" value={progress?.quizBest == null ? "Not taken" : `${Math.round(progress.quizBest * 100)} %`} />
          <PropRow label="Status" value={STATUS_TEXT[status]} />
          {completeButton}
        </InspectorSection>
        {(components.length > 0 || calculators.length > 0) && (
          <InspectorSection title="Related">
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {components.map((id) => (
                <li key={id}>
                  <Link href={`/components/${id}`} className="flex min-h-9 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] text-[13.5px] text-[var(--muted)] hover:text-[var(--fg)]">
                    <IconChip width={15} height={15} className="shrink-0 text-[var(--accent-2)]" />
                    {COMPONENT_NAMES[id]}
                  </Link>
                </li>
              ))}
              {calculators.map((c) => (
                <li key={c.id}>
                  <Link href={calculatorHref(c.id)} className="flex min-h-9 items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] text-[13.5px] text-[var(--muted)] hover:text-[var(--fg)]">
                    <IconGauge width={15} height={15} className="shrink-0 text-[var(--gold)]" />
                    {c.title}
                  </Link>
                </li>
              ))}
            </ul>
          </InspectorSection>
        )}
        <InspectorSection title="Practise">
          {PRACTICE[slug] && (
            <Link href={`/build?example=${PRACTICE[slug].example}`} className="inline-flex min-h-9 items-center text-[13.5px] text-[var(--accent)] hover:underline">
              Open the {PRACTICE[slug].name} in Build →
            </Link>
          )}
          <p className="m-0 text-[12.5px] leading-relaxed text-[var(--muted)]">
            Build a circuit and ask the assistant about it: it explains, diagnoses and checks your circuit from the solved results, on this device.
          </p>
          <Link href="/build?tab=assist" className="mt-[var(--space-2)] inline-flex min-h-9 items-center text-[13.5px] text-[var(--accent)] hover:underline">
            Open the circuit assistant in Build →
          </Link>
        </InspectorSection>
        <InspectorSection title="Lesson">
          <PropRow label="Track" value={track?.label ?? meta.track} />
          <PropRow label="Level" value={level?.label ?? meta.level} />
          <PropRow label="Reading time" value={`${meta.minutes} min`} />
        </InspectorSection>
      </Inspector>

      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-[var(--space-6)] px-[var(--space-4)] py-[var(--space-6)] md:px-[var(--space-6)] md:py-[var(--space-7)]">
        <header className="flex max-w-[72ch] flex-col gap-[var(--space-3)]">
          <span className="label">
            {track?.label} · {level?.label} · {meta.minutes} min
          </span>
          <h1 className="text-[clamp(30px,3.8vw,46px)] leading-[1.06] tracking-[-0.03em]">{meta.title}</h1>
          <p className="text-[17px] leading-[1.6] text-[var(--muted)]">{meta.summary}</p>
          <nav aria-label="Lesson parts" className="mt-[var(--space-2)] flex flex-wrap gap-1.5">
            {LESSON_PARTS.map((p, i) => (
              <a
                key={p.id}
                href={`#${p.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  goTo(p.id);
                }}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.08em] transition-colors ${
                  reached.has(p.id) ? "border-[color-mix(in_oklab,var(--accent)_35%,var(--border))] text-[var(--fg)]" : "border-[var(--border)] text-[var(--muted)]"
                } hover:text-[var(--fg)]`}
              >
                <span className="text-[var(--accent)]">{String(i + 1).padStart(2, "0")}</span>
                {p.title}
              </a>
            ))}
          </nav>
        </header>

        <div className="@container">
          {/* Side by side only when the figure column gets at least 500 px, so its 400-unit SVGs draw at ≥ 1.15× (see FIGURE_MIN_WIDTH) and no
              label falls under 12 px; narrower, the figure stacks above the text at up to 600 px wide. */}
          <div className="grid gap-[var(--space-7)] @min-[1060px]:grid-cols-[minmax(0,1fr)_minmax(500px,44%)] @min-[1060px]:gap-[var(--space-6)] @min-[1200px]:gap-[var(--space-7)]">
            <aside aria-label="Interactive figure" className="w-full min-w-0 max-w-[600px] @min-[1060px]:order-2 @min-[1060px]:sticky @min-[1060px]:top-[var(--space-5)] @min-[1060px]:max-h-[calc(100dvh-52px-var(--space-5)*2)] @min-[1060px]:max-w-none @min-[1060px]:self-start @min-[1060px]:overflow-y-auto @min-[1060px]:overscroll-contain @min-[1060px]:rounded-[var(--radius-lg)]">
              <Lab />
            </aside>

            <article ref={articleRef} className="nx-prose @container min-w-0 max-w-[72ch] @min-[1060px]:order-1">
              {parts.map((p, i) => (
                <section key={p.id} aria-labelledby={p.id}>
                  <PartHeading index={i} id={p.id} title={LESSON_PARTS[i].title} />
                  {p.body}
                </section>
              ))}

              <section aria-label="Finish the lesson" className="mt-[var(--space-8)] flex flex-col gap-[var(--space-5)] border-t border-[var(--border)] pt-[var(--space-6)]">
                <div className="flex flex-col gap-[var(--space-3)] @min-[560px]:flex-row @min-[560px]:items-center @min-[560px]:justify-between">
                  <p className="!m-0 text-[15px]! text-[var(--muted)]!">
                    {status === "completed" ? "You have completed this lesson." : `Parts reached ${partsReached(progress)}/${PART_IDS.length}. Mark it complete when you are done, or pass the knowledge check.`}
                  </p>
                  <div className="w-full @min-[560px]:w-auto @min-[560px]:min-w-[240px]">{completeButton}</div>
                </div>
                <nav aria-label="Previous and next lesson" className="grid gap-[var(--space-3)] @min-[560px]:grid-cols-2">
                  {prev ? (
                    <Link href={`/learn/${prev.slug}`} className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border)] p-[var(--space-4)] no-underline transition-colors hover:border-[#2a3550] hover:text-[var(--fg)]">
                      <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">← Previous</span>
                      <span className="text-[16px] text-[var(--fg)]">{prev.title}</span>
                    </Link>
                  ) : (
                    <Link href="/learn" className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-[var(--border)] p-[var(--space-4)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)]">
                      <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">← Library</span>
                      <span className="text-[16px] text-[var(--fg)]">All lessons</span>
                    </Link>
                  )}
                  {next ? (
                    <Link href={`/learn/${next.slug}`} className="flex flex-col items-end gap-1 rounded-[var(--radius-md)] border border-[var(--border)] p-[var(--space-4)] text-right transition-colors hover:border-[#2a3550] hover:text-[var(--fg)]">
                      <span className="inline-flex items-center gap-1.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
                        Next <IconArrow width={13} height={13} />
                      </span>
                      <span className="text-[16px] text-[var(--fg)]">{next.title}</span>
                    </Link>
                  ) : (
                    <Link href="/learn" className="flex flex-col items-end gap-1 rounded-[var(--radius-md)] border border-[var(--border)] p-[var(--space-4)] text-right transition-colors hover:border-[#2a3550] hover:text-[var(--fg)]">
                      <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">Library →</span>
                      <span className="text-[16px] text-[var(--fg)]">All lessons</span>
                    </Link>
                  )}
                </nav>
              </section>
            </article>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
