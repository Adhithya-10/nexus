import type { ComponentType, ReactNode } from "react";

/**
 * One lesson's own content. The lesson view adds the shared parts around it: header, worked example
 * (lib/nexus/learn/examples), knowledge check (lib/nexus/learn/quizzes), progress, related links and navigation.
 */
export type LessonContent = {
  /** The interactive figure, shown in the sticky panel beside the reading column. Computes from lib/nexus. */
  readonly Lab: ComponentType;
  /** Part 1, "The idea": the physical explanation. */
  readonly concept: ReactNode;
  /** Part 2, "The equations": Equation blocks with units and their meaning. */
  readonly equations: ReactNode;
  /** Part 3, "Explore the model": what to try in the lab and what to notice. */
  readonly explore: ReactNode;
  /** Part 4, "Where you meet it": real circuits. */
  readonly applications: ReadonlyArray<{ readonly title: string; readonly detail: string }>;
  /** Idealisations the lesson's model makes. */
  readonly assumptions?: ReadonlyArray<string>;
};
