/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { sectionAccent, sectionAccentClasses, type PhoneTab } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { SectionSwipe } from "./section-swipe";

/**
 * The open tab's sections as one rounded bar of pills under the header (phones only); each pill opens its section's first page. With `swipe`,
 * one highlight slides between the pills (it follows a sideways swipe of the content, see section-swipe.ts); until it is measured the open
 * pill carries its own fill, so the bar reads the same before scripts run.
 */
export function PhoneSectionPills({ tab, swipe }: { tab: PhoneTab; swipe?: SectionSwipe }) {
  const t = useTranslations("ComponentsAppShell");
  if (tab.sections.length < 2) return null;
  const { attachList, attachIndicator, select } = swipe ?? {};
  // One rounded bar like the prototype's top row: compact 32px pills, each inside a 44px tap area. Pills keep their natural width,
  // so short rows fill the bar and long rows (four sections on a small phone) scroll sideways instead of squeezing the labels.
  return <nav aria-label={t("phoneSections")} data-phone-sections className="px-4 pt-2 pb-1 lg:hidden">
    <ul ref={attachList} className="group/pills relative flex gap-0.5 overflow-x-auto rounded-full bg-muted px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {attachIndicator && <li ref={attachIndicator} aria-hidden="true" data-section-indicator
        className="pointer-events-none absolute inset-y-0 left-0 my-auto h-8 origin-left rounded-full bg-background opacity-0 shadow-sm group-data-[indicator=ready]/pills:opacity-100" />}
      {tab.sections.map((section, index) => <li key={section.id} className="relative flex-[1_0_auto]">
        <Link href={section.href} aria-current={section.active ? "page" : undefined} onClick={select ? (event) => select(index, event) : undefined}
          className="group flex h-11 w-full items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span data-section-pill={index} className={cn("inline-flex h-8 w-full items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
            section.active ? "bg-background text-foreground shadow-sm group-data-[indicator=ready]/pills:bg-transparent group-data-[indicator=ready]/pills:shadow-none" : "text-muted-foreground group-hover:text-foreground")}>
            {section.icon && <section.icon aria-hidden="true" className={cn("size-3.5 shrink-0", sectionAccentClasses[sectionAccent(index)].icon)} />}{t(section.label)}
          </span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
