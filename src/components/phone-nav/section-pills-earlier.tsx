/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { PhoneTab } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { SectionSwipe } from "./section-swipe";

/**
 * The open tab's sections as rounded pills in the middle of the phone header (phones only); each pill opens its section's first page. With `swipe`,
 * one highlight slides between the pills (it follows a sideways swipe of the content, see section-swipe.ts); until it is measured the open
 * pill carries its own fill, so the bar reads the same before scripts run. A destination with more sections than fit (Connect's four, Publish's and Manage's)
 * keeps each name whole and the row scrolls sideways (the founder's reference design does the same); the open section is scrolled into view.
 */
/**
 * The pills always name the sections ("Overview", "CRM", "Giving"), on section home pages and feature pages alike (founder decision, 4 Dec 2026,
 * replacing the page-name segment of the same day); the floating page pills name the open page. Every segment starts from its own text width
 * and the spare width is shared (founder 4 Dec 2026, instead of the prototype's equal widths), so a long name fits at 360px with 12px text.
 */
export function PhoneSectionPillsEarlier({ tab, swipe }: { tab: PhoneTab; swipe?: SectionSwipe }) {
  const t = useTranslations("ComponentsAppShell");
  if (!tab.sections.length) return null;
  const { attachList, attachIndicator, select } = swipe ?? {};
  // The prototype's top pill (.hv-primary, founder 3 Dec 2026: "match the prototype exactly"): a 40px bar with 4px padding and a 1px inset control
  // border; text-only 32px segments (each from its text width plus an equal share, see above) (5px 10px, 12px medium, radius 25px), the open one on the control selection fill with a 1px inset
  // ring (the sliding highlight once measured). Each segment keeps a 44px tap area through an invisible extension (::after, 6px above and below).
  // Under 370px: 5px 7px (text stays 12px).
  return <nav aria-label={t("phoneSections")} data-phone-sections className="min-w-0 flex-1 lg:hidden">
    <ul ref={attachList} className="group/pills relative flex h-11 items-center overflow-x-auto rounded-[30px] bg-control px-[5px] shadow-[inset_0_0_0_1px_var(--control-border)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {attachIndicator && <li ref={attachIndicator} aria-hidden="true" data-section-indicator
        className="pointer-events-none absolute inset-y-0 left-0 my-auto h-8 origin-left rounded-[25px] bg-control-selected opacity-0 shadow-[inset_0_0_0_1px_var(--control-ring)] group-data-[indicator=ready]/pills:opacity-100" />}
      {tab.sections.map((section, index) => <li key={section.id} className="relative min-w-fit flex-auto">
        <Link href={section.href} prefetch={false} aria-current={section.active ? "page" : undefined} data-phone-section-segment="" data-section-pill={index}
          onClick={select ? (event) => select(index, event) : undefined}
          className={cn("relative flex h-8 w-full items-center justify-center overflow-visible whitespace-nowrap rounded-[25px] px-2.5 py-[5px] text-xs font-medium outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-[6px] after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50 max-[399.98px]:px-[7px]",
            section.active ? "bg-control-selected text-control-foreground shadow-[inset_0_0_0_1px_var(--control-ring)] group-data-[indicator=ready]/pills:bg-transparent group-data-[indicator=ready]/pills:shadow-none" : "text-control-muted hover:text-control-foreground")}>
          <span className="truncate">{t(section.label)}</span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
