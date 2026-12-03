/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { PhoneTab } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** The open tab's sections as rounded pills in the middle of the phone header (phones only); each pill opens its section's first page. */
export function PhoneSectionPills({ tab }: { tab: PhoneTab }) {
  const t = useTranslations("ComponentsAppShell");
  if (!tab.sections.length) return null;
  // One rounded bar like the prototype's top row: text-only, equal-width 32px segments, each inside a 44px tap area (founder, 3 Dec 2026:
  // no icons, so all sections fit at 390 without scrolling).
  return <nav aria-label={t("phoneSections")} data-phone-sections className="min-w-0 flex-1 lg:hidden">
    <ul className="flex gap-0.5 rounded-full bg-muted px-1">
      {tab.sections.map((section) => <li key={section.id} className="min-w-0 flex-1 basis-0">
        <Link href={section.href} aria-current={section.active ? "page" : undefined}
          className="group flex h-11 w-full items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className={cn("inline-flex h-8 w-full items-center justify-center overflow-hidden whitespace-nowrap rounded-full px-2 text-xs font-medium transition-colors",
            section.active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground group-hover:text-foreground")}>
            <span className="truncate">{t(section.label)}</span>
          </span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
