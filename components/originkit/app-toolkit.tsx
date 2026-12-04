"use client";

// /toolkit: a thin wrapper so this page's code (ui/pages/toolkit-page.tsx) loads only on this page. Every page renders through
// one route, so a static import here would put it in every page's bundle, the homepage's included. Still
// server-rendered: headings and text are in the HTML.

import dynamic from "next/dynamic";

import PageLoading from "@/components/originkit/ui/pages/loading";

const Page = dynamic(() => import("@/components/originkit/ui/pages/toolkit-page"), { loading: () => <PageLoading label="the Engineering Toolkit" /> });

export default function AppToolkit() {
  return <Page />;
}
