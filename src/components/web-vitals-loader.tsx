"use client";
import dynamic from "next/dynamic";

// Phase 8 speed measurement: the reporter, the web-vitals code and the route-word list load as their own chunk, only on pages where the root
// layout renders this (HARVEST_WEB_VITALS=enabled), and never on the server. With the flag off, no page downloads any of it.
const Reporter = dynamic(() => import("@/components/web-vitals-reporter").then((module) => module.WebVitalsReporter), { ssr: false });

export function WebVitalsLoader({ version }: { version: string }) {
  return <Reporter version={version} />;
}
