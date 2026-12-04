// /components/<id>: one page per part in lib/nexus/components, statically generated. Unknown ids are a 404.

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import ComponentDetail from "@/components/originkit/ui/parts/component-detail";
import { COMPONENTS, getComponent } from "@/lib/nexus/components";

type Props = { readonly params: Promise<{ readonly slug: string }> };

export const dynamicParams = false;

export function generateStaticParams(): Array<{ slug: string }> {
  return COMPONENTS.map((c) => ({ slug: c.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const def = getComponent((await params).slug);
  if (!def) return {};
  return { title: `${def.name} – NEXUS`, description: def.summary, icons: { icon: { url: "/originkit-icon.svg", type: "image/svg+xml" } } };
}

export default async function ComponentPage({ params }: Props) {
  const { slug } = await params;
  if (!getComponent(slug)) notFound();
  return <ComponentDetail id={slug} />;
}
