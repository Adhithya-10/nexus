// Lesson structure and progress arithmetic shared by the learning library (/learn) and every lesson page.
// Pure TypeScript, no React, no DOM.

import type { LessonMeta, LessonProgress, ProgressDoc } from "../models.ts";

/** Every lesson has the same six parts, in this order; their ids are what progress records. */
export const LESSON_PARTS: ReadonlyArray<{ readonly id: string; readonly title: string }> = [
  { id: "concept", title: "The idea" },
  { id: "equations", title: "The equations" },
  { id: "explore", title: "Explore the model" },
  { id: "applications", title: "Where you meet it" },
  { id: "example", title: "Worked example" },
  { id: "check", title: "Knowledge check" },
];

export const PART_IDS: ReadonlyArray<string> = LESSON_PARTS.map((p) => p.id);

/** Quiz score that, with every part reached, completes a lesson automatically. */
export const PASS_MARK = 0.8;

export type LessonStatus = "not-started" | "in-progress" | "completed";

export function lessonStatus(p: LessonProgress | undefined): LessonStatus {
  if (!p) return "not-started";
  if (p.completed) return "completed";
  return p.visited || p.parts.length > 0 || p.quizBest !== null ? "in-progress" : "not-started";
}

/** How many of the six parts have been reached (unknown ids ignored). */
export const partsReached = (p: LessonProgress | undefined): number => (p ? PART_IDS.filter((id) => p.parts.includes(id)).length : 0);

/** True when a lesson should complete itself: every part reached and a quiz score at or above the pass mark. */
export function shouldAutoComplete(p: LessonProgress | undefined): boolean {
  if (!p || p.completed) return false;
  return partsReached(p) === PART_IDS.length && p.quizBest !== null && p.quizBest >= PASS_MARK;
}

export type LearnStats = {
  readonly available: number;
  readonly planned: number;
  readonly visited: number;
  readonly completed: number;
  readonly quizzesTaken: number;
  /** Mean best quiz score over the lessons with a score, 0..1, or null when none has been taken. */
  readonly quizAverage: number | null;
  readonly partsReached: number;
  readonly partsTotal: number;
};

/** Overall progress over the available lessons, from saved progress only. */
export function learnStats(doc: ProgressDoc, lessons: ReadonlyArray<LessonMeta>): LearnStats {
  const available = lessons.filter((l) => l.stage === "available");
  const ps = available.map((l) => doc.lessons[l.slug]);
  const scores = ps.flatMap((p) => (p && p.quizBest !== null ? [p.quizBest] : []));
  return {
    available: available.length,
    planned: lessons.length - available.length,
    visited: ps.filter((p) => p?.visited).length,
    completed: ps.filter((p) => p?.completed).length,
    quizzesTaken: scores.length,
    quizAverage: scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null,
    partsReached: ps.reduce((s, p) => s + partsReached(p), 0),
    partsTotal: available.length * PART_IDS.length,
  };
}

/** The most recently updated lesson that was started but not completed, or undefined. */
export function continueLesson(doc: ProgressDoc, lessons: ReadonlyArray<LessonMeta>): LessonMeta | undefined {
  let best: { meta: LessonMeta; at: number } | undefined;
  for (const meta of lessons) {
    if (meta.stage !== "available") continue;
    const p = doc.lessons[meta.slug];
    if (lessonStatus(p) !== "in-progress" || !p) continue;
    const at = Date.parse(p.updatedAt) || 0;
    if (!best || at > best.at) best = { meta, at };
  }
  return best?.meta;
}

/** The first available lesson not yet completed, in library order. */
export const nextUnfinished = (doc: ProgressDoc, lessons: ReadonlyArray<LessonMeta>): LessonMeta | undefined =>
  lessons.find((l) => l.stage === "available" && !doc.lessons[l.slug]?.completed);

/** Previous and next available lessons in library order. */
export function neighbours(slug: string, lessons: ReadonlyArray<LessonMeta>): { prev?: LessonMeta; next?: LessonMeta } {
  const list = lessons.filter((l) => l.stage === "available");
  const i = list.findIndex((l) => l.slug === slug);
  if (i < 0) return {};
  return { prev: list[i - 1], next: list[i + 1] };
}
