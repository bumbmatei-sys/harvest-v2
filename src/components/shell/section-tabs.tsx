"use client";
import { useTranslations } from "next-intl";
import type { NavItem } from "@/lib/navigation";
import { PillRow } from "@/components/phone-nav/page-pills";
import { cn } from "@/lib/utils";

/**
 * A section's other pages as the in-screen tab row (unified menu, founder direction 17 Dec 2026): People | Organizations | Pipelines inside Connect's
 * People, Tasks inside Projects. It is the shared pill row (derived from Shadcn UI Kit item scroll-shadow11, approved 2026-12-01), drawn at the top of the
 * screen's own content, so it scrolls away with the page and is never a third persistent navigation bar.
 */
export function SectionTabs({ id, pages, className }: { id: string; pages: readonly NavItem[]; className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  return <div data-section-tabs="" className={cn("mb-4 flex max-w-full", className)}><PillRow id={id} dock={false} label={t("navSections")} className="w-fit max-w-full" items={pages.map((page) => ({ ...page, label: t(page.label) }))} /></div>;
}
