"use client";

// /components: a thin wrapper so this page's code (ui/pages/components-page.tsx) loads only on this page. Every page renders through
// one route, so a static import here would put it in every page's bundle, the homepage's included. Still
// server-rendered: headings and text are in the HTML.

import dynamic from "next/dynamic";

import PageLoading from "@/components/originkit/ui/pages/loading";

const Page = dynamic(() => import("@/components/originkit/ui/pages/components-page"), { loading: () => <PageLoading label="the Component Explorer" /> });

export default function AppComponents() {
  return <Page />;
}
