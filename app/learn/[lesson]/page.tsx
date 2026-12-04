// A lesson page: /learn/<slug> for each available lesson in the registry. Planned and unknown slugs are 404s.

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import LessonView from "@/components/originkit/ui/learn-app/lesson-view";
import { LESSONS, lessonBySlug } from "@/lib/nexus/registry";

type Props = { params: Promise<{ lesson: string }> };

export const dynamicParams = false;

export function generateStaticParams(): Array<{ lesson: string }> {
  return LESSONS.filter((l) => l.stage === "available").map((l) => ({ lesson: l.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lesson = lessonBySlug((await params).lesson);
  if (!lesson || lesson.stage !== "available") return {};
  return { title: { absolute: `${lesson.title} – NEXUS` }, description: lesson.summary, icons: { icon: { url: "/originkit-icon.svg", type: "image/svg+xml" } } };
}

export default async function Page({ params }: Props) {
  const { lesson: slug } = await params;
  const lesson = lessonBySlug(slug);
  if (!lesson || lesson.stage !== "available") notFound();
  return <LessonView slug={lesson.slug} />;
}
