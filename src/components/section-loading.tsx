"use client";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * What a ministry page shows while its server work finishes (U01-07), for every page that has no skeleton of its own: the title and a few cards, inside
 * the shell, which stays mounted. Without it a tap on a section left the old page on screen (or a blank one) until the new one was ready.
 */
export function SectionLoading() {
  const t = useTranslations("ComponentsAppShell");
  return <div role="status" aria-label={t("loadingSection")} data-route-skeleton="" className="min-w-0 space-y-4">
    <div className="space-y-2"><Skeleton className="h-3 w-16" /><Skeleton className="h-8 w-48 max-w-full" /></div>
    <div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-28 rounded-xl" /></div>
    <Skeleton className="h-64 rounded-xl" />
  </div>;
}
